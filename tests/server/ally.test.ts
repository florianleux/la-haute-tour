import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { activeEffects, pocketSpells, missedPool, seenQuestions, users } from '../../server/db/schema'
import {
  castSpell,
  effectsQuery,
  castLogQuery,
  receivedLogQuery,
  toCastViews,
  toEffectViews,
  toReceivedViews,
} from '../../server/utils/effects'
import { readGameState } from '../../server/utils/game'
import { rulesForFloor } from '../../server/utils/rules'
import { createPlayer, createQuestion, createTestDatabase, loadPlayer, markSeen, targetable } from '../helpers/db'
import { installNitroGlobals } from '../helpers/nitro'
import type { Database } from '../../server/db/client'
import type { User } from '../../server/db/schema'
import type { SpellId } from '../../shared/utils/spells'

installNitroGlobals()

const NOW = new Date('2026-09-06T12:00:00.000Z')
const rules = rulesForFloor(1)
const FULL_DEADLINE = new Date(NOW.getTime() + rules.cooldownMs)

describe('lancer sur un allié', () => {
  let db: Database
  let caster: User

  beforeEach(async () => {
    db = await createTestDatabase()
    // Un étage qui contient de quoi jouer : sans deck, tout le monde serait au
    // palier et personne ne serait éligible.
    await createQuestion(db, { statement: 'Encore à voir ?', accepted: ['oui'] })

    const id = await createPlayer(db, {
      discordId: 'caster',
      username: 'gandalf',
      team: 'TLM',
      floorSeen: 1,
      lives: 0,
      cooldownUntil: FULL_DEADLINE,
    })
    caster = await loadPlayer(db, id)
  })

  /** Un coéquipier, en pleine ascension et sa première tentative finie, sauf mention contraire. */
  async function ally(name: string, state: Parameters<typeof createPlayer>[1] = {}): Promise<User> {
    const id = await createPlayer(db, {
      discordId: `ally-${name}`,
      username: name,
      team: 'TLM',
      ...targetable(NOW),
      ...state,
    })

    return loadPlayer(db, id)
  }

  /** Un exemplaire en poche, puis lancé sur la catégorie Allié. */
  async function cast(spell: SpellId, at: Date = NOW): Promise<void> {
    await db.insert(pocketSpells).values({ userId: caster.id, spell, obtainedAt: at })
    await castSpell(db, await loadPlayer(db, caster.id), spell, 'ally', at)
  }

  /** Les effets vivants d'un joueur, tels que son écran les lit. */
  async function effectsOn(user: User): Promise<unknown[]> {
    return toEffectViews(await effectsQuery(db, user.id), await loadPlayer(db, user.id))
  }

  it('pose l effet sur l allié tiré, jamais sur le lanceur', async () => {
    const samsagace = await ally('samsagace')

    await cast('VITALITY')

    expect(await effectsOn(samsagace)).toEqual([
      { spell: 'VITALITY', face: 'boon', casterName: 'gandalf', state: 'pending', lifetime: 'attempt' },
    ])
    expect(await effectsOn(caster)).toEqual([])
  })

  // Pool vide : le sort part et ne fait rien. Gaspillé, comme Purge sur un Pool
  // Échecs vide. Voir specs/bonus.md#tirage-de-la-cible.
  it('dépense l exemplaire même sans cible éligible', async () => {
    await cast('VITALITY')

    expect(await db.select().from(pocketSpells).where(eq(pocketSpells.userId, caster.id))).toHaveLength(0)

    const [posed] = await db.select().from(activeEffects)
    expect(posed.userId).toBeNull()
  })

  // Un allié qui porte déjà son plafond de magies blanches sort du tirage, comme
  // un ennemi saturé de noires : le sort part et ne touche personne.
  // Voir specs/bonus.md#limite-deffets-positifs.
  it('retire du tirage l allié qui porte déjà deux magies blanches', async () => {
    const samsagace = await ally('samsagace')
    const other = await createPlayer(db, { discordId: 'other', username: 'radagast', team: 'TLM' })
    await db.insert(activeEffects).values(Array.from({ length: rules.maxBoons }, () => ({
      userId: samsagace.id,
      casterId: other,
      spell: 'VITALITY' as const,
      face: 'boon' as const,
      castAt: NOW,
      castCooldownStartedAt: NOW,
    })))

    await cast('VITALITY')

    const posed = await db.select().from(activeEffects).where(eq(activeEffects.casterId, caster.id))
    expect(posed.map(row => row.userId)).toEqual([null])
    expect(await effectsOn(samsagace)).toHaveLength(rules.maxBoons)
  })

  // La cible lit sur son propre écran d'attente ce qu'elle a reçu, et de qui.
  // Voir specs/bonus.md#ce-que-voit-la-cible-et-ce-que-voit-le-lanceur.
  it('se lit sur l écran d attente de la cible, nom du lanceur compris', async () => {
    const allyInCooldown = await ally('samsagace', { lives: 0, cooldownUntil: FULL_DEADLINE })

    await cast('VITALITY')

    const state = await readGameState(db, await loadPlayer(db, allyInCooldown.id), NOW)
    expect(state.effects).toMatchObject([
      { spell: 'VITALITY', face: 'boon', casterName: 'gandalf', state: 'pending', lifetime: 'attempt' },
    ])
  })

  // Sans équipe, la catégorie n'existe pas pour lui : elle ne lui est pas
  // proposée, et l'URL ne la lui vend pas non plus — l'exemplaire reste en
  // poche. Voir specs/equipes.md#le-joueur-sans-équipe.
  it('ne dépense rien quand le lanceur n a pas d équipe', async () => {
    await ally('samsagace')
    await db.update(users).set({ team: null }).where(eq(users.id, caster.id))

    await cast('VITALITY')

    expect(await db.select().from(pocketSpells).where(eq(pocketSpells.userId, caster.id))).toHaveLength(1)
    expect(await db.select().from(activeEffects)).toHaveLength(0)
  })

  it('dit au lanceur qui il a touché, et à la cible de qui elle le tient', async () => {
    const samsagace = await ally('samsagace')

    await cast('VITALITY')

    expect(toCastViews(await castLogQuery(db, caster.id)))
      .toMatchObject([{ spell: 'VITALITY', targetName: 'samsagace' }])
    expect(toReceivedViews(await receivedLogQuery(db, samsagace.id)))
      .toMatchObject([{ spell: 'VITALITY', face: 'boon', casterName: 'gandalf' }])
  })

  it('nomme personne au journal quand le tirage n a désigné personne', async () => {
    await cast('VITALITY')

    expect(toCastViews(await castLogQuery(db, caster.id)))
      .toMatchObject([{ spell: 'VITALITY', targetName: null }])
  })

  it('ne montre pas au lanceur ce qu il a lancé sur lui-même comme reçu', async () => {
    await db.insert(pocketSpells).values({ userId: caster.id, spell: 'VITALITY', obtainedAt: NOW })
    await castSpell(db, caster, 'VITALITY', 'self', NOW)

    expect(toReceivedViews(await receivedLogQuery(db, caster.id))).toEqual([])
  })

  // Le déclencheur en cours est celui de la cible : c'est son attente à elle que
  // le Répit raccourcit. Voir specs/bonus.md#ancrage-et-durée-de-vie.
  it('raccourcit l attente de l allié, pas celle du lanceur', async () => {
    const allyInCooldown = await ally('samsagace', { lives: 0, cooldownUntil: FULL_DEADLINE })

    await cast('RESPITE')

    const target = await loadPlayer(db, allyInCooldown.id)
    expect(target.cooldownUntil?.getTime())
      .toBe(allyInCooldown.cooldownStartedAt!.getTime() + rules.cooldownMs / rules.respiteFactor)
    expect((await loadPlayer(db, caster.id)).cooldownUntil?.getTime())
      .toBe(FULL_DEADLINE.getTime())
  })

  it('vide une ligne du Pool Échecs de l allié, pas de celui du lanceur', async () => {
    const samsagace = await ally('samsagace')
    await missQuestion(samsagace.id)
    await missQuestion(caster.id)

    await cast('PURGE')

    expect(await db.select().from(missedPool).where(eq(missedPool.userId, samsagace.id))).toHaveLength(0)
    expect(await db.select().from(missedPool).where(eq(missedPool.userId, caster.id))).toHaveLength(1)
  })

  // Le lanceur ne voit pas le pool de l'allié : la Purge prend la pire question,
  // une Sangsue d'abord. Voir docs/adr/0014-la-purge-blanche-se-vise.md.
  it('retire la Sangsue de l allié plutôt qu une autre', async () => {
    const samsagace = await ally('samsagace')
    const easy = await missQuestion(samsagace.id, 1)
    const leech = await missQuestion(samsagace.id, rules.leechThreshold)
    const fresh = await missQuestion(samsagace.id)

    await cast('PURGE')

    const left = (await db.select().from(missedPool).where(eq(missedPool.userId, samsagace.id)))
      .map(row => row.questionId)
    expect(left.sort()).toEqual([easy, fresh].sort())
    expect(left).not.toContain(leech)
  })

  it('sans Sangsue, retire la question aux plus d échecs de rattrapage', async () => {
    const samsagace = await ally('samsagace')
    const once = await missQuestion(samsagace.id, 1)
    const twice = await missQuestion(samsagace.id, 2)
    const never = await missQuestion(samsagace.id)

    await cast('PURGE')

    const left = (await db.select().from(missedPool).where(eq(missedPool.userId, samsagace.id)))
      .map(row => row.questionId)
    expect(left.sort()).toEqual([once, never].sort())
    expect(left).not.toContain(twice)
  })

  // Un sort lié à l'attente n'a rien à mordre chez qui n'en vit pas : il part,
  // et le journal le dit. Voir specs/bonus.md#ancrage-et-durée-de-vie.
  it('ne fait rien d un sort lié à l attente sur un allié qui n attend pas', async () => {
    const climbing = await ally('samsagace')

    await cast('RESPITE')

    expect(await effectsOn(climbing)).toEqual([])
    expect((await loadPlayer(db, climbing.id)).cooldownUntil).toBeNull()
  })

  /** Une question ratée, dans le Pool Échecs de ce joueur-là. */
  async function missQuestion(userId: number, recoveryFailures = 0): Promise<string> {
    const questionId = await createQuestion(db, { statement: `Ratée de ${userId} ?`, accepted: ['non'] })
    await markSeen(db, userId, questionId, { floor: 1, correct: false })
    await db.update(seenQuestions).set({ recoveryFailures })
      .where(and(eq(seenQuestions.userId, userId), eq(seenQuestions.questionId, questionId)))
    await db.insert(missedPool).values({ userId, questionId, floor: 1, lastFailedAt: NOW })
    return questionId
  }
})
