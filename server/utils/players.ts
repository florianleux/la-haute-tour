import { asc, count, eq, sql } from 'drizzle-orm'
import { useDatabase } from '../db/client'
import {
  achievements,
  gifts,
  activeEffects,
  attempts,
  bossDuels,
  bossKeys,
  deckFloors,
  disputes,
  items,
  pocketSpells,
  missedPool,
  recoveryQuestions,
  bossTrials,
  reservations,
  seenQuestions,
  users,
} from '../db/schema'
import { nextFloorTotal } from './deck'
import { FRESH_BOSS, phaseOf, startOfGame } from './mechanics'
import { numericRouteId } from './routes'
import type { H3Event } from 'h3'
import type { Database } from '../db/client'
import type { User } from '../db/schema'
import type { Phase } from './mechanics'
import type { ItemId } from '../../shared/utils/items'
import type { SpellId } from '../../shared/utils/spells'
import type { TeamId } from '../../shared/utils/teams'

/**
 * Les fiches joueurs de l'administration : où en est chacun, d'un seul coup
 * d'œil. Voir specs/admin.md#gestion-des-joueurs.
 *
 * Lecture pure, et c'est la raison d'être du fichier : `readGameState` écrit —
 * elle résout une réservation expirée et clôt une attente échue. L'appeler une
 * fois par joueur pour dresser une liste ferait avancer la partie de tout le
 * monde à chaque ouverture de l'onglet.
 */
export interface PlayerCard {
  userId: number
  username: string
  /** Montré à côté du pseudo Discord. Voir server/utils/names.ts. */
  adventurerName: string | null
  discordId: string
  /** Hash d'avatar Discord, null tant que le joueur ne s'est pas reconnecté. */
  avatar: string | null
  floor: number
  lives: number
  phase: Phase
  /** Questions vues à l'étage courant, sur ce que l'étage contient. */
  floorSeen: number
  floorTotal: number
  /** Fin de l'attente en ISO 8601, null hors attente. */
  cooldownUntil: string | null
  /** Son équipe, null tant que l'admin ne l'a pas placé. Voir specs/equipes.md. */
  team: TeamId | null
  /** Il a la clé du boss de son étage courant, posée ou non : « Donner une clé » est alors sans objet. */
  ownsKey: boolean
  /** Dernier jour du jeu où il a répondu (`YYYY-MM-DD`), null s'il n'a jamais répondu. */
  lastPlayedDay: string | null
  /** Les Objets du sac, dans l'ordre où il les a reçus. */
  items: ItemId[]
  /** Les sorts en poche, avec leur nombre d'exemplaires. */
  spells: { spell: SpellId, count: number }[]
  /** Questions loot passées, et coffres ouverts parmi elles, depuis la dernière remise à zéro. */
  chestsOffered: number
  chestsOpened: number
}

/**
 * Le joueur qu'un geste d'admin vise. Un identifiant qui ne désigne personne est
 * une erreur du client, pas un cas de jeu.
 */
export async function requirePlayer(db: Database, id: number): Promise<User> {
  const [player] = await db.select().from(users).where(eq(users.id, id)).limit(1)

  if (!player) {
    throw createError({ statusCode: 404, statusMessage: 'Joueur introuvable' })
  }

  return player
}

/**
 * Le joueur que la route désigne. La porte d'entrée de tout geste
 * d'administration qui vise un joueur — `testPlayerFromRoute()` y ajoute sa
 * garde. Écrit une fois : deux copies divergeaient déjà sur ce qu'est un
 * identifiant valide, et une troisième est arrivée avec les équipes.
 */
export async function playerFromRoute(event: H3Event): Promise<User> {
  return requirePlayer(useDatabase(), numericRouteId(event, 'Joueur inconnu'))
}

/**
 * Tous les joueurs, en une requête : les décomptes sont des sous-requêtes
 * corrélées, donc leur nombre ne suit pas celui des joueurs.
 * La phase se dérive ensuite par `phaseOf` — aucune règle n'est réécrite ici.
 */
export async function playerRoster(db: Database, now: Date): Promise<PlayerCard[]> {
  return roster(db, now, false)
}

