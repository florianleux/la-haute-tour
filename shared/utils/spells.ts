/**
 * Le catalogue des Sorts. Partagé parce que les deux côtés en ont besoin : le
 * schéma le grave dans ses contraintes, le serveur y tire ce qu'un coffre donne,
 * et l'écran s'y réfère pour nommer. Deux copies dériveraient.
 *
 * Les identifiants seuls : les libellés vivent dans `utils/spells.ts`, côté
 * écran, parce qu'eux sont provisoires et n'ont pas à traverser la frontière.
 * Voir specs/bonus.md#catalogue.
 */
import type { TargetKind } from './teams'

export const SPELL_IDS = ['VITALITY', 'RESPITE', 'CHRONOMANCY', 'INDULGENCE', 'PURGE'] as const

export type SpellId = typeof SPELL_IDS[number]

/**
 * Le premier sort de tout joueur : le coffre le donne sans tirage tant qu'aucun
 * sort n'est découvert, et la leçon du Grimoire apprend à le lancer sur soi.
 * Voir specs/bonus.md#coffre-et-mimic.
 */
export const FIRST_SPELL: SpellId = 'VITALITY'

/**
 * Les sorts dont l'effet existe, et qui se lancent donc pour de bon. Un coffre
 * peut déjà donner les autres — ils rejoignent la poche et attendent leur
 * ticket. Lancer un sort qui ne fait rien coûterait un exemplaire pour rien,
 * alors que « consommé qu'il produise un effet ou non » parle d'un sort dont
 * l'effet existe mais tombe à vide. Voir specs/bonus.md#livraison.
 */
export const CASTABLE_SPELL_IDS = ['VITALITY', 'RESPITE', 'CHRONOMANCY', 'INDULGENCE', 'PURGE'] as const

/**
 * Les sorts dont le déclencheur est l'attente elle-même, et non la tentative
 * suivante : leur effet trouve de quoi mordre tout de suite, et ils meurent avec
 * l'attente où ils sont partis — Répit en recalcule l'échéance, Indulgence
 * rallonge le rattrapage qu'elle ouvre, Purge vide une ligne du Pool Échecs à
 * l'instant même.
 *
 * Les autres attendent la prochaine tentative et s'ancrent dessus.
 * Voir specs/bonus.md#ancrage-et-durée-de-vie.
 */
const COOLDOWN_BOUND_SPELL_IDS = ['RESPITE', 'INDULGENCE', 'PURGE'] as const

export function isCooldownBound(spell: SpellId): boolean {
  return (COOLDOWN_BOUND_SPELL_IDS as readonly SpellId[]).includes(spell)
}

/**
 * Les deux faces d'un sort, et les deux seules : Soi et Allié reçoivent toujours
 * la magie blanche, Ennemi systématiquement le miroir noir. La face se grave sur
 * l'effet plutôt que d'être redéduite de la cible, qui aura changé d'équipe bien
 * avant que l'effet n'agisse. Voir specs/bonus.md#catégories-de-cible.
 */
export const SPELL_FACES = ['boon', 'curse'] as const

export type SpellFace = typeof SPELL_FACES[number]

/**
 * La face qu'une catégorie de cible applique : blanche sur soi et sur un allié,
 * noire sur un ennemi. Dite ici plutôt qu'au lancer, pour qu'un second appelant
 * ne réinvente pas la moitié de la règle.
 */
export function faceFor(kind: TargetKind): SpellFace {
  return kind === 'foe' ? 'curse' : 'boon'
}

/**
 * Le lancer vise une question (`aimedQuestion`) : la Purge sur soi, et elle
 * seule — le lanceur y voit son propre Pool Échecs. Sur un allié, il ne voit ni
 * qui ni quel pool. Dit ici pour que la route, le Grimoire et le résultat du
 * lancer ne se désaccordent pas. Voir docs/adr/0014-la-purge-blanche-se-vise.md.
 */
export function aimsQuestion(spell: SpellId, kind: TargetKind): boolean {
  return spell === 'PURGE' && kind === 'self'
}

/**
 * Un effet réduit à ce dont les règles ont besoin pour se moduler : quel sort,
 * quelle face. Ni qui l'a lancé, ni quand — un effet posé module de la même
 * façon, quelle qu'en soit l'histoire.
 */
export interface SpellEffect {
  spell: SpellId
  face: SpellFace
}

/**
 * Ce qu'un coffre devient, de sa pose à son ouverture : `closed` tant que le dé
 * n'est pas jeté, puis `mimic`, `key` (la clé du boss, voir specs/boss.md#obtention-de-la-clé)
 * ou le sort trouvé. Un seul champ pour tout le cycle — deux ne pourraient que
 * se contredire.
 */
export const CHEST_STATES = ['closed', 'mimic', 'key', 'quill', 'crystalBall', 'leechNet', ...SPELL_IDS] as const

export type ChestState = typeof CHEST_STATES[number]
