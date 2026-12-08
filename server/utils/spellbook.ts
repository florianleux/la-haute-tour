import { and, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { rulesForFloor } from './rules'
import { activeEffects, missedPool, seenQuestions, users } from '../db/schema'
import type { FloorRules } from './rules'
import type { Database } from '../db/client'
import type { User } from '../db/schema'
import { SPELL_IDS } from '../../shared/utils/spells'
import type { SpellEffect, SpellFace, SpellId } from '../../shared/utils/spells'

/**
 * Les règles qu'un sort peut changer de façon visible, et que l'infobulle d'un
 * effet chiffre. Dérivées des règles elles-mêmes : un nom qui n'en est pas une
 * ne compile pas. Voir `stakeOf` dans server/utils/game.ts.
 */
export type StakeRule = Extract<keyof FloorRules, 'lives' | 'ascentTimerMs' | 'cooldownMs' | 'recoveryQuestions' | 'recoverySuccessesToResume'>

/**
 * Jusqu'à quand un effet agit, une fois qu'il agit : toute la tentative, l'attente
 * où il est parti, le rattrapage qui la clôt, ou l'instant du lancer.
 * Voir specs/bonus.md#ancrage-et-durée-de-vie.
 */
export type SpellLifetime = 'attempt' | 'cooldown' | 'recovery' | 'instant'

/**
 * Le grimoire : ce que fait chaque sort, en un seul endroit.
 *
 * Un sort a deux faces d'action : il **module les règles** de la tentative où il
 * s'ancre, ou de l'attente qu'il vise (Vitalité change les vies, Chronomancie
 * les timers, Répit l'attente en cours, Indulgence le tirage de rattrapage), et il peut **agir à l'instant** du lancer
 * (Purge vide une ligne du Pool Échecs, Répit recalcule l'échéance). Le grimoire
 * possède les deux ; le reste du système dispatch par identifiant de sort.
 *
 * Ajouter un sort au catalogue, c'est ajouter une entrée ci-dessous — et rien
 * d'autre. Le déclencheur « attente ou tentative » est déjà un catalogue
 * (`COOLDOWN_BOUND_SPELL_IDS` dans `shared/utils/spells.ts`) ; la modulation,
 * l'action instantanée, la durée de vie et la règle que l'infobulle chiffre le
 * sont ici. Voir ADR 0004 et `specs/bonus.md#catalogue`.
 */
interface SpellEntry {
  /** Jusqu'à quand l'effet agit, ce que son infobulle dit au joueur. */
  lifetime: SpellLifetime

  /**
   * La règle que chaque face change, celle que le joueur voit bouger. Écrite à
   * côté de `modulateRules` pour qu'un sort ne se décrive qu'à un endroit.
   * Absente pour un sort qui ne module rien.
   */
  stakes?: Record<SpellFace, StakeRule>

  /**
   * La part des règles que ce sort module. Reçoit les règles de l'étage (la
   * base, jamais l'accumulateur du fold) et les effets posés sur le joueur.
   * Compte ses propres faces — chaque sort est self-contained.
   */
  modulateRules?: (rules: FloorRules, effects: SpellEffect[]) => Partial<FloorRules>

  /**
   * Ce que ce sort fait à l'instant du lancer, sur la cible. `face` est la face
   * appliquée (blanche sur soi/allié, noire sur ennemi) — chaque sort décide
   * s'il en lit. `aimedQuestionId` est la question visée, quand le lanceur en
   * vise une : seule la Purge sur soi le fait. Optionnel : Vitalité et
   * Chronomancie n'agissent pas à l'instant.
   */
  actInstantly?: (db: Database, target: User, face: SpellFace, aimedQuestionId?: string) => Promise<void>
}

export const SPELLS: Record<SpellId, SpellEntry> = {
  VITALITY: {
    lifetime: 'attempt',
    stakes: { boon: 'lives', curse: 'lives' },
    // Additive : le mode de cumul est propre à chaque sort. Le plancher n'est
    // pas la règle — c'est la limite d'effets négatifs qui garantit qu'il reste
    // une vie, et elle suffit tant qu'elle tient. Elle se tient au tirage, donc
    // par une lecture : deux lanceurs qui frappent la même cible au même instant
    // peuvent lui poser une malédiction de trop. Assumé pour tout le reste — un
    // timer divisé une fois de plus ne casse rien — mais pas ici : une tentative
    // à zéro vie ne se joue pas. Voir specs/bonus.md#limite-deffets-négatifs.
    modulateRules: (rules, effects) => ({
      lives: Math.max(1, rules.lives + netOf(effects, 'VITALITY') * rules.vitalityLives),
    }),
  },

  RESPITE: {
    lifetime: 'cooldown',
    stakes: { boon: 'cooldownMs', curse: 'cooldownMs' },
    // Multiplicatif : diviser plutôt que soustraire est ce qui empêche une
    // attente d'atteindre zéro, quel que soit l'empilement. Le blanc raccourcit
    // l'attente — d'où la division. Voir specs/bonus.md#cumul.
    modulateRules: (rules, effects) => ({
      cooldownMs: rules.cooldownMs / rules.respiteFactor ** netOf(effects, 'RESPITE'),
    }),

    // L'échéance de l'attente, refaite à partir de son début et de tout ce qui
    // est posé sur elle — jamais grignotée depuis ce qu'il en restait. Deux Répit
    // divisent donc la durée d'origine par quatre, dans l'ordre qu'on voudra.
    // Sur un allié en pleine ascension, il n'y a rien à raccourcir et le sort est
    // gaspillé — même logique qu'un pool vide. Voir specs/bonus.md#catalogue.
    actInstantly: async (db, target) => {
      const startedAt = target.cooldownStartedAt
      if (!startedAt) {
        return
      }
      await reshapeCooldown(db, target, startedAt)
    },
  },

  CHRONOMANCY: {
    lifetime: 'attempt',
    stakes: { boon: 'ascentTimerMs', curse: 'ascentTimerMs' },
    // Toute la tentative, ascension et rattrapage : Chronomancie ne porte pas
    // sur une question mais sur celles qu'ouvre la tentative où elle s'ancre.
    // Multiplicatif comme Répit, et pour la même raison : aucun empilement ne
    // ramène un timer à zéro, donc aucun plancher n'est nécessaire.
    // Voir specs/bonus.md#cumul.
    modulateRules: (rules, effects) => {
      const chronomancy = netOf(effects, 'CHRONOMANCY')
      return {
        ascentTimerMs: rules.ascentTimerMs * rules.chronomancyFactor ** chronomancy,
        recoveryTimerMs: rules.recoveryTimerMs * rules.chronomancyFactor ** chronomancy,
      }
    },
  },

  INDULGENCE: {
    lifetime: 'recovery',
    // Asymétrique comme sa modulation : la blanche rallonge le tirage, la noire
    // relève le nombre de bonnes réponses exigées.
    stakes: { boon: 'recoveryQuestions', curse: 'recoverySuccessesToResume' },
    // Indulgence n'est pas symétrique : sa face noire exige un perfect, elle ne
    // raccourcit pas le tirage. Seules les blanches comptent dans le nombre de
    // questions. Voir specs/bonus.md#cumul.
    //
    // Le seuil qui autorise le rattrapage ne bouge pas : `poolSizeForRecovery`
    // reste ce qu'il est, sinon le sort empêcherait le rattrapage qu'il est censé
    // rallonger. Le sort ne touche pas à ce champ — le fold le laisse à sa valeur
    // de base. Voir specs/bonus.md#catalogue.
    modulateRules: (rules, effects) => {
      const indulgence = boonsOf(effects, 'INDULGENCE')
      const perfectRequired = cursesOf(effects, 'INDULGENCE') > 0

      // Arrondi à l'entier : on tire des questions, pas des fractions. Le tirage
      // s'arrête de toute façon à ce que le pool contient.
      const recoveryQuestions = Math.round(rules.recoveryQuestions * rules.indulgenceFactor ** indulgence)

      // Le perfect exigé : autant de bonnes réponses que de questions tirées. Il
      // est booléen, donc idempotent — deux Indulgence noires valent une. Et il se
      // compose avec la blanche plutôt que de s'annuler : deux fois plus de
      // questions, toutes à réussir. Voir specs/bonus.md#cumul.
      return {
        recoveryQuestions,
        recoverySuccessesToResume: perfectRequired ? recoveryQuestions : rules.recoverySuccessesToResume,
      }
    },
  },

  PURGE: {
    lifetime: 'instant',
    // Purge ne module rien : elle mord le Pool Échecs à l'instant du lancer. Le
    // pool existe quelle que soit la phase de la cible, donc elle agit même sur
    // qui n'attend pas. Sa face décide de ce qu'elle y fait : la blanche en sort
    // une question, la noire remet à zéro le compteur de réussites de l'une
    // d'elles. Voir specs/bonus.md#catalogue.
    actInstantly: purgePool,
  },
}

/**
 * Les règles telles qu'un joueur les joue : celles de son étage, modulées par
 * les effets posés sur lui. Un effet ne remplace jamais une règle — il l'écarte
 * de ce que le jeu de règles dit, du facteur que ce même jeu de règles porte.
 * C'est ici que la lecture cesse de dépendre du seul étage.
 *
 * Le fold passe les règles de base à chaque sort, et chaque sort rend la part
 * qu'il module. Aucun sort ne lit la sortie d'un autre : ce que Vitalité fait
 * des vies ne dépend pas de ce que Répit fait de l'attente.
 *
 * Les deux faces se composent plutôt qu'elles ne s'annulent : deux blanches et
 * une noire valent une vie de plus, pas deux qui se neutralisent puis une.
 * Voir `specs/mecanique.md#ce-que-les-sorts-modifient` et `specs/bonus.md#cumul`.
 */
export function rulesWithEffects(rules: FloorRules, effects: SpellEffect[]): FloorRules {
  return SPELL_IDS.reduce<FloorRules>(
    (acc, id) => {
      const modulate = SPELLS[id]?.modulateRules
      return modulate ? { ...acc, ...modulate(rules, effects) } : acc
    },
    { ...rules },
  )
}

/** La question est encore au Pool Échecs du joueur : celle qu'une Purge sur soi vise doit l'être. */
export async function isInMissedPool(db: Database, user: User, questionId: string): Promise<boolean> {
  const [row] = await db
    .select({ questionId: missedPool.questionId })
    .from(missedPool)
    .where(and(eq(missedPool.userId, user.id), eq(missedPool.questionId, questionId)))
    .limit(1)

  return row !== undefined
}

/**
 * Ce que Purge fait au Pool Échecs, selon sa face.
 *
 * Blanche, une question en sort sans avoir été rejouée — le seul chemin du jeu
 * pour ça. Sur soi, c'est celle que le lanceur a visée. Sur un allié, qui ne
 * voit pas le pool qu'il touche, c'est la pire : la question aux plus d'échecs
 * de rattrapage, donc une Sangsue d'abord, au hasard entre ex æquo. Elle en sort
 * comme elle en sortirait par le seuil de réussites : la ligne du pool part, le
 * passage reste vu, la progression d'étage ne bouge pas.
 *
 * Noire, une question tirée au hasard reste, et c'est son **compteur de
 * réussites** qui retombe à zéro : tout le rattrapage déjà fait sur elle est à
 * refaire.
 *
 * Sur le pool vide d'un allié ou d'un ennemi il n'y a rien à mordre, et le
 * sort est gaspillé — sans erreur. Sur soi, il ne part pas : sans question à
 * viser, castSpell le refuse avant.
 * Voir `specs/bonus.md#catalogue` et docs/adr/0014-la-purge-blanche-se-vise.md.
 */
async function purgePool(db: Database, target: User, face: SpellFace, aimedQuestionId?: string): Promise<void> {
  // Tirage et coup en une seule instruction. En deux — lire puis écrire — deux
  // lanceurs simultanés pourraient désigner la même ligne et n'en toucher
  // qu'une, là où la spec en promet deux. Voir specs/bonus.md#cumul.
  const pool = alias(missedPool, 'pool')
  const order = face === 'curse'
    ? sql`RANDOM()`
    : sql`(select ${seenQuestions.recoveryFailures} from ${seenQuestions}
        where ${seenQuestions.userId} = ${target.id}
        and ${seenQuestions.questionId} = ${pool.questionId}) desc, RANDOM()`
  const drawn = and(
    eq(missedPool.userId, target.id),
    aimedQuestionId !== undefined
      ? eq(missedPool.questionId, aimedQuestionId)
      : eq(missedPool.questionId, sql`(select ${pool.questionId} from ${missedPool} as ${pool}
        where ${pool.userId} = ${target.id}
        order by ${order} limit 1)`),
  )

  if (face === 'curse') {
    await db.update(missedPool).set({ poolSuccesses: 0 }).where(drawn)
    return
  }

  await db.delete(missedPool).where(drawn)
}

/**
 * L'échéance de l'attente, refaite à partir de son début et de tout ce qui est
 * posé sur elle — jamais grignotée depuis ce qu'il en restait. Deux Répit
 * divisent donc la durée d'origine par quatre, dans l'ordre qu'on voudra.
 *
 * Ce que cette attente-ci dure, et non ce que le jeu de règles dit d'une
 * attente : celle qui suit un rattrapage entièrement manqué est plus courte, et
 * la recalculer sur les six heures de l'autre la rallongerait.
 */
async function reshapeCooldown(db: Database, target: User, startedAt: Date): Promise<void> {
  const baseMs = target.cooldownBaseMs

  if (baseMs === null) {
    return
  }

  const onThisCooldown = await db
    .select({ spell: activeEffects.spell, face: activeEffects.face })
    .from(activeEffects)
    .where(and(
      eq(activeEffects.userId, target.id),
      eq(activeEffects.targetCooldownStartedAt, startedAt),
    ))

  // Le jeu de règles module la durée, on lui donne celle de cette attente-là.
  const rules = { ...rulesForFloor(target.currentFloor), cooldownMs: baseMs }
  const { cooldownMs } = rulesWithEffects(rules, onThisCooldown)

  await db
    .update(users)
    .set({ cooldownUntil: new Date(startedAt.getTime() + cooldownMs) })
    .where(eq(users.id, target.id))
}

/**
 * Combien d'exemplaires d'un sort, d'une face donnée, sont posés. La brique des
 * deux lectures qui suivent — un sort symétrique compte la différence, un sort
 * qui ne l'est pas compte une face à part. Voir `specs/bonus.md#cumul`.
 */
function facesOf(effects: SpellEffect[], spell: SpellId, face: SpellFace): number {
  return effects.filter(effect => effect.spell === spell && effect.face === face).length
}

/**
 * Ce qu'un empilement d'un même sort pèse : une face blanche compte pour un,
 * une noire pour moins un. Les deux faces se composent — elles ne s'annulent pas
 * d'office, c'est l'arithmétique du sort qui décide de ce que ça donne.
 * Voir `specs/bonus.md#cumul`.
 */
function netOf(effects: SpellEffect[], spell: SpellId): number {
  return facesOf(effects, spell, 'boon') - facesOf(effects, spell, 'curse')
}

/**
 * Les seules faces blanches d'un sort. Pour ceux dont les deux faces ne font pas
 * la même chose en sens inverse : compter une noire pour moins un leur ferait
 * produire un effet que la spec ne leur donne pas. Voir `specs/bonus.md#cumul`.
 */
function boonsOf(effects: SpellEffect[], spell: SpellId): number {
  return facesOf(effects, spell, 'boon')
}

/** Les seules faces noires d'un sort, pour la même raison que `boonsOf`. */
function cursesOf(effects: SpellEffect[], spell: SpellId): number {
  return facesOf(effects, spell, 'curse')
}
