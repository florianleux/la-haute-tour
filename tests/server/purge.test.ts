import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { activeEffects, pocketSpells, missedPool, seenQuestions, users } from '../../server/db/schema'
import { readGameState, readMissedPool, serveNextQuestion } from '../../server/utils/game'
import { castSpell } from '../../server/utils/effects'
import { rulesForFloor } from '../../server/utils/rules'
import { createPlayer, createQuestion, createTestDatabase, loadPlayer, markSeen } from '../helpers/db'
import { installNitroGlobals } from '../helpers/nitro'
import type { Database } from '../../server/db/client'
import type { User } from '../../server/db/schema'

installNitroGlobals()

const NOW = new Date('2026-09-06T12:00:00.000Z')
const rules = rulesForFloor(1)
const COOLDOWN_OVER = new Date(NOW.getTime() + rules.cooldownMs + 1_000)

describe('Purge, sur le Pool Échecs', () => {
  let db: Database
  let player: User

  beforeEach(async () => {
    db = await createTestDatabase()
    const id = await createPlayer(db, {
      lives: 0,
      cooldownUntil: new Date(NOW.getTime() + rules.cooldownMs),
    })
    player = await loadPlayer(db, id)
    // Une question encore à voir : sans elle l'étage serait fini, et le palier
    // primerait sur l'attente.
    await createQuestion(db, { statement: 'Encore à voir ?', accepted: ['oui'] })
  })

  const reload = (): Promise<User> => loadPlayer(db, player.id)

  /**
   * Un exemplaire en poche, puis lancé sur soi pendant l'attente, sur la
   * question visée — à défaut, la première du pool, comme un joueur qui en
   * choisit une. Pool vide, rien à viser.
   */
  async function castPurge(aimedQuestionId?: string): Promise<void> {
    await db.insert(pocketSpells).values({ userId: player.id, spell: 'PURGE', obtainedAt: NOW })
    await castSpell(db, await reload(), 'PURGE', 'self', NOW, {
      aimedQuestionId: aimedQuestionId ?? (await pool())[0],
    })
  }

  /** Remplit le Pool Échecs du joueur. */
  async function fillPool(size: number): Promise<string[]> {
    const ids: string[] = []
    for (let i = 0; i < size; i++) {
      const questionId = await createQuestion(db, { statement: `Ratée ${i} ?`, accepted: [`r${i}`] })
      await markSeen(db, player.id, questionId, { floor: 1, correct: false })
      await db.insert(missedPool).values({ userId: player.id, questionId, floor: 1, lastFailedAt: NOW })
      ids.push(questionId)
    }
    return ids
  }

  const pool = async (): Promise<string[]> =>
    (await db.select().from(missedPool).where(eq(missedPool.userId, player.id)))
      .map(row => row.questionId)

  it('retire une question du Pool Échecs, tout de suite', async () => {
    await fillPool(4)

    await castPurge()

    expect(await pool()).toHaveLength(3)
  })

  it('atteint les erreurs d un étage déjà quitté', async () => {
    await fillPool(4)
    await db.update(users).set({ currentFloor: 2 }).where(eq(users.id, player.id))

    await castPurge()

    expect(await pool()).toHaveLength(3)
  })

  // Elle en sort comme elle en sortirait par le seuil de réussites : le passage
  // reste vu, donc l'étage ne recule pas. Voir specs/mecanique.md#pool-échecs.
  it('laisse la question vue : la progression d étage ne bouge pas', async () => {
    const ids = await fillPool(4)

    await castPurge()

    const remaining = await pool()
    const purged = ids.find(id => !remaining.includes(id))!
    const seen = await db
      .select()
      .from(seenQuestions)
      .where(and(eq(seenQuestions.userId, player.id), eq(seenQuestions.questionId, purged)))

    expect(seen).toHaveLength(1)
    expect((await reload()).floorSeen).toBe(4)
  })

  // Pool vide : rien à viser, donc rien ne part, et l'exemplaire reste en poche.
  // Voir docs/adr/0014-la-purge-blanche-se-vise.md.
  it('refuse une Purge sur soi sans question visée, et garde l exemplaire', async () => {
    await expect(castPurge()).rejects.toMatchObject({ statusCode: 400 })

    expect(await db.select().from(activeEffects)).toHaveLength(0)
    expect(await db.select().from(pocketSpells).where(eq(pocketSpells.userId, player.id))).toHaveLength(1)
  })

  // Ponctuel et sans interaction : deux lancers sortent deux questions.
  // Voir specs/bonus.md#cumul.
  it('en retire deux quand le joueur lance deux fois', async () => {
    await fillPool(4)

    await castPurge()
    await castPurge()

    expect(await pool()).toHaveLength(2)
  })

  // Purge est liée à l'attente : chacune y occupe une place du plafond d'effets
  // positifs, et c'est ce qui empêche de vider le pool d'un coup.
  // Voir specs/bonus.md#limite-deffets-positifs.
  it('s arrête au plafond d effets positifs : la troisième ne retire rien', async () => {
    await fillPool(4)

    await castPurge()
    await castPurge()
    await castPurge()

    expect(await pool()).toHaveLength(2)
  })

  // Ponctuel, sans interaction : chaque lancer sort sa question, et deux
  // n'interagissent pas, même d'une attente à l'autre. Voir specs/bonus.md#cumul.
  it('sort une seconde question au lancer suivant, sans interaction', async () => {
    const ids = await fillPool(4)
    await castPurge()
    const afterFirst = await pool()

    // Une seconde attente : la Purge de la première n'y occupe plus de place.
    const nextStart = new Date(NOW.getTime() + rules.cooldownMs)
    await db
      .update(users)
      .set({
        cooldownStartedAt: nextStart,
        cooldownUntil: new Date(nextStart.getTime() + rules.cooldownMs),
        cooldownBaseMs: rules.cooldownMs,
      })
      .where(eq(users.id, player.id))

    await castPurge()

    const afterSecond = await pool()
    expect(afterSecond).toHaveLength(2)
    // Deux questions différentes sont parties, jamais deux fois la même.
    expect(new Set([...afterSecond, ...ids]).size).toBe(ids.length)
    expect(afterFirst.filter(id => !afterSecond.includes(id))).toHaveLength(1)
  })

  it('reflète le pool réduit dans ce que l écran d attente lit', async () => {
    await fillPool(4)

    await castPurge()

    const page = await readMissedPool(db, await reload(), { limit: 10, offset: 0 })
    expect(page.total).toBe(3)
    expect(page.entries).toHaveLength(3)
  })

  // Assumé : vider son pool est un objectif de jeu légitime, et le plafond de
  // deux magies blanches portées empêche de le vider d'un coup.
  // Voir specs/bonus.md#catalogue.
  it('peut faire passer le pool sous le seuil, et l attente mène alors à une reprise', async () => {
    await fillPool(rules.poolSizeForRecovery)

    await castPurge()

    const state = await readGameState(db, await reload(), COOLDOWN_OVER)
    expect(state.phase).toBe('ascent')
    expect(state.lives).toBe(rules.lives)
  })

  it('laisse le rattrapage s ouvrir tant que le pool tient le seuil', async () => {
    await fillPool(rules.poolSizeForRecovery + 1)

    await castPurge()
    await serveNextQuestion(db, await reload(), COOLDOWN_OVER)

    expect((await readGameState(db, await reload(), COOLDOWN_OVER)).phase).toBe('recovery')
  })

  it('se lit sur l écran d attente, et au journal du lanceur', async () => {
    await fillPool(2)

    await castPurge()

    const state = await readGameState(db, await reload(), NOW)
    expect(state.effects).toMatchObject([{ spell: 'PURGE', face: 'boon', state: 'pending' }])
  })

  // Sur soi, le lanceur voit son pool : il choisit la question qui part.
  // Voir docs/adr/0014-la-purge-blanche-se-vise.md.
  it('retire la question visée, et elle seule', async () => {
    const ids = await fillPool(4)

    await castPurge(ids[2])

    expect((await pool()).sort()).toEqual([ids[0], ids[1], ids[3]].sort())
  })

  it('refuse une question visée absente du pool, et garde l exemplaire', async () => {
    await fillPool(2)
    const elsewhere = await createQuestion(db, { statement: 'Jamais ratée ?', accepted: ['x'] })

    await expect(castPurge(elsewhere)).rejects.toMatchObject({ statusCode: 409 })

    expect(await pool()).toHaveLength(2)
    expect(await db.select().from(pocketSpells).where(eq(pocketSpells.userId, player.id))).toHaveLength(1)
    expect(await db.select().from(activeEffects)).toHaveLength(0)
  })
})