/**
 * Les mêmes fiches, pour les joueurs test. Une seule requête pour les deux
 * mondes : ce qu'on lit d'un joueur ne change pas selon qu'il est réel ou non,
 * seul le filtre change. Voir specs/admin.md#joueurs-test.
 */
export async function testPlayerRoster(db: Database, now: Date): Promise<PlayerCard[]> {
  return roster(db, now, true)
}

async function roster(db: Database, now: Date, isTest: boolean): Promise<PlayerCard[]> {
  const rows = await db
    .select({
      user: users,
      // Le compte de l'étage se lit au deck, en une ligne jointe. Compté par
      // sous-requête, il coûtait tout l'étage **par joueur listé** : mille
      // lignes fois vingt fiches pour ouvrir l'onglet. Voir server/utils/deck.ts.
      floorTotal: deckFloors.total,
      nextFloorTotal,
      liveReservations: sql<number>`(select count(*) from ${reservations}
        where ${reservations.userId} = ${users.id}
          and ${reservations.resolvedAt} is null)`,
      verdicts: sql<number>`(select count(*) from ${reservations}
        where ${reservations.userId} = ${users.id}
          and ${reservations.resolvedAt} is not null)`,
      ownsKey: sql<number>`exists(select 1 from ${bossKeys}
        where ${bossKeys.userId} = ${users.id}
          and ${bossKeys.floor} = ${users.currentFloor})`,
    })
    .from(users)
    .leftJoin(deckFloors, eq(deckFloors.floor, users.currentFloor))
    // Les deux mondes ne se mélangent jamais : l'onglet Joueurs sert à arbitrer
    // de vraies parties, et y mêler des fantômes fausserait ce qu'on y lit.
    // Voir specs/admin.md#joueurs-test.
    .where(eq(users.isTest, isTest))
    .orderBy(asc(users.username))

  // Le sac et la poche de tous les joueurs listés, en deux requêtes, rangés
  // ensuite par joueur : une sous-requête par fiche coûterait une lecture de
  // plus à chaque joueur ajouté.
  const [bagRows, pocketRows] = await Promise.all([
    db
      .select({ userId: items.userId, item: items.item })
      .from(items)
      .innerJoin(users, eq(users.id, items.userId))
      .where(eq(users.isTest, isTest))
      .orderBy(asc(items.obtainedAt), asc(items.id)),
    db
      .select({ userId: pocketSpells.userId, spell: pocketSpells.spell, copies: count() })
      .from(pocketSpells)
      .innerJoin(users, eq(users.id, pocketSpells.userId))
      .where(eq(users.isTest, isTest))
      .groupBy(pocketSpells.userId, pocketSpells.spell)
      .orderBy(asc(pocketSpells.spell)),
  ])
  const bags = groupByUser(bagRows, row => row.item)
  const pockets = groupByUser(pocketRows, row => ({ spell: row.spell, count: row.copies }))

  return rows.map(row => ({
    userId: row.user.id,
    username: row.user.username,
    adventurerName: row.user.adventurerName,
    discordId: row.user.discordId,
    avatar: row.user.avatar,
    floor: row.user.currentFloor,
    lives: row.user.lives,
    phase: phaseOf({
      user: row.user,
      hasLiveReservation: row.liveReservations > 0,
      holdsVerdict: row.verdicts > 0,
      seen: row.user.floorSeen,
      floorTotal: row.floorTotal ?? 0,
      nextFloorTotal: row.nextFloorTotal,
    }, now),
    floorSeen: row.user.floorSeen,
    floorTotal: row.floorTotal ?? 0,
    cooldownUntil: row.user.cooldownUntil?.toISOString() ?? null,
    team: row.user.team,
    ownsKey: row.ownsKey === 1,
    lastPlayedDay: row.user.lastPlayedDay,
    items: bags.get(row.user.id) ?? [],
    spells: pockets.get(row.user.id) ?? [],
    chestsOffered: row.user.chestsOffered,
    chestsOpened: row.user.chestsOpened,
  }))
}

/** Des lignes rangées par joueur. Pas de Map.groupBy : le runtime des fonctions Netlify n'est pas épinglé. */
function groupByUser<Row extends { userId: number }, Value>(rows: Row[], pick: (row: Row) => Value): Map<number, Value[]> {
  const groups = new Map<number, Value[]>()
  for (const row of rows) {
    const group = groups.get(row.userId)
    if (group) {
      group.push(pick(row))
    } else {
      groups.set(row.userId, [pick(row)])
    }
  }
  return groups
}

