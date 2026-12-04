import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { bossKeys, disputes, items, missedPool, pocketSpells, seenQuestions, users } from '../../server/db/schema'
import { grantKey } from '../../server/utils/bossKeys'
import { openDispute, settleDispute } from '../../server/utils/disputes'
import { openPlayerChest, readGameState, serveNextQuestion, submitAnswer } from '../../server/utils/game'
import { rulesForFloor } from '../../server/utils/rules'
import { SPELL_IDS } from '../../shared/utils/spells'
import { createPlayer, createQuestion, createTestDatabase, grantCrystalBall, grantLeechNet, grantQuill, loadPlayer, markSeen } from '../helpers/db'
import { rolls } from '../helpers/random'
import type { Database } from '../../server/db/client'
import type { User } from '../../server/db/schema'

const NOW = new Date('2026-09-03T12:00:00.000Z')
const rules = rulesForFloor(1)
const STEP = rules.questionsPerChest

/** Tombe sur un sort, le premier du catalogue. */
const givesSpell = (): (() => number) => rolls(0.99, 0)
/** Tombe sur un Mimic. */
const givesMimic = (): (() => number) => rolls(0)

describe('coffre de loot', () => {
  let db: Database
  let player: User

  beforeEach(async () => {
    db = await createTestDatabase()
    const id = await createPlayer(db)
    player = await loadPlayer(db, id)
  })

  const reload = (): Promise<User> => loadPlayer(db, player.id)
  const stock = (): Promise<{ spell: string }[]> =>
    db.select({ spell: pocketSpells.spell }).from(pocketSpells).where(eq(pocketSpells.userId, player.id))

  /**
   * Amène le joueur juste devant une question loot, qu'il résout. `answer` décide
   * s'il la réussit.
   */
  async function playLootQuestion(answer: string, seen = STEP - 1): Promise<void> {
    const ids: string[] = []
    for (let i = 0; i < STEP * 3; i++) {
      ids.push(await createQuestion(db, { statement: `Question ${i + 1} ?` }))
    }

    await markSeen(db, player.id, ids.slice(0, seen), { floor: 1, seenAt: NOW, submittedAnswer: 'Bordeaux' })

    await serveNextQuestion(db, await reload(), NOW)
    await submitAnswer(db, await reload(), answer, NOW)
  }

  describe('apparition', () => {
    it('pose un coffre fermé sur le verdict d une question loot réussie', async () => {
      await playLootQuestion('Bordeaux')

      const state = await readGameState(db, await reload(), NOW)

      expect(state.chest).toEqual({ opened: false, mimic: false, spell: null, key: false, item: null })
      expect(state.verdict).toMatchObject({ correct: true })
      expect(await reload()).toMatchObject({ chestsOffered: 1, chestsOpened: 1 })
    })

    it('ne pose aucun coffre sur une question loot ratée', async () => {
      await playLootQuestion('Toulouse')

      const state = await readGameState(db, await reload(), NOW)

      expect(state.chest).toBeNull()
      expect(state.verdict).toMatchObject({ correct: false, lifeLost: true })
      expect(await reload()).toMatchObject({ chestsOffered: 1, chestsOpened: 0 })
    })

    it('ne pose aucun coffre sur une question ordinaire réussie', async () => {
      await playLootQuestion('Bordeaux', STEP - 2)

      const state = await readGameState(db, await reload(), NOW)

      expect(state.chest).toBeNull()
      expect(await reload()).toMatchObject({ chestsOffered: 0, chestsOpened: 0 })
    })
  })

  describe('ouverture', () => {
    it('donne un sort en poche, doublons compris', async () => {
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: SPELL_IDS[0], key: false, item: null })
      expect(await stock()).toEqual([{ spell: SPELL_IDS[0] }])
    })

    // Voir specs/bonus.md#coffre-et-mimic : la leçon du Grimoire apprend à le lancer.
    it('donne Vitalité au premier coffre d un joueur sans sort découvert', async () => {
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, rolls(0.999, 0.999))

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: 'VITALITY', key: false, item: null })
      expect(await stock()).toEqual([{ spell: 'VITALITY' }])
    })

    it('rend le tirage déjà fait plutôt que d en refaire un', async () => {
      await playLootQuestion('Bordeaux')
      await openPlayerChest(db, await reload(), NOW, givesSpell())

      // Un second clic, ou un appareil en retard : le dé ne se rejoue pas.
      const again = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(again.chest).toEqual({ opened: true, mimic: false, spell: SPELL_IDS[0], key: false, item: null })
      expect(await stock()).toHaveLength(1)
      expect((await reload()).lives).toBe(rules.lives)
    })

    it('ne jette qu un dé quand deux ouvertures partent ensemble', async () => {
      await playLootQuestion('Bordeaux')
      const player = await reload()

      // Un double-clic, ou deux appareils : les deux lisent un coffre fermé
      // avant que l'un ait écrit. Un seul doit le remporter.
      await Promise.all([
        openPlayerChest(db, player, NOW, givesSpell()),
        openPlayerChest(db, player, NOW, givesMimic()),
      ])

      expect(await stock()).toHaveLength(1)

      const state = await readGameState(db, await reload(), NOW)
      expect(state.chest).toEqual({ opened: true, mimic: false, spell: SPELL_IDS[0], key: false, item: null })
      expect(state.lives).toBe(rules.lives)
    })

    it('survit à un rechargement : le coffre ouvert garde son contenu', async () => {
      await playLootQuestion('Bordeaux')
      await openPlayerChest(db, await reload(), NOW, givesSpell())

      const later = await readGameState(db, await reload(), new Date(NOW.getTime() + 5_000))

      expect(later.chest).toEqual({ opened: true, mimic: false, spell: SPELL_IDS[0], key: false, item: null })
    })

    it('ignore une ouverture quand il n y a pas de coffre', async () => {
      await playLootQuestion('Toulouse')

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toBeNull()
      expect(await stock()).toHaveLength(0)
    })
  })

  // Le coffre réussi passé la moitié de l'étage donne la clé du boss, tant que
  // le joueur ne l'a pas. Voir specs/boss.md#obtention-de-la-clé.
  describe('clé du boss', () => {
    // Étage de 3 × STEP questions : la question loot du rang 2 × STEP tombe passé la moitié.
    const PAST_HALF = 2 * STEP - 1
    const keys = (): Promise<{ floor: number }[]> =>
      db.select({ floor: bossKeys.floor }).from(bossKeys).where(eq(bossKeys.userId, player.id))

    it('donne la clé, ni sort ni Mimic, passé la moitié de l étage', async () => {
      await db.insert(pocketSpells).values({ userId: player.id, spell: 'VITALITY', obtainedAt: NOW })
      await db.update(users).set({ lastChest: 'spell' }).where(eq(users.id, player.id))
      await playLootQuestion('Bordeaux', PAST_HALF)

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: null, key: true, item: null })
      expect(state.lives).toBe(rules.lives)
      expect(await keys()).toEqual([{ floor: 1 }])
      expect(await stock()).toEqual([{ spell: 'VITALITY' }])
    })

    it('passe avant Vitalité, et arme le Mimic comme un sort', async () => {
      await playLootQuestion('Bordeaux', PAST_HALF)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ key: true, item: null })
      expect(await stock()).toHaveLength(0)
      expect((await reload()).lastChest).toBe('spell')
    })

    it('revient au tirage normal une fois la clé obtenue', async () => {
      await grantKey(db, await reload(), NOW)
      await playLootQuestion('Bordeaux', PAST_HALF)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: 'VITALITY', key: false, item: null })
    })

    it('ne la donne pas avant la moitié de l étage', async () => {
      await playLootQuestion('Bordeaux')

      await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(await keys()).toHaveLength(0)
    })

    it('garde la clé à l ouverture suivante d un coffre déjà ouvert', async () => {
      await playLootQuestion('Bordeaux', PAST_HALF)
      await openPlayerChest(db, await reload(), NOW, givesSpell())

      const later = await readGameState(db, await reload(), NOW)

      expect(later.chest).toMatchObject({ opened: true, key: true, item: null })
    })
  })

  describe('mimic', () => {
    // Un sort déjà sorti d'un coffre, et toujours en poche : le Mimic peut attaquer.
    // La Plume, elle, est déjà dans le sac : sans elle, le coffre la donnerait.
    beforeEach(async () => {
      await grantQuill(db, player.id)
      await grantCrystalBall(db, player.id)
      await db.update(users).set({ lastChest: 'spell' }).where(eq(users.id, player.id))
      await db.insert(pocketSpells).values({ userId: player.id, spell: 'RESPITE', obtainedAt: NOW })
    })

    /** Ne laisse au joueur qu'une vie : le Mimic la lui prendra. */
    const lastLife = async (): Promise<void> => {
      await db.update(users).set({ lives: 1 }).where(eq(users.id, player.id))
    }

    // Voir specs/champignon.md.
    it('dégrise le joueur intoxiqué qu il tue', async () => {
      await db.update(users).set({ intoxicated: true }).where(eq(users.id, player.id))
      await playLootQuestion('Bordeaux')
      await lastLife()

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.intoxicated).toBe(false)
    })

    it('ne donne rien et retire une seule vie', async () => {
      await db.update(users).set({ intoxicated: true, streak: 7 }).where(eq(users.id, player.id))
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.chest).toEqual({ opened: true, mimic: true, spell: null, key: false, item: null })
      expect(await stock()).toEqual([{ spell: 'RESPITE' }])
      expect(state.lives).toBe(rules.lives - 1)
      expect(state.phase).not.toBe('cooldown')
      expect(state.cooldownUntil).toBeNull()
      expect(state.intoxicated).toBe(true)
      expect((await reload()).streak).toBe(0)
      expect(state.unlocked).toEqual(['MIMIC_DEATH'])
    })

    it('tue le joueur à qui il ne restait qu une vie', async () => {
      await playLootQuestion('Bordeaux')
      await lastLife()

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.lives).toBe(0)
    })

    it('annonce le rattrapage que le Pool Échecs permet', async () => {
      await playLootQuestion('Bordeaux')
      for (const statement of ['Ratée 1 ?', 'Ratée 2 ?', 'Ratée 3 ?']) {
        const questionId = await createQuestion(db, { statement, floor: 2 })
        await db.insert(missedPool).values({ userId: player.id, questionId, floor: 1, lastFailedAt: NOW })
      }
      await lastLife()

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.nextRecovery).toEqual({ total: 3, required: 1 })
    })

    it('envoie en attente comme une perte de dernière vie ordinaire', async () => {
      await playLootQuestion('Bordeaux')
      await lastLife()

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.phase).toBe('cooldown')
      expect(state.cooldownUntil).toBe(new Date(NOW.getTime() + rules.cooldownMs).toISOString())
    })

    it('laisse le verdict lisible : la question était juste', async () => {
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.verdict).toMatchObject({ correct: true, lifeLost: false })
    })

    it('épargne le tout premier coffre ouvert', async () => {
      await db.update(users).set({ lastChest: null }).where(eq(users.id, player.id))
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, rolls(0, 0))

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: SPELL_IDS[0], key: false, item: null })
      expect((await reload()).lastChest).toBe('spell')
    })

    it('n attaque jamais deux fois d affilée', async () => {
      await playLootQuestion('Bordeaux')
      await openPlayerChest(db, await reload(), NOW, givesMimic())
      expect((await reload()).lastChest).toBe('mimic')

      // Le coffre suivant, sur une attente déjà passée.
      await db.update(users).set({ lives: rules.lives, cooldownUntil: null, cooldownStartedAt: null }).where(eq(users.id, player.id))
      // Passé la moitié de l'étage : la clé déjà en main, le coffre retombe au tirage.
      await grantKey(db, await reload(), NOW)
      await playLootQuestion('Bordeaux', STEP * 2 - 1)

      const state = await openPlayerChest(db, await reload(), NOW, rolls(0, 0))

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: SPELL_IDS[0], key: false, item: null })
    })
  })

  describe('plume de copiste', () => {
    beforeEach(async () => {
      await db.update(users).set({ lastChest: 'spell' }).where(eq(users.id, player.id))
      await db.insert(pocketSpells).values({ userId: player.id, spell: 'VITALITY', obtainedAt: NOW })
    })

    const bag = (): Promise<{ item: string }[]> =>
      db.select({ item: items.item }).from(items).where(eq(items.userId, player.id))

    it('est le contenu du premier coffre qui suit Vitalité, sans sort ni Mimic', async () => {
      await playLootQuestion('Bordeaux')

      // Un dé qui tomberait sur le Mimic : il n'est pas jeté.
      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: null, key: false, item: 'SCRIBE_QUILL' })
      expect(state.hasQuill).toBe(true)
      expect(await bag()).toEqual([{ item: 'SCRIBE_QUILL' }])
      expect(await stock()).toEqual([{ spell: 'VITALITY' }])
      expect((await reload()).lastChest).toBe('spell')
    })

    it('ne vient pas avant le premier sort', async () => {
      await db.delete(pocketSpells).where(eq(pocketSpells.userId, player.id))
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, rolls(0, 0))

      expect(state.chest).toMatchObject({ spell: 'VITALITY', item: null })
      expect(await bag()).toEqual([])
    })

    it('ne se donne qu une fois', async () => {
      await grantQuill(db, player.id)
      await grantCrystalBall(db, player.id)
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, rolls(0, 0))

      expect(state.chest).toMatchObject({ item: null })
      expect(await bag()).toHaveLength(2)
    })

    it('laisse la clé passer avant elle', async () => {
      await playLootQuestion('Bordeaux', STEP * 2 - 1)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ key: true, item: null })
      expect(await bag()).toEqual([])
    })
  })

  describe('boule de cristal', () => {
    beforeEach(async () => {
      await db.update(users).set({ lastChest: 'spell' }).where(eq(users.id, player.id))
      await db.insert(pocketSpells).values({ userId: player.id, spell: 'VITALITY', obtainedAt: NOW })
      await grantQuill(db, player.id)
    })

    const bag = (): Promise<{ item: string }[]> =>
      db.select({ item: items.item }).from(items).where(eq(items.userId, player.id))

    it('est le contenu du premier coffre qui suit la Plume, sans sort ni Mimic', async () => {
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: null, key: false, item: 'CRYSTAL_BALL' })
      expect(state.hasCrystalBall).toBe(true)
      expect(await bag()).toContainEqual({ item: 'CRYSTAL_BALL' })
      expect(await stock()).toEqual([{ spell: 'VITALITY' }])
      expect((await reload()).lastChest).toBe('spell')
    })

    it('passe avant le Filet quand une Sangsue l attend aussi', async () => {
      await playLootQuestion('Bordeaux')
      await db.update(seenQuestions).set({ recoveryFailures: 3 }).where(eq(seenQuestions.userId, player.id))

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.chest).toMatchObject({ item: 'CRYSTAL_BALL' })
    })

    it('ne se donne qu une fois', async () => {
      await grantCrystalBall(db, player.id)
      await playLootQuestion('Bordeaux')

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ item: null })
    })
  })

  describe('filet à sangsues', () => {
    beforeEach(async () => {
      await db.update(users).set({ lastChest: 'spell' }).where(eq(users.id, player.id))
      await db.insert(pocketSpells).values({ userId: player.id, spell: 'VITALITY', obtainedAt: NOW })
      await grantQuill(db, player.id)
      await grantCrystalBall(db, player.id)
    })

    const bag = (): Promise<{ item: string }[]> =>
      db.select({ item: items.item }).from(items).where(eq(items.userId, player.id))

    /** La première des questions vues devient une Sangsue, ou s'en approche. */
    async function failInRecovery(failures: number): Promise<void> {
      await db.update(seenQuestions).set({ recoveryFailures: failures }).where(eq(seenQuestions.userId, player.id))
    }

    it('est le contenu du premier coffre qui suit la première Sangsue, sans sort ni Mimic', async () => {
      await playLootQuestion('Bordeaux')
      await failInRecovery(3)

      const state = await openPlayerChest(db, await reload(), NOW, givesMimic())

      expect(state.chest).toEqual({ opened: true, mimic: false, spell: null, key: false, item: 'LEECH_NET' })
      expect(state.hasLeechNet).toBe(true)
      expect(await bag()).toContainEqual({ item: 'LEECH_NET' })
      expect(await stock()).toEqual([{ spell: 'VITALITY' }])
      expect((await reload()).lastChest).toBe('spell')
    })

    it('ne vient pas sous le seuil de sangsue', async () => {
      await playLootQuestion('Bordeaux')
      await failInRecovery(2)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ item: null })
      expect(state.hasLeechNet).toBe(false)
    })

    it('ne se donne qu une fois', async () => {
      await grantLeechNet(db, player.id)
      await playLootQuestion('Bordeaux')
      await failInRecovery(3)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ item: null })
      expect(await bag()).toHaveLength(3)
    })

    it('laisse passer la Plume avant lui', async () => {
      await db.delete(items).where(eq(items.userId, player.id))
      await playLootQuestion('Bordeaux')
      await failInRecovery(3)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ item: 'SCRIBE_QUILL' })
    })

    it('laisse la clé passer avant lui', async () => {
      await playLootQuestion('Bordeaux', STEP * 2 - 1)
      await failInRecovery(3)

      const state = await openPlayerChest(db, await reload(), NOW, givesSpell())

      expect(state.chest).toMatchObject({ key: true, item: null })
    })
  })

  describe('contestation', () => {
    it('ne fait pas naître de coffre sur une question loot ratée puis reconnue juste', async () => {
      await playLootQuestion('Toulouse')
      const verdict = await readGameState(db, await reload(), NOW)

      await openDispute(db, await reload(), verdict.verdict!.questionId, NOW)
      const [dispute] = await db.select().from(disputes)
      await settleDispute(db, dispute.id, 'accepted', NOW)

      const state = await readGameState(db, await reload(), NOW)

      // Le verdict devient juste — c'est ce que l'arbitrage établit — mais le
      // coffre reste perdu : le statut était attaché au passage, qui est fini.
      expect(state.verdict).toMatchObject({ correct: true })
      expect(state.chest).toBeNull()
    })
  })

  describe('passage à la suite', () => {
    it('ne sert pas la question suivante tant que le coffre est fermé', async () => {
      await playLootQuestion('Bordeaux')

      const state = await serveNextQuestion(db, await reload(), NOW)

      expect(state.question).toBeNull()
      expect(state.chest).toEqual({ opened: false, mimic: false, spell: null, key: false, item: null })
    })

    it('sert la suivante une fois le coffre ouvert', async () => {
      await playLootQuestion('Bordeaux')
      await openPlayerChest(db, await reload(), NOW, givesSpell())

      const state = await serveNextQuestion(db, await reload(), NOW)

      expect(state.question).not.toBeNull()
      expect(state.chest).toBeNull()
    })

    it('n emporte pas le coffre sur la question suivante', async () => {
      await playLootQuestion('Bordeaux')
      await openPlayerChest(db, await reload(), NOW, givesSpell())
      await serveNextQuestion(db, await reload(), NOW)

      // Relu depuis la base, pas depuis ce que l'action vient de rendre : c'est
      // là qu'un coffre resté accroché à la réservation se verrait.
      const later = await readGameState(db, await reload(), NOW)

      expect(later.chest).toBeNull()
    })
  })
})
