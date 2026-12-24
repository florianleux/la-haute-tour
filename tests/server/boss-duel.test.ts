import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { bossDuels, bossKeys, bossTrials, users } from '../../server/db/schema'
import { climbToDoor, descendToCamp, enterBoss, openDoor, placeKey, readGameState, serveNextQuestion, submitAnswer } from '../../server/utils/game'
import { rulesForFloor } from '../../server/utils/rules'
import { seedFlags } from '../../scripts/seed-flags'
import { ELEMENTS } from '../../shared/utils/elements'
import { createPlayer, createQuestion, createTestDatabase, loadPlayer, markSeen } from '../helpers/db'
import type { Database } from '../../server/db/client'
import type { GameState } from '../../server/utils/game'
import type { BossDuel, User } from '../../server/db/schema'

const NOW = new Date('2026-12-22T12:00:00.000Z')
const rules = rulesForFloor(2)

// specs/boss-etage2-elements.md et specs/boss.md#porte-scellée
describe('boss de l étage 2', () => {
  let db: Database
  let player: User
  let clock: number

  beforeEach(async () => {
    db = await createTestDatabase()
    // L'admin passe le scellé : c'est par lui que le duel se joue avant l'ouverture.
    player = await loadPlayer(db, await createPlayer(db, { currentFloor: 2, isAdmin: true }))
    clock = NOW.getTime()
    await markSeen(db, player.id, await createQuestion(db, { floor: 2 }), { floor: 2 })
    await createQuestion(db, { floor: 3, statement: 'Question de l étage 3 ?' })
  })

  const reload = (): Promise<User> => loadPlayer(db, player.id)
  const tick = (): Date => new Date(clock += 1_000)
  const read = async (): Promise<GameState> => readGameState(db, await reload(), tick())
  const next = async (): Promise<GameState> => serveNextQuestion(db, await reload(), tick())
  const enter = async (): Promise<GameState> => enterBoss(db, await reload(), tick())
  const row = async (): Promise<BossDuel> => (await db.select().from(bossDuels))[0]!
  const answer = async (text: string): Promise<GameState> =>
    submitAnswer(db, await reload(), text, tick(), 'player', (await row())?.turn)
  const freeElement = async (): Promise<string> => {
    const { said } = await row()
    return ELEMENTS.find(({ number }) => !said.includes(number))!.name
  }

  async function set(values: Partial<User>): Promise<void> {
    await db.update(users).set(values).where(eq(users.id, player.id))
  }

  /** Le boss cale au prochain élément du joueur. */
  async function winRound(): Promise<GameState> {
    const { said } = await row()
    await db.update(bossDuels).set({ stallAt: said.length + 1 })
    return answer(await freeElement())
  }

  /** Perd les manches qu'il reste de vies. */
  async function loseFight(): Promise<GameState> {
    let state = await enter()
    while (state.boss?.outcome === null) {
      state = await answer('Mithril')
      if (state.boss?.outcome === null) {
        state = await next()
      }
    }
    return state
  }

  describe('duel', () => {
    it('s ouvre sur « Entrer » avec les vies de l ascension, sans épreuve ni seuil servi', async () => {
      await set({ lives: 2 })

      const state = await enter()

      expect(state).toMatchObject({ phase: 'bossFight', lives: 2 })
      expect(state.boss).toMatchObject({ hp: 3, maxHp: 3, trial: null, verdict: null, outcome: null })
      expect(state.boss?.duel).toMatchObject({ round: 0, memory: 'none', said: [], bossElement: null, end: null })
      expect(state.boss?.duel?.expiresAt).toBe(new Date(clock + 15_000).toISOString())
      expect(JSON.stringify(state)).not.toMatch(/stall/i)
      expect(await db.select().from(bossTrials)).toHaveLength(0)
    })

    it('enchaîne les tours sans clic, et ne coûte rien tant que personne ne cale', async () => {
      await enter()

      const state = await answer('fer')

      expect(state).toMatchObject({ phase: 'bossFight', lives: 3 })
      expect(state.boss).toMatchObject({ hp: 3, outcome: null })
      expect(state.boss?.duel?.bossElement).not.toBeNull()
      expect(state.boss?.duel?.end).toBeNull()
      expect(await row()).toMatchObject({ turn: 1, round: 0 })
    })

    it('retire une vie sur une manche perdue, et « Suivant » en ouvre une neuve', async () => {
      await enter()
      await answer('fer')

      const lost = await answer('Mithril')
      expect(lost).toMatchObject({ lives: 2 })
      expect(lost.boss?.duel).toMatchObject({ expiresAt: null, end: { reason: 'unknown', submittedAnswer: 'Mithril' } })

      const reopened = await next()
      expect(reopened.boss?.duel).toMatchObject({ round: 1, bossElement: null, end: null })
      expect((await row()).said).toEqual([])
    })

    it('un « Suivant » en pleine manche ne la relance pas', async () => {
      await enter()
      await answer('fer')
      const before = await row()

      await next()

      expect(await row()).toEqual(before)
    })

    it('le chrono écoulé perd la manche à la lecture', async () => {
      await enter()
      clock += rules.bossTrialTimerMs + rules.latencyGraceMs

      const state = await read()

      expect(state).toMatchObject({ lives: 2 })
      expect(state.boss?.duel?.end?.reason).toBe('timeout')
    })

    it('trois manches gagnées : victoire parfaite, puis l étage 3', async () => {
      await enter()
      await winRound()
      await next()
      expect((await winRound()).boss).toMatchObject({ hp: 1, outcome: null })
      await next()

      const won = await winRound()

      expect(won).toMatchObject({ phase: 'bossFight', lives: 3 })
      expect(won.boss).toMatchObject({ hp: 0, outcome: 'victory', relic: null })
      expect(won.unlocked).toEqual(expect.arrayContaining(['BOSS_BEATEN', 'BOSS_PERFECT', 'BOSS_FIRST_TRY']))

      expect(await next()).toMatchObject({ phase: 'ascent', floor: 3, boss: null })
      expect(await db.select().from(bossDuels)).toHaveLength(0)
      expect(await reload()).toMatchObject({ bossHp: null, bossAttemptNumber: 0 })
    })

    it('trois manches perdues : défaite et attente, puis le combat 2 qui montre dix éléments', async () => {
      const lost = await loseFight()
      expect(lost).toMatchObject({ phase: 'cooldown', lives: 0, recovery: null })
      expect(lost.boss?.outcome).toBe('defeat')

      clock += rules.cooldownMs
      await read()
      await climbToDoor(db, await reload(), tick())
      const again = await enter()

      expect(again).toMatchObject({ phase: 'bossFight', lives: 3 })
      expect(again.boss).toMatchObject({ hp: 3, outcome: null, duel: { round: 0, memory: 'recent', end: null } })
    })

    it('au 3e combat perdu, le boss laisse passer', async () => {
      await set({ bossAttemptNumber: 2 })

      const passed = await loseFight()

      expect(passed).toMatchObject({ phase: 'bossFight', cooldownUntil: null })
      expect(passed.boss).toMatchObject({ outcome: 'passed', duel: { memory: 'all' } })
      expect(passed.unlocked).toContain('BOSS_PASSED')
      expect(await next()).toMatchObject({ phase: 'ascent', floor: 3 })
    })

    it('deux réponses parties ensemble n en jouent qu une', async () => {
      await enter()
      const user = await reload()
      const at = tick()

      await Promise.all([submitAnswer(db, user, 'Mithril', at, 'player', 0), submitAnswer(db, user, 'Mithril', at, 'player', 0)])

      expect(await reload()).toMatchObject({ lives: 2 })
      expect(await row()).toMatchObject({ round: 0, roundEnd: 'unknown' })
    })

    it('une réponse renvoyée après une coupure ne joue pas le tour suivant', async () => {
      const { boss } = await enter()
      const send = async (): Promise<GameState> =>
        submitAnswer(db, await reload(), 'Fer', tick(), 'player', boss?.duel?.turn)
      const played = await send()

      const resent = await send()

      expect(resent).toMatchObject({ lives: 3 })
      expect(resent.boss).toEqual(played.boss)
      expect(await row()).toMatchObject({ turn: 1, roundEnd: null })
    })

    it('finit sur ses drapeaux un combat ouvert avant que l étage ne passe au duel', async () => {
      await seedFlags(db, [{ slug: 'fr', image: '0'.repeat(16), bossAttemptNumber: 1, answerLabel: 'La France', acceptedAnswers: ['France'] }])
      await set({ bossHp: 5, bossAttemptNumber: 1 })
      await db.insert(bossTrials).values({ userId: player.id, position: 0, flagSlug: 'fr', expiresAt: new Date(clock + 30_000) })

      const state = await answer('France')

      expect(state.boss).toMatchObject({ maxHp: 7, duel: null, verdict: { correct: true } })
      expect(await reload()).toMatchObject({ bossHp: 4 })
    })
  })

  describe('porte scellée', () => {
    beforeEach(async () => {
      await set({ isAdmin: false, team: 'TLM' })
      await db.insert(bossKeys).values({ userId: player.id, floor: 2, obtainedAt: NOW })
    })

    it('refuse la clé, qui reste à lui, et le combat', async () => {
      const state = await placeKey(db, await reload(), tick())

      expect(state).toMatchObject({ phase: 'bossDoor', door: { sealed: true, unlocked: false, hasKey: true } })
      expect((await openDoor(db, await reload(), tick())).door).toMatchObject({ opened: false })
      expect((await enter()).phase).toBe('bossDoor')
      expect(await db.select().from(bossDuels)).toHaveLength(0)
    })

    it('arrête aussi le joueur sans équipe', async () => {
      await set({ team: null })

      expect((await read()).door).toMatchObject({ sealed: true, unlocked: false })
      expect((await enter()).phase).toBe('bossDoor')
    })

    it('laisse redescendre au camp, sans pouvoir remonter', async () => {
      expect((await descendToCamp(db, await reload(), tick())).door).toMatchObject({ spot: 'camp', sealed: true })
      expect((await climbToDoor(db, await reload(), tick())).door).toMatchObject({ spot: 'camp' })
    })

    it('n arrête ni l admin ni un joueur test', async () => {
      await set({ team: null, isAdmin: true })
      expect((await read()).door).toMatchObject({ sealed: false, unlocked: true })
      await set({ isAdmin: false, isTest: true })
      expect((await read()).door).toMatchObject({ sealed: false, unlocked: true })
    })
  })
})