/**
 * Effacer la partie d'un joueur et le rendre neuf : étage 1, vies pleines, plus
 * rien vu ni raté. D'abord écrit pour les joueurs test (`resetTestPlayer`, qui
 * s'appuie dessus), et ouvert depuis à un vrai joueur bloqué ou testé en
 * solo — la remise à zéro ne dépend de rien qui soit propre à l'un des deux
 * mondes. Voir specs/admin.md#gestion-des-joueurs.
 */
export async function resetPlayer(db: Database, player: User, now: Date): Promise<void> {
  // La partie, ses compteurs et son palmarès repartent de zéro, vrai joueur
  // comme joueur test. Voir specs/succes.md#remise-à-zéro.
  await db.batch([
    db.delete(seenQuestions).where(eq(seenQuestions.userId, player.id)),
    db.delete(missedPool).where(eq(missedPool.userId, player.id)),
    db.delete(pocketSpells).where(eq(pocketSpells.userId, player.id)),
    db.delete(items).where(eq(items.userId, player.id)),
    db.delete(bossKeys).where(eq(bossKeys.userId, player.id)),
    db.delete(activeEffects).where(eq(activeEffects.userId, player.id)),
    db.delete(activeEffects).where(eq(activeEffects.casterId, player.id)),
    db.delete(recoveryQuestions).where(eq(recoveryQuestions.userId, player.id)),
    db.delete(bossTrials).where(eq(bossTrials.userId, player.id)),
    db.delete(bossDuels).where(eq(bossDuels.userId, player.id)),
    db.delete(reservations).where(eq(reservations.userId, player.id)),
    db.delete(attempts).where(eq(attempts.userId, player.id)),
    // Tranchées comprises. Voir specs/admin.md#gestion-des-joueurs.
    db.delete(disputes).where(eq(disputes.userId, player.id)),
    db
      .update(users)
      .set({
        ...startOfGame(),
        cooldownUntil: null,
        cooldownStartedAt: null,
        cooldownBaseMs: null,
        floorCursor: 0,
        floorSeen: 0,
        ...FRESH_BOSS,
        attemptSeen: 0,
        attemptStartedAt: now,
        streak: 0,
        seenTotal: 0,
        lastPlayedDay: null,
        daysPlayed: 0,
        playStreak: 0,
        // Le premier coffre de la partie neuve est à nouveau à l'abri du Mimic.
        lastChest: null,
        chestsOffered: 0,
        chestsOpened: 0,
        // L'introduction se rejoue : elle redonne le Fromage et redemande le
        // nom et le genre. Voir specs/admin.md#gestion-des-joueurs.
        introDoneAt: null,
        adventurerName: null,
        gender: null,
        // Michel redonne ses leçons à la partie neuve.
        campLessonAt: null,
        fallLessonAt: null,
        recoveryLessonAt: null,
        spellbookLessonAt: null,
        quillLessonAt: null,
        crystalBallLessonAt: null,
        leechNetLessonAt: null,
        lootLessonAt: null,
        mushroomLessonAt: null,
        mushroomEatenLessonAt: null,
        // Le champignon repousse au premier camp, comme pour une partie neuve.
        mushroomEatenAt: null,
        intoxicated: false,
        // Le palmarès porté tombe avec les lignes qu'il double : le laisser
        // plein ferait croire au jeu que le joueur possède encore ce qu'on
        // vient d'effacer, et aucune « première fois » ne se réécrirait.
        // Voir server/db/schema.ts.
        achievementsHeld: [],
      })
      .where(eq(users.id, player.id)),
    // Dans le même lot que le palmarès qui les double, et non à part : une
    // interruption entre les deux laisserait un palmarès plein sur des lignes
    // disparues. Rien ne dépend de cette ligne avant les autres, donc un seul
    // aller-retour lui suffit autant qu'au reste de la remise à zéro.
    db.delete(achievements).where(eq(achievements.userId, player.id)),
    db.delete(gifts).where(eq(gifts.userId, player.id)),
  ])
}
