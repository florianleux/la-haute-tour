import { and, asc, count, desc, eq, exists, gte, inArray, isNotNull, isNull, notExists, or, sql } from 'drizzle-orm'
import type { BatchItem, BatchResponse } from 'drizzle-orm/batch'
import type { RunnableQuery } from 'drizzle-orm/runnable-query'
import type { SQL } from 'drizzle-orm'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'
import {
  bossFightState,
  canDrawRecovery,
  cooldownFields,
  mimicBite,
  FRESH_BOSS,
  isExpired,
  isLootQuestion,
  judgeAnswer,
  judgeRecovery,
  movePoolCounter,
  mushroomGrows,
  phaseOf,
  recoveryThreshold,
  keyDue,
  crystalBallDue,
  quillDue,
  rollChest,
  resumesRecovery,
  sealedRecovery,
} from './mechanics'
import {
  earnedByAnswer,
  earnedByCrossing,
  earnedByRecovery,
  earnedByFloorDone,
  earnedByResuming,
  unlock,
} from './achievements'
import { playedToday } from './playedDays'
import { FLOOR_COUNT } from '../../shared/utils/floors'
import { gameHour } from '../../shared/utils/time'
import { grantKey, KEYS_TO_UNLOCK, keyHoldersQuery, keyToPlace, placeKeyIfRoom } from './bossKeys'
import { bossView, duelQuery, enterBossFight, fightRules, resolveTrial, resolveTurn, servedTrial, serveNextTrial, serveRound, toHeldTrials, trialsQuery } from './boss'
import { floorSizeQuery, nextFloorTotal, nextQuestionQuery, sizeOf, upcomingQuestions } from './deck'
import { closeAttempt, openAttempt, soberUp } from './journey'
import { effectsQuery, toEffectViews } from './effects'
import { grantItemWhere, hasItem, notCarrying } from './items'
import { CHEST_ITEMS, namesChestItem } from '../../shared/utils/items'
import { FIRST_SPELL, isCooldownBound } from '../../shared/utils/spells'
import { lessonsDone } from './lessons'
import { rulesForFloor } from './rules'
import { rulesWithEffects, SPELLS } from './spellbook'
import {
  acceptedAnswers,
  activeEffects,
  bossDuels,
  bossKeys,
  bossTrials,
  categories,
  deckFloors,
  disputes,
  items,
  missedPool,
  questions,
  recoveryQuestions,
  focusLosses,
  pocketSpells,
  questionCategories,
  settings,
  reservations,
  seenQuestions,
  users,
} from '../db/schema'
import type { BossView, HeldTrial } from './boss'
import type { EffectStake, EffectView, PlacedEffect } from './effects'
import type { AchievementId } from '../../shared/utils/achievements'
import type { LessonId } from '../../shared/utils/lessons'
import type { AnswerSource, Phase } from './mechanics'
import type { FloorRules } from './rules'
import type { ChestItemId, ItemId } from '../../shared/utils/items'
import type { ChestState, SpellId } from '../../shared/utils/spells'
import type { Database } from '../db/client'
import type { BossDuel, MissedPoolEntry, Question, RecoveryQuestion, Reservation, User } from '../db/schema'

export interface ServedQuestion {
  id: string
  statement: string
  /** ISO 8601, fixed when the question was reserved. The countdown only renders it. */
  expiresAt: string
  /**
   * Combien de temps le joueur peut quitter la page sans que sa réponse parte.
   * Servi avec la question parce que c'est une règle du jeu, pas une constante
   * du client. Voir specs/anti-triche.md#perte-de-focus.
   */
  focusGraceMs: number
  /**
   * Ce passage-là vaut un coffre s'il est juste. Dérivé à la lecture du rang
   * qu'occupera la question dans les questions résolues de l'étage, jamais
   * stocké — comme la phase. Le statut est donc stable tant que l'étage l'est :
   * une question ajoutée ou retirée du deck par l'admin sous une réservation
   * vivante peut le faire basculer, au même titre qu'elle déplace le palier.
   * Voir specs/bonus.md#question-loot.
   */
  lootQuestion: boolean
  /**
   * Le chrono est retenu par la leçon de la question loot : le temps qu'il
   * donnera, et les chiffres de Michel. Null dès qu'il court. Tant qu'il est
   * retenu, `statement` est vide. Voir specs/anti-triche.md#timer.
   */
  lootLesson: { timerMs: number, questionsPerChest: number } | null
}

/** Ce qu'un écran de question montre de la question, qu'elle soit servie ou d'essai. */
export type ShownQuestion = Pick<ServedQuestion, 'id' | 'statement' | 'lootQuestion'>

export interface Verdict {
  /** La question jugée — c'est elle que le joueur conteste, s'il conteste. */
  questionId: string
  /** Rappelée sur l'écran de résultat : le joueur ne se souvient pas forcément
   *  de l'énoncé le temps de lire son verdict. */
  statement: string
  correct: boolean
  /** What the player is shown on failure; never used for matching. */
  answerLabel: string
  submittedAnswer: string
  lifeLost: boolean
  /**
   * La réponse est partie parce que le joueur a quitté la page : il doit le
   * lire, sinon il croit à un bug. Voir specs/anti-triche.md#perte-de-focus.
   */
  focusLoss: boolean
}

export interface ChestView {
  /** False tant que le joueur ne l'a pas ouvert : le dé n'est pas encore jeté. */
  opened: boolean
  /** Vrai quand le coffre ouvert était piégé. Dit une fois, plutôt que déduit
   * d'un sort absent à chaque endroit qui le lit. */
  mimic: boolean
  /** Le sort obtenu. Null sur un coffre fermé, un Mimic ou une clé. */
  spell: SpellId | null
  /** Vrai quand le coffre ouvert donnait la clé du boss. Voir specs/boss.md#obtention-de-la-clé. */
  key: boolean
  /** L'Objet que le coffre ouvert donnait : la Plume, la Boule ou le Filet. Voir specs/bonus.md#coffre-et-mimic. */
  item: ChestItemId | null
}

export interface RecoveryProgress {
  total: number
  played: number
  successes: number
  /** Whether the verdict is already locked in: quota reached (success) or
   *  mathematically impossible to reach it with the remaining questions (failure).
   *  The recovery stops right here — the remaining questions are not played.
   *  See specs/mecanique.md#déroulement-du-rattrapage. */
  sealed: boolean
  /** Whether finishing on this tally gives the lives back. */
  resumes: boolean
  /**
   * Les bonnes réponses que ce rattrapage exige, déjà bornées aux questions
   * tirées : le joueur lit ici ce qu'il lui faut, Indulgence noire comprise.
   */
  required: number
}

export interface GameState {
  phase: Phase
  floor: number
  lives: number
  /** Les vies pleines pour la tentative en cours, Vitalité comprise : ce que
   *  l'écran compare à `lives` pour montrer les vies déjà perdues. */
  maxLives: number
  /** Combien de cœurs au-delà des vies pleines sont dorés (Justice divine), perdus compris. */
  divineHearts: number
  question: ServedQuestion | null
  verdict: Verdict | null
  /** ISO 8601 end of the cooldown, null outside a cooldown. */
  cooldownUntil: string | null
  /** Tally of the recovery under way, null outside one. */
  recovery: RecoveryProgress | null
  /** Sans vie, hors du boss. Voir specs/spec.md#glossaire. */
  fallen: boolean
  /**
   * Le rattrapage qui attend le joueur sans vies, avant son tirage : combien de
   * questions il tirera et combien de bonnes réponses il exigera, lus dans les
   * règles jouées — une Indulgence posée s'y voit — et plafonnés au Pool Échecs.
   * Null dès le tirage posé, hors attente, et sous la taille minimale du pool.
   * Ce que Michel annonce à la leçon du rattrapage.
   * Voir specs/ecrans.md#leçons-de-michel.
   */
  nextRecovery: Pick<RecoveryProgress, 'total' | 'required'> | null
  /** Questions vues à l'étage courant. */
  floorSeen: number
  /** Questions que l'étage courant contient. */
  floorTotal: number
  /** Bonnes réponses d'affilée dans la tentative en cours : le ruban « Série ». */
  streak: number
  /**
   * Questions vues depuis la dernière remise à zéro : ce que relit l'onglet
   * Toutes du Volumen. À zéro, le camp ne montre pas son parchemin.
   */
  seenTotal: number
  /**
   * Le joueur a obtenu au moins un sort depuis sa dernière remise à zéro : il en
   * a un en poche ou en a déjà lancé un. Faux, le camp ne pose pas son grimoire.
   * La même définition que les sorts découverts du Grimoire, voir
   * server/utils/pocketSpells.ts.
   */
  spellDiscovered: boolean
  /**
   * Le premier sort attend d'être lancé : Vitalité en poche, et rien encore
   * lancé. La leçon du Grimoire le fait lancer sur soi ; faux, elle explique
   * sans faire lancer. Voir specs/ecrans.md#leçons-de-michel.
   */
  firstCastPending: boolean
  /**
   * Le joueur porte la Plume de copiste : le Volumen lui offre sa recherche et
   * la copie de ses lignes. Voir specs/ecrans.md#volumen.
   */
  hasQuill: boolean
  /**
   * Le joueur porte la Boule de cristal : la fiche du Volumen lui offre le lien
   * vers Wikipédia. Voir specs/ecrans.md#volumen.
   */
  hasCrystalBall: boolean
  /**
   * Le joueur porte le Filet à sangsues : le Volumen lui offre l'onglet Sangsues
   * et les échecs de rattrapage sur la fiche. Voir specs/ecrans.md#volumen.
   */
  hasLeechNet: boolean
  /** Un Champignon appétissant pousse au camp : un triple clic le cueille. Voir specs/champignon.md. */
  mushroomGrown: boolean
  /** Le joueur est intoxiqué : couleurs et vagues à l'écran, clavier décalé. Voir specs/champignon.md. */
  intoxicated: boolean
  /**
   * Les leçons de Michel que le joueur a déjà vues : une leçon absente se joue
   * à son moment. Voir specs/ecrans.md#leçons-de-michel.
   */
  lessonsDone: LessonId[]
  /**
   * Le coffre de la question loot qui vient d'être réussie, null partout
   * ailleurs. Tant qu'il est fermé, rien ne sert la question suivante.
   */
  chest: ChestView | null
  /**
   * Le jeu est fermé **pour ce joueur-là** : l'administration a coupé et il n'est
   * pas admin. Une question déjà servie et son verdict restent lisibles ; c'est le
   * passage à la suite qui n'existe plus. Voir specs/admin.md#maintenance.
   */
  maintenance: boolean
  /**
   * Les Sorts posés sur le joueur : ceux qui attendent sa prochaine tentative,
   * que l'écran d'attente récapitule, et ceux ancrés sur celle qu'il joue, dont
   * l'ascension affiche une icône. Voir specs/bonus.md#écrans.
   */
  effects: EffectView[]
  /**
   * Les succès que **cette requête** vient d'écrire, et rien d'autre : partout
   * ailleurs le tableau est vide. C'est ce qui empêche l'annonce de se rejouer —
   * un rechargement ou une relecture n'écrit rien, donc n'annonce rien, sans
   * qu'aucune garde n'ait à s'en souvenir. Voir specs/succes.md#affichage.
   */
  unlocked: AchievementId[]
  /**
   * Le combat de boss : PV, épreuve servie (sans ce qui la valide), dernier
   * verdict et terme. Null hors combat. Voir specs/boss.md.
   */
  boss: BossView | null
  /**
   * La porte du boss, null ailleurs que devant elle. Voir
   * specs/boss.md#arriver-devant-la-porte.
   */
  door: DoorView | null
}

/** La porte du boss telle que le joueur la trouve. */
export interface DoorView {
  /** La tour s'arrête ici pour l'instant : ni clé à poser, ni combat. Voir specs/boss.md#porte-scellée. */
  sealed: boolean
  /** Une clé posée par l'équipe ; toujours vrai pour un joueur sans équipe. */
  unlocked: boolean
  /** Ouverte par ce joueur-là (`openDoor`). */
  opened: boolean
  /** Le joueur a la clé de cet étage, pas encore posée : il peut la poser (`placeKey`). */
  hasKey: boolean
  /** Le nom de qui a posé sa clé, dans l'ordre de pose (ADR 0008). Vide sans équipe. */
  keyHolders: string[]
  /** Où se tient le joueur (`doorSpot`) : devant la porte, ou au camp après « Redescendre ». */
  spot: User['doorSpot']
  /**
   * Les combats déjà ouverts contre ce boss : zéro, « Entrer » joue
   * l'introduction entière ; ensuite, la seule réplique de relance de ce combat.
   * Voir specs/boss.md#introduction-et-animations.
   */
  bossAttemptNumber: number
}

/**
 * Everything the phase is derived from, in as few round trips as possible.
 *
 * The database is remote and every query is a network hop, so this is deliberately
 * one of them rather than one per fact: every read keys on the player's id, so they
 * all travel in a single batch, and the reservation brings its question along.
 */
export interface PlayerSnapshot {
  user: User
  /** Le jeu est fermé par l'administration. Vrai pour tout le monde, admins compris. */
  gameClosed: boolean
  /** Questions the current floor holds. */
  floorTotal: number
  /** Questions que l'étage d'au-dessus contient : zéro, c'est la fin du deck. */
  nextFloorTotal: number
  /** Questions au Pool Échecs du joueur, sans vies. Zéro sinon : rien ne le lit. */
  poolSize: number
  /** Au moins un sort en poche ou déjà lancé. Lu avec le joueur. */
  spellDiscovered: boolean
  /** Le premier sort en poche, et rien encore lancé. Lu avec le joueur. */
  firstCastPending: boolean
  /** La Plume de copiste dans le sac. Lue avec le joueur. */
  hasQuill: boolean
  /** La Boule de cristal dans le sac. Lue avec le joueur. */
  hasCrystalBall: boolean
  /** Le Filet à sangsues dans le sac. Lu avec le joueur. */
  hasLeechNet: boolean
  /** Le Champignon appétissant dans le sac. Lu avec le joueur. */
  hasMushroom: boolean
  /** La clé du boss de l'étage courant, pas encore posée. Lue avec le joueur. */
  hasKey: boolean
  /** Qui a posé sa clé sur la porte de son équipe, à son étage. Lus dans le même lot. */
  keyHolders: string[]
  /** Les Sorts posés sur le joueur, morts exclus. Lus avec la réservation. */
  effects: PlacedEffect[]
  reservation?: Reservation
  /** The reserved question, loaded with the reservation. */
  question?: Question
  /** La réservation a été résolue par une perte de focus. Lue avec elle. */
  focusLoss: boolean
  /** Le tirage du rattrapage en cours, vide hors rattrapage. Lu dans le même lot. */
  recoveryRun: RecoveryQuestion[]
  /** Les épreuves du combat de boss, vides hors combat. Lues dans le même lot. */
  trials: HeldTrial[]
  /** Le duel contre le boss de l'étage 2, absent hors combat. Lu dans le même lot. */
  duel?: BossDuel
}

/**
 * La phase d'un instantané. `hasLiveReservation` reste un argument : après un
 * clic, la question que le joueur tenait n'est plus en jeu alors qu'elle est
 * encore dans l'instantané, avec son verdict.
 */
function phaseOfSnapshot(snapshot: PlayerSnapshot, hasLiveReservation: boolean, now: Date): Phase {
  return phaseOf({
    user: snapshot.user,
    hasLiveReservation,
    holdsVerdict: snapshot.reservation !== undefined && !hasLiveReservation,
    seen: snapshot.user.floorSeen,
    floorTotal: snapshot.floorTotal,
    nextFloorTotal: snapshot.nextFloorTotal,
  }, now)
}

/**
 * Les règles telles que ce joueur les joue : celles de son étage, modulées par
 * les effets ancrés sur la tentative qu'il est en train de jouer.
 *
 * Les effets viennent de l'instantané, chargés dans le même lot que sa
 * réservation : une règle modulée ne coûte donc aucune lecture de plus.
 *
 * Deux familles comptent, et deux seulement : ce qui est ancré sur la tentative
 * en cours — Chronomancie, sur chaque question — et ce qui est lié à l'attente
 * où le joueur se tient, qui trouve son déclencheur maintenant. Ce qui attend la
 * prochaine tentative ne module pas celle-ci.
 * Voir specs/bonus.md#ancrage-et-durée-de-vie.
 */
function playedRules(snapshot: PlayerSnapshot, floor = snapshot.user.currentFloor): FloorRules {
  return rulesWithEffects(
    rulesForFloor(floor),
    // Les sorts liés à l'attente sont déjà bornés à celle du joueur : ce module
    // ne sert que ceux-là. Voir server/utils/mechanics.ts#isBorneBy.
    snapshot.effects.filter(effect => effect.state === 'active' || isCooldownBound(effect.spell)),
  )
}

/**
 * L'étage est vu en entier : la tentative qui s'ouvre au bout d'une attente est
 * un combat de boss, où les Sorts n'agissent pas. Voir specs/boss.md.
 */
function atBoss(snapshot: PlayerSnapshot): boolean {
  return snapshot.user.floorSeen >= snapshot.floorTotal
}

/** Une question encore en jeu, c'est-à-dire réservée et non résolue. */
function holdsQuestion(snapshot: PlayerSnapshot): boolean {
  return snapshot.reservation !== undefined && snapshot.reservation.resolvedAt === null
}

/**
 * Les lectures d'un instantané, rendues plutôt qu'exécutées : toutes partent du
 * seul identifiant du joueur, donc elles voyagent dans un seul lot — un
 * aller-retour réseau — et chaque action y ajoute ce qu'elle seule lira.
 * Voir tests/server/query-budget.test.ts.
 */
function snapshotQueries(db: Database, userId: number) {
  // Le joueur a déjà lancé un sort : lu deux fois, par le sort découvert et le
  // premier lancer.
  const hasCast = exists(db.select({ one: sql`1` }).from(activeEffects).where(eq(activeEffects.casterId, users.id)))
  const carries = (item: ItemId): SQL<number> => sql<number>`${exists(db.select({ one: sql`1` }).from(items).where(and(eq(items.userId, users.id), eq(items.item, item))))}`

  return [
    db
      .select({
        user: users,
        // Lu avec le joueur plutôt qu'à part : la maintenance se consulte à chaque
        // lecture d'état, et un aller-retour de plus par question se paierait cher.
        gameClosed: sql<number>`coalesce((select ${settings.maintenanceSince} is not null
          from ${settings} where ${settings.id} = 1), 0)`,
        // Lue au deck plutôt que comptée : une ligne, quel que soit l'étage. Et
        // lue à l'étage que porte la ligne du joueur, sans attendre de l'avoir
        // lue. Voir server/utils/deck.ts.
        floorTotal: sql<number>`coalesce((select ${deckFloors.total} from ${deckFloors}
          where ${deckFloors.floor} = ${users.currentFloor}), 0)`,
        nextFloorTotal,
        // Sans vies seulement : c'est là qu'il sert, et il grossit tout au long de la tour.
        poolSize: sql<number>`case when ${users.lives} <= 0
          then (select count(*) from ${missedPool} where ${missedPool.userId} = ${users.id})
          else 0 end`,
        // Lu avec le joueur, pour la même raison : le camp pose son grimoire
        // dessus, à chaque lecture d'état.
        spellDiscovered: sql<number>`(${exists(db.select({ one: sql`1` }).from(pocketSpells).where(eq(pocketSpells.userId, users.id)))}
          or ${hasCast})`,
        firstCastPending: sql<number>`(${exists(db.select({ one: sql`1` }).from(pocketSpells).where(and(eq(pocketSpells.userId, users.id), eq(pocketSpells.spell, FIRST_SPELL))))}
          and not ${hasCast})`,
        // Lue avec le joueur, pour la même raison : le Volumen en dépend.
        hasQuill: carries('SCRIBE_QUILL'),
        hasCrystalBall: carries('CRYSTAL_BALL'),
        hasLeechNet: carries('LEECH_NET'),
        hasMushroom: carries('MUSHROOM'),
        // Lue avec le joueur, pour la même raison : la porte la demande à chaque lecture.
        hasKey: sql<number>`${exists(db.select({ one: sql`1` }).from(bossKeys).where(keyToPlace(users.id, users.currentFloor)))}`,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db
      .select({
        reservation: reservations,
        question: questions,
        // La réponse est partie avec la page : la perte de focus s'écrit au même
        // instant que la résolution. Lue ici, le message tient au rechargement.
        focusLoss: sql<number>`${exists(db.select({ one: sql`1` }).from(focusLosses).where(and(
          eq(focusLosses.userId, reservations.userId),
          eq(focusLosses.questionId, reservations.questionId),
          eq(focusLosses.lostAt, reservations.resolvedAt),
        )))}`,
      })
      .from(reservations)
      .innerJoin(questions, eq(questions.id, reservations.questionId))
      .where(eq(reservations.userId, userId))
      .limit(1),
    effectsQuery(db, userId),
    // Vide hors rattrapage, et c'est le cas presque toujours : une ligne d'index
    // regardée pour rien, contre un aller-retour à chaque question sans vie.
    db
      .select()
      .from(recoveryQuestions)
      .where(eq(recoveryQuestions.userId, userId))
      .orderBy(recoveryQuestions.position),
    // Vide hors combat de boss, pour la même raison.
    trialsQuery(db, userId),
    duelQuery(db, userId),
    // Vide hors équipe ; ailleurs, deux lignes au plus.
    keyHoldersQuery(db, userId),
  ] as const
}

type SnapshotQueries = ReturnType<typeof snapshotQueries>

function toSnapshot([[row], [held], effects, recoveryRun, trials, [duel], keyHolders]: BatchResponse<SnapshotQueries>): PlayerSnapshot {
  return {
    // Le joueur porte ses deux décomptes de questions vues, il ne les compte
    // plus : les compter coûtait une ligne par question déjà vue, à chaque
    // lecture d'état. Voir server/db/schema.ts.
    user: row.user,
    effects: toEffectViews(effects, row.user),
    floorTotal: row.floorTotal,
    nextFloorTotal: row.nextFloorTotal,
    poolSize: row.poolSize,
    spellDiscovered: row.spellDiscovered === 1,
    firstCastPending: row.firstCastPending === 1,
    hasQuill: row.hasQuill === 1,
    hasCrystalBall: row.hasCrystalBall === 1,
    hasLeechNet: row.hasLeechNet === 1,
    hasMushroom: row.hasMushroom === 1,
    hasKey: row.hasKey === 1,
    keyHolders: keyHolders.map(holder => holder.username),
    gameClosed: row.gameClosed === 1,
    reservation: held?.reservation,
    question: held?.question,
    focusLoss: held?.focusLoss === 1,
    recoveryRun,
    trials: toHeldTrials(trials),
    duel,
  }
}

async function loadSnapshot(db: Database, userId: number): Promise<PlayerSnapshot> {
  return toSnapshot(await db.batch(snapshotQueries(db, userId)))
}

/**
 * Les libellés acceptés de la question tenue, désignée par la réservation
 * elle-même : la lecture part dans le lot de l'instantané, et juger la réponse
 * ne coûte plus d'aller-retour à part.
 */
function acceptedQuery(db: Database, userId: number) {
  return db
    .select({ text: acceptedAnswers.text })
    .from(acceptedAnswers)
    .where(inArray(
      acceptedAnswers.questionId,
      db.select({ questionId: reservations.questionId }).from(reservations).where(eq(reservations.userId, userId)),
    ))
}

/** Recolle à un état ce que la requête vient de débloquer, sans toucher au reste. */
function withUnlocked(state: GameState, unlocked: AchievementId[]): GameState {
  return unlocked.length ? { ...state, unlocked: [...state.unlocked, ...unlocked] } : state
}

/** Ce que earnedByAnswer réclame, prélevé sur l'instantané du joueur qui vient de répondre. */
function answeredAchievements(
  user: Pick<User, 'streak' | 'seenTotal' | 'playStreak' | 'intoxicated'>,
  reservation: Pick<Reservation, 'createdAt' | 'expiresAt'>,
  answer: { correct: boolean, empty: boolean, died: boolean, source: AnswerSource },
  now: Date,
): AchievementId[] {
  return earnedByAnswer({
    correct: answer.correct,
    empty: answer.empty,
    died: answer.died,
    streak: user.streak,
    seenTotal: user.seenTotal,
    playStreak: user.playStreak,
    intoxicated: user.intoxicated,
    focusLoss: answer.source === 'focusLoss',
    answeredInMs: now.getTime() - reservation.createdAt.getTime(),
    remainingMs: reservation.expiresAt.getTime() - now.getTime(),
    hour: gameHour(now),
  })
}

/** Une bonne réponse dans la tentative en cours. Une seule ligne, ce qui borne la lecture. */
async function hasCorrectInAttempt(db: Database, user: Pick<User, 'id' | 'attemptStartedAt'>): Promise<boolean> {
  const [row] = await db
    .select({ one: sql`1` })
    .from(seenQuestions)
    .where(and(
      eq(seenQuestions.userId, user.id),
      eq(seenQuestions.correct, true),
      gte(seenQuestions.seenAt, user.attemptStartedAt),
    ))
    .limit(1)

  return row !== undefined
}

/** Ce que le prochain rattrapage tirera : le tirage réel s'arrête à ce que le pool contient. */
function nextRecovery(size: number, rules: FloorRules): GameState['nextRecovery'] {
  if (!canDrawRecovery(size, rules)) {
    return null
  }

  const total = Math.min(rules.recoveryQuestions, size)
  return { total, required: recoveryThreshold(total, rules) }
}

/** Un rattrapage est tiré : ses questions n'existent que tant qu'il est en cours. */
export async function hasRecoveryRun(db: Database, userId: number): Promise<boolean> {
  const [row] = await db
    .select({ value: count() })
    .from(recoveryQuestions)
    .where(eq(recoveryQuestions.userId, userId))

  return row.value > 0
}

/**
 * The tally of the recovery under way, or null when none is.
 *
 * Les règles viennent de l'appelant, et ce sont celles que le joueur **joue** :
 * le seuil de reprise n'est pas celui de l'étage dès qu'une Indulgence noire est
 * posée. Voir specs/bonus.md#catalogue.
 */
function recoveryProgress(drawn: RecoveryQuestion[], rules: FloorRules): RecoveryProgress | null {
  if (!drawn.length) {
    return null
  }

  const played = drawn.filter(row => row.correct !== null)
  const successes = played.filter(row => row.correct).length

  return {
    total: drawn.length,
    played: played.length,
    successes,
    // Le seuil se lit dans les règles **jouées** : une Indulgence noire exige un
    // perfect, et c'est ici que le joueur le lit avant de finir.
    // Voir specs/bonus.md#catalogue.
    resumes: resumesRecovery(successes, drawn.length, rules),
    sealed: sealedRecovery(successes, played.length, drawn.length, rules),
    required: recoveryThreshold(drawn.length, rules),
  }
}

/**
 * A recovery answer costs no life and moves no progress: the question was already
 * seen. What it moves is the question's own counter — up on a right answer, back to
 * zero on a wrong one, out of the pool once the threshold is reached.
 * See specs/mecanique.md#pool-échecs.
 *
 * Rend les écritures plutôt que de les jouer : elles partent dans le lot de la
 * résolution, et un rattrapage interrompu ne laisse pas une question jouée dont
 * le compteur n'a pas bougé. Chacune se garde sur `whileOpen`, comme tout ce
 * lot : voir `resolve`.
 */
function recoveryWrites(
  db: Database,
  user: User,
  questionId: string,
  correct: boolean,
  poolEntry: MissedPoolEntry | undefined,
  whileOpen: SQL,
  now: Date,
): { writes: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]], leavesPool: boolean } {
  const writes: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
    db
      .update(recoveryQuestions)
      .set({ correct })
      .where(and(
        eq(recoveryQuestions.userId, user.id),
        eq(recoveryQuestions.questionId, questionId),
        whileOpen,
      )),
  ]

  if (!poolEntry) {
    return { writes, leavesPool: false }
  }

  const membership = and(
    eq(missedPool.userId, user.id),
    eq(missedPool.questionId, questionId),
    whileOpen,
  )
  // Après le garde : une question sortie par contestation pendant le rattrapage
  // vient d'être déclarée juste, elle ne compte plus comme un échec.
  // ponytail: une question sortie par un Purge n'est pas comptée non plus, ni un
  // rattrapage annulé par une vie rendue. Un échec de moins, sans effet sur le jeu.
  if (!correct) {
    writes.push(db
      .update(seenQuestions)
      .set({ recoveryFailures: sql`${seenQuestions.recoveryFailures} + 1` })
      .where(and(eq(seenQuestions.userId, user.id), eq(seenQuestions.questionId, questionId), whileOpen)))
  }

  const move = movePoolCounter(poolEntry, correct, rulesForFloor(user.currentFloor), now)

  if (move.leaves) {
    writes.push(db.delete(missedPool).where(membership))
    return { writes, leavesPool: true }
  }

  writes.push(db
    .update(missedPool)
    .set({ poolSuccesses: move.poolSuccesses, lastFailedAt: move.lastFailedAt, lastPlayedAt: now })
    .where(membership))

  return { writes, leavesPool: false }
}

/**
 * Ce qu'une réservation expirée accepte : rien. Le chrono tombé la juge fausse
 * quoi qu'on y lise (voir judgeAnswer), donc ses libellés ne valent pas un
 * aller-retour.
 */
const NOTHING_ACCEPTED: string[] = []

/** La même question, lue à travers les règles de l'étage où se tient le joueur. */
function isExpiredForUser(reservation: Reservation, user: User, now: Date): boolean {
  return isExpired(reservation.expiresAt, rulesForFloor(user.currentFloor), now)
}

/** Ce que la résolution vient d'écrire, pour éviter d'aller le relire. */
interface Resolution {
  /** L'instantané tel que la résolution l'a laissé : joueur, réservation, tirage. */
  snapshot: PlayerSnapshot
  /** Les succès que cette résolution a réellement gravés. Voir specs/succes.md. */
  unlocked: AchievementId[]
}

/**
 * Records the outcome of a reservation: the question becomes seen, a failure costs
 * a life and joins the missed pool, and losing the last life starts the cooldown.
 *
 * Returns the rows as it left them: the caller rebuilds the state from those rather
 * than paying a round trip to read back what it just wrote.
 *
 * Toutes les écritures partent dans un seul lot : un aller-retour, et une
 * interruption au milieu ne laisse pas une réservation résolue sans sa question
 * vue. Les libellés acceptés viennent de l'appelant, lus avec son instantané.
 */
async function resolve(
  db: Database,
  snapshot: PlayerSnapshot,
  reservation: Reservation,
  answer: string,
  now: Date,
  source: AnswerSource,
  accepted: string[],
): Promise<Resolution> {
  // Le joueur vient du snapshot de l'appelant, chargé dans le même aller-retour
  // que la réservation : le relire ici coûterait un hop pour la même ligne.
  const { user } = snapshot
  const rules = rulesForFloor(user.currentFloor)
  const judgement = judgeAnswer({
    user,
    reservation,
    acceptedAnswers: accepted,
    answer,
    source,
    lastOfFloor: user.floorSeen + 1 >= snapshot.floorTotal,
    rules,
  }, now)
  const { correct } = judgement

  // Le coffre se grave ici, une fois pour toutes : une contestation acceptée
  // rendra peut-être la question juste plus tard, sans faire naître de coffre.
  // Voir specs/bonus.md#contestation.
  const loot = servesLoot(snapshot, reservation, rules)
  const chest: ChestState | null = correct && loot ? 'closed' : null

  // Une question ne se résout qu'une fois. Deux réponses parties ensemble — un
  // double clic, deux onglets — lisent toutes deux la réservation encore
  // ouverte : sans garde, la seconde compterait la question vue une fois de plus
  // et réécrirait le verdict par-dessus le premier. Le lot est une transaction ;
  // chaque écriture s'y garde sur la réservation encore ouverte, et celle qui la
  // ferme part en dernier. La seconde ne trouve plus rien d'ouvert et n'écrit
  // rien — la question vue s'en dispense, sa clé refuse déjà le doublon.
  // La garde vise la réservation lue, pas n'importe laquelle : une réponse en
  // retard sur une question déjà close et remplacée ne doit pas fermer la suivante.
  const stillOpen = and(
    eq(reservations.userId, user.id),
    eq(reservations.questionId, reservation.questionId),
    eq(reservations.createdAt, reservation.createdAt),
    isNull(reservations.resolvedAt),
  )
  const whileOpen = exists(db.select({ one: sql`1` }).from(reservations).where(stillOpen))

  const resolveReservation = db
    .update(reservations)
    .set({ resolvedAt: now, correct, submittedAnswer: answer, chest })
    .where(stillOpen)

  const resolved: Reservation = {
    ...reservation,
    resolvedAt: now,
    correct,
    submittedAnswer: answer,
    chest,
  }

  // Le jour joué s'estampille pour toute question résolue, rattrapage compris :
  // une journée passée entièrement à rattraper est une journée jouée. Rend null
  // quand le joueur a déjà joué aujourd'hui, et il n'y a alors rien à écrire.
  // Voir specs/succes.md#assiduité.
  const played = playedToday(user, now)

  if (reservation.mode === 'recovery') {
    // Aucune vie perdue, aucune progression : le rattrapage ne joue que sur les
    // compteurs du Pool Échecs. Les compteurs de progression passent donc
    // inchangés — ce qu'ils portaient déjà est de toute façon déjà acquis.
    // Lue ici et pas avec l'instantané : seul un rattrapage s'en sert, et le
    // lot de chaque réponse d'ascension la paierait pour rien.
    const [poolEntry] = await db
      .select()
      .from(missedPool)
      .where(and(eq(missedPool.userId, user.id), eq(missedPool.questionId, reservation.questionId)))
      .limit(1)
    const { writes, leavesPool } = recoveryWrites(db, user, reservation.questionId, correct, poolEntry, whileOpen, now)
    const recovering: User = { ...user, ...played }

    const outcome = await db.batch([
      ...writes,
      ...played ? [db.update(users).set(played).where(and(eq(users.id, user.id), whileOpen))] : [],
      resolveReservation,
    ])

    if (!closedByBatch(outcome)) {
      return { snapshot: await loadSnapshot(db, user.id), unlocked: [] }
    }

    const earned = [
      ...answeredAchievements(recovering, reservation, { correct, empty: answer === '', died: false, source }, now),
      ...leavesPool ? ['POOL_CLEARED' as const] : [],
    ]

    return {
      snapshot: {
        ...snapshot,
        user: recovering,
        reservation: resolved,
        // Le tirage tel que l'écriture ci-dessus l'a laissé, sans aller le relire.
        recoveryRun: snapshot.recoveryRun.map(entry =>
          entry.questionId === reservation.questionId ? { ...entry, correct } : entry),
      },
      unlocked: await unlock(db, snapshot.user, earned, now),
    }
  }

  const { seenDelta, entersPool, livesAfter: lives, cooldownUntil } = judgement

  const markSeen = db
    .insert(seenQuestions)
    .values({
      userId: user.id,
      questionId: reservation.questionId,
      floor: user.currentFloor,
      correct,
      // L'heure du jeu, pas celle de la base : c'est elle qui dit si l'erreur
      // appartient à la tentative en cours.
      seenAt: now,
      // Gardé au-delà de la réservation : c'est la pièce qu'une contestation
      // soumet à l'admin. Voir specs/validation.md#contestation.
      submittedAnswer: answer,
    })
    .onConflictDoNothing()

  // Les compteurs de questions vues bougent dans le même lot que la question
  // vue elle-même, et la vie perdue avec eux : écrits à part, une interruption
  // au milieu laisserait le joueur avec un décompte qui ne décrit plus sa
  // partie. Voir server/db/schema.ts.
  const moved: Partial<User> = entersPool ? { lives, ...cooldownFields(cooldownUntil, now) } : {}

  // La série se casse sur l'erreur et repart de la bonne réponse. C'est elle qui
  // portera le sans-faute de l'étage, d'où sa place dans le même lot que la
  // question vue : les deux ne peuvent pas se désaccorder.
  const counted = {
    seenTotal: user.seenTotal + seenDelta,
    streak: correct ? user.streak + 1 : 0,
    chestsOffered: user.chestsOffered + (loot ? 1 : 0),
    chestsOpened: user.chestsOpened + (chest ? 1 : 0),
  }

  const patch = { ...moved, ...played, ...counted }

  const advance = db
    .update(users)
    .set({
      ...patch,
      floorSeen: sql`${users.floorSeen} + ${seenDelta}`,
      attemptSeen: sql`${users.attemptSeen} + ${seenDelta}`,
    })
    .where(and(eq(users.id, user.id), whileOpen))

  const fresh: User = {
    ...user,
    ...patch,
    floorSeen: user.floorSeen + seenDelta,
    attemptSeen: user.attemptSeen + seenDelta,
  }

  // L'étage s'achève sur la question qui le complète, et c'est là que son
  // sans-faute et la fin de la tour se gagnent — pas au clic qui franchit le
  // palier. Au dernier étage il n'y a plus de clic : `gameOver` ne porte aucune
  // action, personne ne repasse. Voir utils/phase.ts.
  const floorDone = fresh.floorSeen >= snapshot.floorTotal
  // Le palier vers un étage qui existe : le joueur arrive devant la porte du
  // boss. Voir ADR 0007 et ADR 0013.
  const crossing = floorDone && snapshot.nextFloorTotal > 0

  const earned = [
    ...answeredAchievements(fresh, reservation, { correct, empty: answer === '', died: cooldownUntil !== null, source }, now),
    ...floorDone
      ? earnedByFloorDone({
          floor: user.currentFloor,
          floorTotal: snapshot.floorTotal,
          streak: fresh.streak,
        })
      : [],
    // Le palier mène devant la porte du boss : celle de l'étage 1 est la Porte
    // de la Lune. L'étage d'au-dessus, lui, s'atteint au franchissement, voir
    // `crossFloor` et ADR 0013.
    ...crossing && user.currentFloor === 1 ? ['MOON_DOOR' as const] : [],
    // Lu à la mort seulement : la dernière vie tombe rarement, la réponse souvent.
    ...cooldownUntil !== null && !await hasCorrectInAttempt(db, user) ? ['ATTEMPT_SHUTOUT' as const] : [],
  ]

  const outcome = await db.batch([
    markSeen,
    ...entersPool
      ? [db
          .insert(missedPool)
          // Un INSERT … SELECT plutôt qu'un INSERT … VALUES : c'est lui qui porte
          // la garde. Drizzle veut toutes les colonnes, dans l'ordre du schéma,
          // et la date en secondes, comme `mode: 'timestamp'`. Voir
          // server/api/profile/intro.post.ts.
          .select(db
            .select({
              userId: reservations.userId,
              questionId: reservations.questionId,
              floor: sql<number>`${user.currentFloor}`.as('floor'),
              poolSuccesses: sql<number>`0`.as('pool_successes'),
              lastFailedAt: sql<Date>`${Math.floor(now.getTime() / 1000)}`.as('last_failed_at'),
              lastPlayedAt: sql<Date | null>`null`.as('last_played_at'),
            })
            .from(reservations)
            .where(stillOpen))
          // Already in the pool: the counter goes back to zero and the date moves up.
          .onConflictDoUpdate({
            target: [missedPool.userId, missedPool.questionId],
            set: { poolSuccesses: 0, lastFailedAt: now },
          })]
      : [],
    advance,
    resolveReservation,
  ])

  if (!closedByBatch(outcome)) {
    return { snapshot: await loadSnapshot(db, user.id), unlocked: [] }
  }

  // La chute ramène au camp : l'intoxication s'y arrête. La fin du deck n'y ramène
  // plus : elle s'arrête là.
  const deckDone = floorDone && snapshot.nextFloorTotal === 0 && user.currentFloor < FLOOR_COUNT
  const sobered = cooldownUntil || deckDone ? await soberUp(db, snapshot.user, now, { announced: deckDone }) : []

  return {
    // Une chute relit tout : le pool ne se comptait pas tant qu'il restait des vies.
    snapshot: cooldownUntil || (deckDone && user.intoxicated) ? await loadSnapshot(db, user.id) : { ...snapshot, user: fresh, reservation: resolved },
    unlocked: [...sobered, ...await unlock(db, snapshot.user, earned, now)],
  }
}

/**
 * Le lot d'une résolution a-t-il fermé la réservation ? Sa dernière écriture est
 * celle qui la ferme, gardée sur la réservation encore ouverte : n'avoir rien
 * fermé, c'est être arrivé second. Voir `resolve`.
 */
function closedByBatch(outcome: readonly { rowsAffected: number }[]): boolean {
  return (outcome.at(-1)?.rowsAffected ?? 0) > 0
}

function servedQuestion(
  reservation: Reservation,
  statement: string,
  rules: FloorRules,
  lootQuestion: boolean,
  lootLesson: ServedQuestion['lootLesson'],
): ServedQuestion {
  return {
    id: reservation.questionId,
    statement,
    expiresAt: reservation.expiresAt.toISOString(),
    focusGraceMs: rules.focusGraceMs,
    lootQuestion,
    lootLesson,
  }
}

/** Le coffre d'une réservation, tel que l'écran le lit. Null quand il n'y en a pas. */
function chestOf(reservation: Reservation): ChestView | null {
  const { chest } = reservation

  if (chest === null) {
    return null
  }

  if (chest === 'closed') {
    return { opened: false, mimic: false, spell: null, key: false, item: null }
  }

  if (namesChestItem(chest)) {
    return { opened: true, mimic: false, spell: null, key: false, item: CHEST_ITEMS[chest] }
  }

  if (chest === 'mimic' || chest === 'key') {
    return { opened: true, mimic: chest === 'mimic', spell: null, key: chest === 'key', item: null }
  }

  return { opened: true, mimic: false, spell: chest, key: false, item: null }
}

/**
 * Le statut loot de la question réservée : elle occupera le rang suivant dans les
 * questions vues de l'étage. La même formule sert à l'annoncer au joueur et à
 * graver son coffre — un seul endroit décide.
 */
function servesLoot(snapshot: PlayerSnapshot, reservation: Reservation, rules: FloorRules): boolean {
  return isLootQuestion({
    position: snapshot.user.floorSeen + 1,
    floorTotal: snapshot.floorTotal,
    mode: reservation.mode,
  }, rules)
}


/**
 * Derives the phase from a snapshot. The only query it may still make is the
 * recovery tally, and only when the player has no lives left: a recovery run
 * cannot exist otherwise — it is created with the lives at zero and cleared when
 * they come back.
 */
function stateFrom(snapshot: PlayerSnapshot, now: Date): GameState {
  const { user, reservation, question } = snapshot
  const seen = user.floorSeen
  const played = playedRules(snapshot)
  // Sans vie, le joueur doit un rattrapage — sauf au boss, qui n'en a pas :
  // ni après une défaite, ni à l'arrivée sans vie, ni au boss passé.
  // Voir specs/boss.md#tentatives-et-difficulté.
  const fallen = user.lives <= 0 && !atBoss(snapshot)

  const base = {
    fallen,
    floor: user.currentFloor,
    lives: user.lives,
    maxLives: played.lives,
    divineHearts: user.divineHearts,
    question: null as ServedQuestion | null,
    verdict: null as Verdict | null,
    cooldownUntil: user.cooldownUntil?.toISOString() ?? null,
    // Les règles jouées, effets compris : c'est là que le joueur lit s'il lui
    // faut un perfect pour repartir.
    recovery: fallen ? recoveryProgress(snapshot.recoveryRun, played) : null,
    nextRecovery: fallen && !snapshot.recoveryRun.length
      ? nextRecovery(snapshot.poolSize, played)
      : null,
    floorSeen: seen,
    floorTotal: snapshot.floorTotal,
    streak: user.streak,
    seenTotal: user.seenTotal,
    spellDiscovered: snapshot.spellDiscovered,
    firstCastPending: snapshot.firstCastPending,
    hasQuill: snapshot.hasQuill,
    hasCrystalBall: snapshot.hasCrystalBall,
    hasLeechNet: snapshot.hasLeechNet,
    mushroomGrown: mushroomGrows({ eatenAt: user.mushroomEatenAt, carried: snapshot.hasMushroom }, now),
    intoxicated: user.intoxicated,
    lessonsDone: lessonsDone(user),
    chest: null as ChestView | null,
    maintenance: snapshot.gameClosed && !user.isAdmin && !user.isTest,
    // Lus à chaque état : l'attente les récapitule, l'ascension en affiche une
    // icône, et ce qui module les règles doit se voir là où il agit.
    effects: snapshot.effects.map(effect => ({ ...effect, stake: stakeOf(effect, user, played) })),
    // Vide par défaut, et rempli par la seule fonction qui vient d'écrire :
    // un état construit sans rien débloquer n'annonce rien.
    unlocked: [] as AchievementId[],
    boss: bossView(user, snapshot.trials, snapshot.duel, fightRules(user, snapshot.trials)),
    door: null as DoorView | null,
  }

  if (reservation && question) {
    const rules = rulesForFloor(user.currentFloor)

    // The verdict is carried whatever the phase: the question that took the last
    // life is precisely the one whose answer the player still has to read.
    if (reservation.resolvedAt) {
      base.verdict = {
        questionId: reservation.questionId,
        statement: question.statement,
        correct: reservation.correct ?? false,
        answerLabel: question.answerLabel,
        submittedAnswer: reservation.submittedAnswer ?? '',
        // Le rattrapage ne coûte aucune vie : seule une erreur d'ascension en
        // fait perdre une.
        lifeLost: reservation.mode === 'ascent' && !reservation.correct,
        focusLoss: snapshot.focusLoss,
      }
      base.chest = chestOf(reservation)
    }
    else {
      // La question en jeu n'est pas encore résolue : c'est le rang suivant
      // qu'elle occupera dans les questions vues de l'étage.
      const lootQuestion = servesLoot(snapshot, reservation, rules)
      const lootLesson = lootQuestion && !user.lootLessonAt
        ? { timerMs: played.ascentTimerMs, questionsPerChest: rules.questionsPerChest }
        : null

      base.question = servedQuestion(reservation, lootLesson ? '' : question.statement, rules, lootQuestion, lootLesson)
    }
  }

  // Un verdict encore à l'écran ne retient pas le joueur à l'étage : il se lit
  // aussi bien sur le palier ou sur l'attente qui suivent.
  const phase = phaseOfSnapshot(snapshot, holdsQuestion(snapshot), now)

  // Rien du jeu n'est servi pendant l'attente : le pool se lit à part, comme la
  // fiche de révision qu'il est censé être.
  return {
    ...base,
    phase,
    question: phase === 'cooldown' ? null : base.question,
    door: phase === 'bossDoor' ? doorView(snapshot) : null,
  }
}

/**
 * Ce qu'un effet change, en chiffres : la règle que le grimoire lui attribue,
 * de la base de l'étage aux règles jouées. Rien pour un effet qui n'agit pas
 * encore, ni pour un sort qui ne module rien.
 *
 * L'attente se lit sur le joueur plutôt que dans les règles : elles ne durent
 * pas toutes pareil (celle d'un rattrapage manqué est plus courte), et Répit en
 * déplace l'échéance — l'écart entre son début et son échéance est sa durée
 * réelle. Hors attente, il n'y en a pas à chiffrer.
 */
function stakeOf(effect: PlacedEffect, user: User, played: FloorRules): EffectStake | null {
  const rule = SPELLS[effect.spell].stakes?.[effect.face]

  // Même tri que les règles jouées : un sort lié à l'attente agit dès le lancer.
  if (!rule || (effect.state === 'pending' && !isCooldownBound(effect.spell))) {
    return null
  }

  if (rule === 'cooldownMs') {
    const { cooldownStartedAt: startedAt, cooldownUntil: until, cooldownBaseMs: baseMs } = user
    return startedAt && until && baseMs !== null
      ? { rule, before: baseMs, after: until.getTime() - startedAt.getTime() }
      : null
  }

  return { rule, before: rulesForFloor(user.currentFloor)[rule], after: played[rule] }
}

async function buildState(db: Database, userId: number, now: Date): Promise<GameState> {
  return stateFrom(await loadSnapshot(db, userId), now)
}

/**
 * Où en est le joueur, et rien d'autre.
 *
 * Lecture pure, et c'est tout ce qui la distingue de `readGameState` : celle-ci
 * ne résout aucune réservation expirée et ne clôt aucune attente échue.
 *
 * Une garde qui ne veut qu'un fait ne doit pas faire avancer la partie qu'elle
 * protège. Le chrono tombé coûte sa vie de toute façon, et c'est `/api/game/state`
 * qui l'acte — c'est son travail, écrit dans son contrat. Ce que la garde du
 * Grimoire faisait, c'est l'acter **une seconde fois, ailleurs**, sans que rien
 * ne l'annonce. Voir server/utils/pocketSpells.ts.
 *
 * Un seul aller-retour, et trois lignes lues : le joueur porte déjà son décompte
 * de questions vues, il ne reste qu'à savoir s'il tient une question, ce que
 * son étage contient et si celui d'au-dessus en contient. Voir server/utils/deck.ts.
 */
export async function readPhase(db: Database, user: User, now: Date): Promise<Phase> {
  const [[held], deckFloor, nextDeckFloor] = await db.batch([
    db
      .select({ resolvedAt: reservations.resolvedAt })
      .from(reservations)
      .where(eq(reservations.userId, user.id))
      .limit(1),
    floorSizeQuery(db, user.currentFloor),
    floorSizeQuery(db, user.currentFloor + 1),
  ])

  return phaseOf({
    user,
    hasLiveReservation: held !== undefined && held.resolvedAt === null,
    holdsVerdict: held !== undefined && held.resolvedAt !== null,
    seen: user.floorSeen,
    floorTotal: sizeOf(deckFloor),
    nextFloorTotal: sizeOf(nextDeckFloor),
  }, now)
}

/**
 * Where the player stands. Reading draws no question and starts no clock: it hands
 * back the live reservation, the verdict waiting to be read, or — for a reservation
 * whose deadline has passed — resolves it as the failure it already is.
 */
export async function readGameState(db: Database, user: User, now: Date): Promise<GameState> {
  const snapshot = await loadSnapshot(db, user.id)
  const { reservation } = snapshot

  // Same grace as an answer gets: a read landing within it after the deadline
  // must not close a question whose answer is still in flight.
  const expired = reservation !== undefined
    && !reservation.resolvedAt
    && isExpiredForUser(reservation, snapshot.user, now)

  if (expired) {
    const resolution = await resolve(db, snapshot, reservation, '', now, 'player', NOTHING_ACCEPTED)

    // Rien d'autre n'a bougé : l'attente ne peut pas s'achever dans la seconde où
    // elle démarre. On rend ce qui vient d'être écrit.
    //
    // Une lecture qui écrit annonce ce qu'elle a écrit : le délai écoulé pendant
    // que l'onglet était fermé débloque pour de bon, et l'annoncer ici est la
    // seule occasion de le dire. Elle ne se répétera pas — la réservation est
    // résolue, ce chemin ne repasse plus.
    return withUnlocked(stateFrom(resolution.snapshot, now), resolution.unlocked)
  }

  // Une épreuve de boss dont le chrono est tombé : fausse, comme une question.
  const trial = servedTrial(snapshot.trials)

  if (trial?.expiresAt && isExpired(trial.expiresAt, rulesForFloor(snapshot.user.currentFloor), now)) {
    const unlocked = await resolveTrial(db, snapshot.user, trial, '', fightRules(snapshot.user, snapshot.trials), now)
    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  // Le tour du duel, de même : le joueur a calé.
  const { duel } = snapshot

  if (duel?.expiresAt && isExpired(duel.expiresAt, rulesForFloor(snapshot.user.currentFloor), now)) {
    const unlocked = await resolveTurn(db, snapshot.user, duel, '', rulesForFloor(snapshot.user.currentFloor), now)
    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  // Une attente qui vient de s'achever est le seul cas où une lecture a quelque
  // chose à écrire. Un palier ou une fin de partie n'en font pas partie : il n'y
  // a plus de vies à y rendre.
  const cooldownOver = phaseOfSnapshot(snapshot, false, now) === 'recovery'

  if (!cooldownOver) {
    return stateFrom(snapshot, now)
  }

  const resumed = await resumeWithoutRecovery(db, snapshot.user, snapshot.poolSize, snapshot.recoveryRun.length > 0, !atBoss(snapshot), now)
  const punctual = resumed ? await unlock(db, snapshot.user, earnedByResuming(snapshot.user.cooldownUntil, now), now) : []

  return withUnlocked(await buildState(db, user.id, now), punctual)
}

/**
 * A cooldown that ends on a pool too small to draw a recovery from simply gives the
 * lives back — and so does every cooldown at the boss, which has no recovery.
 * Nothing is reserved and no clock starts — the phase follows from the time having
 * passed. See specs/mecanique.md#tentative-attente-et-rattrapage and
 * specs/boss.md#tentatives-et-difficulté.
 */
async function resumeWithoutRecovery(
  db: Database,
  user: User,
  poolSize: number,
  /** Un rattrapage est tiré — lu dans l'instantané de l'appelant. */
  recovering: boolean,
  /** Faux quand l'étage est vu en entier : la tentative qui s'ouvre est un combat de boss. Voir openAttempt. */
  anchorEffects: boolean,
  now: Date,
): Promise<boolean> {
  const elapsed = user.cooldownUntil !== null && now >= user.cooldownUntil

  if (user.lives > 0 || !elapsed || recovering) {
    return false
  }

  if (anchorEffects && canDrawRecovery(poolSize, rulesForFloor(user.currentFloor))) {
    return false
  }

  return resumeAttempt(db, user, anchorEffects, now)
}

/**
 * Sortir de l'attente, vies pleines, sans rattrapage : parce qu'il n'y a rien à
 * tirer (resumeWithoutRecovery) ou parce que le joueur a mangé son Champignon
 * (eatMushroom). Vrai si c'est cette requête qui l'a fait.
 */
async function resumeAttempt(db: Database, user: User, anchorEffects: boolean, now: Date): Promise<boolean> {
  // Les vies pleines ouvrent une tentative : ce qui a été raté avant n'est plus
  // contestable. Voir specs/validation.md#contestation. Ouverte avant tout le
  // reste : si une autre requête vient de le faire, il n'y a plus rien à écrire.
  if (!await openAttempt(db, user, now, anchorEffects)) {
    return false
  }

  // Le verdict de la chute a été lu avant de redescendre : le laisser en place
  // ramènerait le joueur dessus au lieu du camp au repos. Voir
  // specs/ecrans.md#camp-au-repos. Le verdict seul : une question qu'une autre
  // requête aurait servie entre-temps, vies rendues, reste en main.
  await db.delete(reservations).where(and(eq(reservations.userId, user.id), isNotNull(reservations.resolvedAt)))
  await closeAttempt(db, user, now)
  return true
}

/**
 * Cueillir le Champignon appétissant : il quitte le décor pour le sac. Un seul à
 * la fois, et pas avant que le délai du dernier repas soit passé. L'INSERT porte
 * la garde du sac : deux clics simultanés n'en cueillent qu'un.
 * Voir specs/champignon.md.
 */
export async function pickMushroom(db: Database, user: User, now: Date): Promise<GameState> {
  if (!mushroomGrows({ eatenAt: user.mushroomEatenAt, carried: await hasItem(db, user.id, 'MUSHROOM') }, now)) {
    throw createError({ statusCode: 409, statusMessage: 'Aucun champignon à cueillir' })
  }

  await grantItemWhere(db, user.id, 'MUSHROOM', now, notCarrying(db, user.id, 'MUSHROOM'))

  const picked = await unlock(db, user, ['MUSHROOM_PICKED'], now)

  return withUnlocked(await buildState(db, user.id, now), picked)
}

/**
 * Manger le Champignon appétissant : le joueur est intoxiqué et le délai de
 * repousse part. Sans vies, l'attente échoit sans rattrapage, quels que soient
 * les sorts qui la touchent ; au repos, rien d'autre. Voir specs/champignon.md.
 */
export async function eatMushroom(db: Database, user: User, now: Date): Promise<void> {
  // Le manger vaut réponse à la mise en garde de Michel.
  await db.update(users).set({ intoxicated: true, mushroomEatenAt: now, mushroomLessonAt: user.mushroomLessonAt ?? now }).where(eq(users.id, user.id))

  // Une échéance posée, c'est une attente en cours ou échue.
  if (user.cooldownUntil === null) {
    return
  }

  const snapshot = await loadSnapshot(db, user.id)

  await resumeAttempt(db, snapshot.user, !atBoss(snapshot), now)
}

/**
 * The player's own move: resolve whatever verdict they were reading, then reserve a
 * question drawn at random among those they have not seen on this floor.
 */
export async function serveNextQuestion(db: Database, user: User, now: Date): Promise<GameState> {
  // La question que le curseur désigne voyage avec l'instantané : servir la
  // suivante ne coûte alors qu'un aller-retour d'écriture. Voir server/utils/deck.ts.
  const [upcoming, ...rows] = await db.batch([nextQuestionQuery(db, user.id), ...snapshotQueries(db, user.id)])
  const snapshot = toSnapshot(rows)
  const { reservation } = snapshot
  // Le snapshot décrit fidèlement le joueur tant que rien n'a été résolu ici.
  let fresh = snapshot.user
  let { poolSize } = snapshot
  let recoveryRun = snapshot.recoveryRun
  // Ce que la résolution ci-dessous aura débloqué, à recoller sur l'état rendu :
  // le clic « suivant » résout la question expirée qu'il trouve, et ce qu'elle
  // débloque n'a pas d'autre occasion d'être annoncé.
  let unlocked: AchievementId[] = []

  // Le jeu est fermé : plus aucune question n'est servie, sauf à l'admin et aux
  // joueurs test — la maintenance ne doit pas empêcher de tester. Ce qui est
  // commencé se finit par d'autres chemins — répondre et ouvrir son coffre
  // restent permis, et le verdict se lit. Voir specs/admin.md#maintenance.
  if (snapshot.gameClosed && !snapshot.user.isAdmin && !snapshot.user.isTest) {
    return stateFrom(snapshot, now)
  }

  // Un coffre encore fermé retient le joueur : passer par-dessus lui ferait
  // perdre l'objet, et le clic « suivant » est justement celui dont l'ouverture
  // doit se distinguer. Voir specs/bonus.md#coffre-et-mimic.
  if (reservation?.chest === 'closed') {
    return stateFrom(snapshot, now)
  }

  if (reservation && !reservation.resolvedAt) {
    // A live reservation is not replaced: fleeing a question costs what a wrong
    // answer costs. An expired one resolves first, then the next is drawn.
    if (!isExpiredForUser(reservation, snapshot.user, now)) {
      return stateFrom(snapshot, now)
    }

    const resolution = await resolve(db, snapshot, reservation, '', now, 'player', NOTHING_ACCEPTED)
    fresh = resolution.snapshot.user
    recoveryRun = resolution.snapshot.recoveryRun
    poolSize = resolution.snapshot.poolSize
    unlocked = resolution.unlocked
  }

  // Une résolution juste au-dessus a pu ajouter une question vue — jamais en
  // rattrapage, d'où le delta rendu par resolve() plutôt qu'un « +1 » supposé.
  const current: PlayerSnapshot = { ...snapshot, user: fresh, recoveryRun, poolSize }

  // Le joueur vient de cliquer : plus aucune question n'est en jeu, celle qu'il
  // tenait est résolue.
  const phase = phaseOfSnapshot(current, false, now)

  // La tour est finie : phase terminale, rien à tirer, rien à franchir. Rien à
  // débloquer non plus — la fin du jeu s'est gagnée sur la question qui l'a
  // atteinte, parce que cet écran-ci n'a aucune action et que personne n'y
  // repasse. Voir specs/succes.md#progression.
  // La fin du deck aussi : rien à tirer, et surtout pas de palier vers un étage
  // vide. Voir specs/spec.md#glossaire (Fin du deck).
  // Devant la porte non plus : seul « Entrer » (`enterBoss`) en sort, et un
  // « Suivant » en retard ne doit pas tirer de question sous elle.
  if (phase === 'gameOver' || phase === 'deckEnd' || phase === 'bossDoor') {
    return withUnlocked(stateFrom(current, now), unlocked)
  }

  if (phase === 'floorEnd') {
    // Le verdict de la question qui a fini l'étage se quitte : le joueur
    // arrive devant la porte. Le combat, lui, ne s'ouvre que par son geste
    // propre, au terme de l'introduction (`enterBoss`) : un « Suivant » en
    // retard ne doit pas le lancer sous la porte. Voir specs/boss.md.
    await db.delete(reservations).where(eq(reservations.userId, user.id))
    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  if (phase === 'bossFight') {
    return withUnlocked(await advanceBossFight(db, current, fresh, now), unlocked)
  }

  if (fresh.lives <= 0) {
    return withUnlocked(await advanceRecovery(db, current, fresh, playedRules(current), now), unlocked)
  }

  // Ni la résolution ni l'étage n'ont bougé le curseur : la question lue avec
  // l'instantané est toujours celle qu'il désigne.
  const [next] = upcoming
  const drawn = next ? await reserveDrawn(db, fresh, next.question, heldForLesson(fresh, current.floorTotal, playedRules(current)), now) : null

  if (!drawn) {
    // L'étage se compte des questions non vues qu'il n'a plus : le deck a bougé
    // sous le joueur. On efface le verdict qu'il vient de lire et on rend l'état
    // tel qu'il est — inventer un palier ici le ferait monter sans avoir joué.
    await db.delete(reservations).where(eq(reservations.userId, user.id))
    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  // L'état renvoyé est exactement ce qu'on vient d'écrire : le relire coûterait
  // deux allers-retours de plus pour la même réponse.
  return withUnlocked(stateFrom({
    ...current,
    reservation: {
      userId: user.id,
      questionId: drawn.question.id,
      mode: 'ascent',
      expiresAt: drawn.expiresAt,
      createdAt: now,
      resolvedAt: null,
      correct: null,
      submittedAnswer: null,
      chest: null,
    },
    question: drawn.question,
  }, now), unlocked)
}

/**
 * Le joueur ouvre son coffre. Le dé est jeté ici, une seule fois, et son résultat
 * est gravé sur la réservation : tiré à la question, le joueur en connaîtrait le
 * contenu avant de répondre ; non gravé, un rechargement le rejouerait.
 *
 * Une ouverture sans coffre, ou sur un coffre déjà ouvert, est ignorée — l'appareil
 * qui l'a envoyée est en retard, pas fautif.
 */
export async function openPlayerChest(
  db: Database,
  user: User,
  now: Date,
  random: () => number = Math.random,
): Promise<GameState> {
  const snapshot = await loadSnapshot(db, user.id)
  const { reservation } = snapshot
  const rules = rulesForFloor(snapshot.user.currentFloor)

  if (!reservation || reservation.chest !== 'closed') {
    return stateFrom(snapshot, now)
  }

  // La clé n'est due qu'en montant : une clé posée l'a été devant la porte,
  // l'étage fini, plus aucun coffre ne s'y ouvre. Celle qui attend sa serrure
  // suffit donc à dire que le joueur l'a.
  const hasKeyDue = keyDue({ floorSeen: snapshot.user.floorSeen, floorTotal: snapshot.floorTotal, hasKey: snapshot.hasKey })
  const forced = hasKeyDue
    ? 'key'
    : quillDue(snapshot)
      ? 'quill'
      : crystalBallDue(snapshot)
        ? 'crystalBall'
        // La Sangsue se cherche ici et pas à chaque lecture d'état, tant que le Filet reste à donner.
        : snapshot.hasQuill && !snapshot.hasLeechNet && await hasLeech(db, user.id, rules.leechThreshold)
          ? 'leechNet'
          : null
  const chest: ChestState = forced ?? rollChest(rules, random, snapshot.user.lastChest, snapshot.spellDiscovered).spell ?? 'mimic'

  // Le coffre se réclame et se remplit d'un seul geste : deux ouvertures
  // simultanées jetteraient deux dés, et la seconde écraserait la première —
  // un sort de plus en poche, ou un Mimic par-dessus.
  const [claimed] = await db
    .update(reservations)
    .set({ chest })
    .where(and(eq(reservations.userId, user.id), eq(reservations.chest, 'closed')))
    .returning()

  if (!claimed) {
    // Un autre appel l'a ouvert entre-temps : ce dé-ci ne compte pas.
    return buildState(db, user.id, now)
  }

  const opened: Reservation = { ...reservation, chest }

  if (chest !== 'mimic') {
    // Une ligne par exemplaire : le tirage ignore le stock, les doublons sont
    // illimités. Le sort arme le Mimic pour le coffre suivant, la clé aussi.
    const armed = { lastChest: 'spell' as const }
    const loot = chest === 'key'
      ? grantKey(db, snapshot.user, now)
      : namesChestItem(chest)
        ? db.insert(items).values({ userId: user.id, item: CHEST_ITEMS[chest], obtainedAt: now })
        : db.insert(pocketSpells).values({ userId: user.id, spell: chest, obtainedAt: now })

    await db.batch([loot, db.update(users).set(armed).where(eq(users.id, user.id))])

    const unlocked = chest === 'key' ? await unlock(db, snapshot.user, ['KEY_OBTAINED'], now) : []

    return withUnlocked(stateFrom({
      ...snapshot,
      user: { ...snapshot.user, ...armed },
      hasKey: snapshot.hasKey || chest === 'key',
      hasQuill: snapshot.hasQuill || chest === 'quill',
      hasCrystalBall: snapshot.hasCrystalBall || chest === 'crystalBall',
      hasLeechNet: snapshot.hasLeechNet || chest === 'leechNet',
      reservation: opened,
    }, now), unlocked)
  }

  // Le verdict de la question — juste, elle l'était — reste lisible par-dessus,
  // attente ou pas.
  const bitten = mimicBite(snapshot.user, rules, now)
  const died = bitten.lives === 0

  await db.update(users).set(bitten).where(eq(users.id, user.id))

  const unlocked = await unlock(db, snapshot.user, ['MIMIC_DEATH', ...died ? ['FIRST_DEATH' as const] : []], now)

  if (died) {
    await soberUp(db, snapshot.user, now)
  }

  return withUnlocked(await buildState(db, user.id, now), unlocked)
}

/**
 * La porte du boss de ce joueur. Déverrouillée pour qui n'a pas d'équipe ;
 * pour une équipe, dès qu'une clé est posée, et pour de bon. Scellée, elle ne se
 * déverrouille pour personne : le joueur ne peut que redescendre au camp.
 */
function doorView({ user, hasKey, keyHolders }: PlayerSnapshot): DoorView {
  // L'admin et les joueurs test passent le scellé, comme la maintenance : ce sont
  // eux qui essaient le boss avant son ouverture.
  const sealed = rulesForFloor(user.currentFloor).doorSealed && !user.isAdmin && !user.isTest
  const unlocked = !sealed && (user.team === null || keyHolders.length >= KEYS_TO_UNLOCK)
  return { sealed, unlocked, opened: unlocked && user.doorOpened, hasKey, keyHolders, spot: user.doorSpot, bossAttemptNumber: user.bossAttemptNumber }
}

/** La porte, si le joueur est devant elle (`bossDoor`) ; null ailleurs. */
function doorOf(snapshot: PlayerSnapshot, now: Date): DoorView | null {
  return phaseOfSnapshot(snapshot, holdsQuestion(snapshot), now) === 'bossDoor' ? doorView(snapshot) : null
}

/**
 * « Utiliser la clé » : pose la clé du joueur sur la porte verrouillée de son
 * équipe. Sans effet sans clé à poser, ailleurs que devant la porte, ou sur une
 * porte déjà déverrouillée : la clé y reste stockée. Voir specs/boss.md#poser-la-clé.
 */
export async function placeKey(db: Database, user: User, now: Date): Promise<GameState> {
  const snapshot = await loadSnapshot(db, user.id)
  const door = doorOf(snapshot, now)

  if (!door?.hasKey || door.unlocked || door.sealed) {
    return stateFrom(snapshot, now)
  }

  await placeKeyIfRoom(db, snapshot.user, now)
  return buildState(db, user.id, now)
}

/**
 * « Redescendre » : quitte la porte verrouillée pour attendre au camp, et le
 * serveur s'en souvient. Sans effet ailleurs que devant elle, ou sur une porte
 * déverrouillée, ou déjà au camp. Voir specs/boss.md#attendre-au-camp.
 */
export async function descendToCamp(db: Database, user: User, now: Date): Promise<GameState> {
  return moveDoorSpot(db, user, now, 'camp')
}

/**
 * « Remonter » : quitte le camp pour la porte déverrouillée, où « Ouvrir » (ou
 * « Entrer », si le joueur l'a déjà ouverte) attend, et le serveur s'en
 * souvient. Sans effet ailleurs qu'au camp de la porte, ou sur une porte
 * verrouillée. Voir specs/boss.md#attendre-au-camp.
 */
export async function climbToDoor(db: Database, user: User, now: Date): Promise<GameState> {
  return moveDoorSpot(db, user, now, 'door')
}

/**
 * Mène le joueur au camp ou devant la porte (`doorSpot`), et le serveur s'en
 * souvient. La porte dit le sens : verrouillée, il ne peut que redescendre ;
 * déverrouillée, que remonter. Sans effet hors de la porte, ou déjà arrivé.
 */
async function moveDoorSpot(db: Database, user: User, now: Date, to: User['doorSpot']): Promise<GameState> {
  const snapshot = await loadSnapshot(db, user.id)
  const door = doorOf(snapshot, now)

  if (!door || door.spot === to || door.unlocked !== (to === 'door')) {
    return stateFrom(snapshot, now)
  }

  await db.update(users).set({ doorSpot: to }).where(eq(users.id, user.id))

  // Redescendre, c'est revenir au camp : l'intoxication s'y arrête.
  if (to === 'camp' && snapshot.user.intoxicated) {
    await soberUp(db, snapshot.user, now)
    return buildState(db, user.id, now)
  }

  return stateFrom({ ...snapshot, user: { ...snapshot.user, doorSpot: to } }, now)
}

/**
 * « Ouvrir » : écarte les battants de la porte déverrouillée, et le serveur s'en
 * souvient. Sans effet ailleurs que devant elle, ou sur une porte verrouillée.
 * Voir specs/boss.md#arriver-devant-la-porte.
 */
export async function openDoor(db: Database, user: User, now: Date): Promise<GameState> {
  const snapshot = await loadSnapshot(db, user.id)
  const door = doorOf(snapshot, now)

  if (!door?.unlocked || door.opened) {
    return stateFrom(snapshot, now)
  }

  await db.update(users).set({ doorOpened: true }).where(eq(users.id, user.id))
  return stateFrom({ ...snapshot, user: { ...snapshot.user, doorOpened: true } }, now)
}

/**
 * « Entrer », au terme de la porte et de l'introduction : ouvre le combat de
 * boss. Sans effet ailleurs que devant la porte (`bossDoor`), qui s'atteint
 * par `serveNextQuestion`. Voir specs/boss.md.
 */
export async function enterBoss(db: Database, user: User, now: Date): Promise<GameState> {
  const snapshot = await loadSnapshot(db, user.id)

  if (!doorOf(snapshot, now)?.unlocked) {
    return stateFrom(snapshot, now)
  }

  await enterBossFight(db, snapshot.user, rulesForFloor(snapshot.user.currentFloor), now)
  return buildState(db, user.id, now)
}

/**
 * La suite d'un combat de boss. Battu, « Continuer » franchit le palier sur une
 * tentative d'ascension neuve : vies pleines, et ce qui attendait la prochaine
 * tentative s'y ancre — c'est elle, la « tentative suivante » que le combat a
 * laissé passer. Sinon, l'épreuve suivante. Voir specs/boss.md.
 */
async function advanceBossFight(db: Database, snapshot: PlayerSnapshot, user: User, now: Date): Promise<GameState> {
  if (bossFightState(user, false) === 'running') {
    const rules = fightRules(user, snapshot.trials)
    await (rules.bossGame === 'duel'
      ? serveRound(db, user, snapshot.duel, rules, now)
      : serveNextTrial(db, user, snapshot.trials, rules, now))
    return buildState(db, user.id, now)
  }

  // Ouverte d'abord : si une autre requête vient de le faire, c'est elle qui
  // franchit. Ouverte sur l'étage d'au-dessus : les règles rendues sont celles
  // de la tentative qui s'y jouera, effets compris.
  const attemptRules = await openAttempt(db, { ...user, currentFloor: user.currentFloor + 1 }, now)

  if (!attemptRules) {
    return buildState(db, user.id, now)
  }

  await closeAttempt(db, user, now)
  await crossFloor(db, user, attemptRules, now)

  // L'étage d'au-dessus est atteint : sa première question est servie. Voir ADR 0013.
  const reached = await unlock(db, user, earnedByCrossing(user.currentFloor), now)

  return withUnlocked(await buildState(db, user.id, now), reached)
}

/**
 * Franchir le palier : l'étage monte d'un cran, le Pool Échecs suit le joueur,
 * le combat de boss s'efface, et la première question du suivant est réservée.
 * Appelée sur la victoire contre le boss, qui garantit qu'un étage suivant existe.
 * Voir specs/mecanique.md#fin-détage.
 */
async function crossFloor(db: Database, user: User, rules: FloorRules, now: Date): Promise<void> {
  const currentFloor = user.currentFloor + 1

  // Franchir est un seul acte : en écritures séparées, une interruption au
  // milieu effacerait le combat d'un étage que le joueur n'a pas quitté. Un
  // batch plutôt qu'une transaction : sur Turso, le HTTP n'en porte pas.
  await db.batch([
    db.delete(reservations).where(eq(reservations.userId, user.id)),
    db.delete(bossTrials).where(eq(bossTrials.userId, user.id)),
    db.delete(bossDuels).where(eq(bossDuels.userId, user.id)),
    // Étage neuf : le décompte des questions vues et le boss repartent de zéro
    // avec lui. Écrits dans le même lot que l'étage, sinon un franchissement
    // interrompu laisserait le joueur au palier suivant avec ceux du précédent.
    db
      .update(users)
      .set({ currentFloor, floorSeen: 0, ...FRESH_BOSS })
      .where(eq(users.id, user.id)),
  ])

  // Étage neuf : le curseur repart de zéro, donc la première question de
  // l'étage est la première de rang supérieur à 0.
  await drawAndReserve(db, { ...user, currentFloor, floorCursor: 0, floorSeen: 0 }, rules, now)
}

/**
 * L'échéance d'une question loot tirée avant sa leçon : assez loin pour que rien
 * ne la touche, un joueur pouvant quitter en pleine leçon et revenir plus tard.
 * startLootTimer la remplace par la vraie.
 */
const LOOT_LESSON_HOLD_MS = 365 * 24 * 60 * 60 * 1000

/**
 * Les règles du tirage à venir : celles reçues, chrono retenu si la question sera
 * la première question loot du joueur. Le rang est celui que lit servesLoot.
 * Voir specs/anti-triche.md#timer.
 */
function heldForLesson(user: User, floorTotal: number, rules: FloorRules): FloorRules {
  const lootQuestion = isLootQuestion({ position: user.floorSeen + 1, floorTotal, mode: 'ascent' }, rulesForFloor(user.currentFloor))

  return lootQuestion && !user.lootLessonAt ? { ...rules, ascentTimerMs: LOOT_LESSON_HOLD_MS } : rules
}

/**
 * La leçon de la question loot est finie : elle est datée et le chrono de la
 * question retenue part, plein. Une fois seulement : la leçon déjà datée
 * n'écrit plus rien, sinon rappeler la route relancerait le chrono.
 */
export async function startLootTimer(db: Database, user: User, now: Date): Promise<void> {
  const snapshot = await loadSnapshot(db, user.id)
  const { reservation } = snapshot

  if (snapshot.user.lootLessonAt) {
    return
  }

  const dated = db.update(users).set({ lootLessonAt: now }).where(eq(users.id, user.id))

  if (!reservation || reservation.resolvedAt || !servesLoot(snapshot, reservation, rulesForFloor(snapshot.user.currentFloor))) {
    await dated
    return
  }

  await db.batch([
    dated,
    db
      .update(reservations)
      .set({ expiresAt: new Date(now.getTime() + playedRules(snapshot).ascentTimerMs), createdAt: now })
      .where(eq(reservations.userId, user.id)),
  ])
}

/** Ce qu'un tirage vient d'écrire, pour éviter d'aller le relire. */
interface DrawnQuestion {
  question: Question
  expiresAt: Date
}

/**
 * Sert la question suivante du deck, celle que le curseur du joueur désigne.
 * Rend null quand l'étage est épuisé — c'est ce qui fait le palier.
 */
async function drawAndReserve(
  db: Database,
  user: User,
  rules: FloorRules,
  now: Date,
): Promise<DrawnQuestion | null> {
  const [question] = await upcomingQuestions(db, user, 1)

  return question ? reserveDrawn(db, user, question, rules, now) : null
}

/** Réserve la question que le deck vient de désigner, et fait avancer le curseur jusqu'à elle. */
async function reserveDrawn(
  db: Database,
  user: User,
  question: Question,
  rules: FloorRules,
  now: Date,
): Promise<DrawnQuestion> {
  const expiresAt = new Date(now.getTime() + rules.ascentTimerMs)

  // Le curseur avance avec la question servie, dans le même lot qu'elle. C'est
  // lui qui porte la place du joueur dans le deck, et non sa réservation : un
  // rattrapage écrase celle-ci avec une question du Pool Échecs, dont le rang
  // n'a rien à voir.
  await db.batch([
    db.update(users).set({ floorCursor: question.rank }).where(eq(users.id, user.id)),
    reserve(db, user.id, question.id, 'ascent', expiresAt, now),
  ])

  return { question, expiresAt }
}

/**
 * Reserves one question for `mode`, replacing whatever the player was holding.
 * Rendue plutôt qu'exécutée, pour partir dans le lot de ce qui l'accompagne.
 */
function reserve(
  db: Database,
  userId: number,
  questionId: string,
  mode: 'ascent' | 'recovery',
  expiresAt: Date,
  now: Date,
) {
  const reserved = {
    questionId,
    mode,
    expiresAt,
    createdAt: now,
    resolvedAt: null,
    correct: null,
    submittedAnswer: null,
    chest: null,
  }

  return db
    .insert(reservations)
    .values({ userId, ...reserved })
    .onConflictDoUpdate({ target: reservations.userId, set: reserved })
}

/**
 * The player has no lives left. Either the cooldown is still running — nothing to do —
 * or a recovery starts, continues, or ends here. The recovery stops as soon as
 * the verdict is sealed: quota reached (success) or mathematically impossible
 * (failure). See specs/mecanique.md#déroulement-du-rattrapage.
 */
async function advanceRecovery(
  db: Database,
  snapshot: PlayerSnapshot,
  user: User,
  rules: FloorRules,
  now: Date,
): Promise<GameState> {
  const inCooldown = user.cooldownUntil !== null && now < user.cooldownUntil
  if (inCooldown) {
    return buildState(db, user.id, now)
  }

  // L'attente échue, le joueur reprend : tôt, c'est « Ponctuel ». Une relance
  // dans le rattrapage redit le seuil, et `unlock` n'écrit rien de plus.
  const punctual = await unlock(db, snapshot.user, earnedByResuming(user.cooldownUntil, now), now)

  // Au boss, pas de rattrapage : l'attente échue rend les vies. Un tirage fait
  // avant que la règle ne change s'efface avec elle.
  if (atBoss(snapshot)) {
    await db.batch([
      db.delete(recoveryQuestions).where(eq(recoveryQuestions.userId, user.id)),
      db.delete(reservations).where(and(eq(reservations.userId, user.id), eq(reservations.mode, 'recovery'))),
    ])
    await resumeWithoutRecovery(db, user, snapshot.poolSize, false, false, now)
    return withUnlocked(await buildState(db, user.id, now), punctual)
  }

  let opened: AchievementId[] = [...punctual]
  // Le tirage vient de l'instantané : un rattrapage déjà tiré ne coûte aucune
  // lecture pour savoir où il en est.
  let run = snapshot.recoveryRun

  if (!run.length) {
    // Le seuil se lit dans les règles de l'étage, jamais dans les règles
    // modulées : une Indulgence double le tirage, elle ne relève pas la barre
    // d'entrée — sinon elle empêcherait le rattrapage qu'elle rallonge.
    if (!canDrawRecovery(snapshot.poolSize, rulesForFloor(user.currentFloor))) {
      // Trop maigre pour y tirer : l'attente se termine et les vies reviennent.
      await resumeWithoutRecovery(db, user, snapshot.poolSize, false, true, now)
      return withUnlocked(await buildState(db, user.id, now), opened)
    }

    // Tiré et posé en une seule instruction, qui ne pose rien quand un tirage
    // existe déjà : deux « Commencer » partis ensemble tiraient chacun le leur,
    // et le rattrapage comptait autant de questions de plus — autant de chances
    // de reprendre. La seconde ne pose rien, et rend ce que la première a tiré.
    //
    // Les jouées il y a le plus longtemps d'abord — jamais jouées en tête, SQLite
    // classe les null premiers —, au hasard entre ex æquo : une question ne
    // revient qu'après les autres. Voir specs/mecanique.md#pool-échecs.
    const drawn = db
      .select({ userId: missedPool.userId, questionId: missedPool.questionId })
      .from(missedPool)
      .where(and(
        eq(missedPool.userId, user.id),
        notExists(db.select({ one: sql`1` }).from(recoveryQuestions).where(eq(recoveryQuestions.userId, user.id))),
      ))
      .orderBy(asc(missedPool.lastPlayedAt), sql`RANDOM()`)
      .limit(rules.recoveryQuestions)
      .as('drawn')

    const posed = await db
      .insert(recoveryQuestions)
      .select(db
        .select({
          userId: drawn.userId,
          questionId: drawn.questionId,
          position: sql<number>`row_number() over () - 1`.as('position'),
          correct: sql<boolean | null>`null`.as('correct'),
        })
        .from(drawn))
      .returning()

    if (!posed.length) {
      return withUnlocked(await buildState(db, user.id, now), opened)
    }

    run = posed.sort((a, b) => a.position - b.position)

    // Le tirage posé, le rattrapage commence : c'est l'entrée en phase, et le seul
    // instant où elle se produit. Un pool trop maigre rend les vies sans jamais
    // passer ici — il n'y a pas eu de rattrapage.
    opened = [...opened, ...await unlock(db, snapshot.user, ['FIRST_RECOVERY'], now)]
  }

  // Le verdict est scellé — quota atteint ou mathématiquement impossible — : on
  // ne sert pas la question suivante, le rattrapage s'arrête là. Les questions
  // non jouées restent dans le Pool Échecs sans progression de leur compteur.
  // Voir specs/mecanique.md#déroulement-du-rattrapage.
  const progress = recoveryProgress(run, rules)

  if (progress !== null && progress.sealed) {
    return withUnlocked(await finishRecovery(db, snapshot, user, progress, rules, now), opened)
  }

  // Le tirage est rangé par position : la première non jouée est la suivante.
  const nextUp = run.find(entry => entry.correct === null)

  if (!nextUp) {
    return withUnlocked(await finishRecovery(db, snapshot, user, progress, rules, now), opened)
  }

  await reserve(
    db,
    user.id,
    nextUp.questionId,
    'recovery',
    new Date(now.getTime() + rules.recoveryTimerMs),
    now,
  )

  return withUnlocked(await buildState(db, user.id, now), opened)
}

/**
 * Settles the recovery verdict — lives back on success, a shorter cooldown on failure
 * — and, on success, chains directly to ascent by drawing the next question.
 * No intermediate screen: the verdict of the sealing question carries the
 * message, and the button « Reprendre » leads straight to the next question.
 * See specs/mecanique.md#déroulement-du-rattrapage.
 */
async function finishRecovery(
  db: Database,
  snapshot: PlayerSnapshot,
  user: User,
  /** Lu par l'appelant sur le tirage qu'il tient : il ne se relit pas. */
  progress: RecoveryProgress | null,
  recoveryRules: FloorRules,
  now: Date,
): Promise<GameState> {
  const verdict = judgeRecovery(progress?.successes ?? 0, progress?.total ?? 0, recoveryRules, now)

  const unlocked = progress
    ? await unlock(db, snapshot.user, earnedByRecovery(progress), now)
    : []

  // Le rattrapage s'efface d'un seul geste : une interruption entre les deux
  // laisserait une réservation sur un tirage qui n'existe plus.
  const cleared = [
    db.delete(recoveryQuestions).where(eq(recoveryQuestions.userId, user.id)),
    db.delete(reservations).where(eq(reservations.userId, user.id)),
  ] as const

  if (verdict.resumes) {
    // La tentative ne se clôt qu'au moment où la suivante s'ouvre : une attente
    // de plus prolonge celle qui court. Les vies rendues sont celles de la
    // tentative qui s'ouvre, effets compris — d'où openAttempt plutôt que le
    // décompte du verdict, qui ne connaît que les règles de l'étage. Ouverte
    // avant tout le reste : si une autre requête vient de le faire, c'est elle
    // qui sert la suite.
    const attemptRules = await openAttempt(db, user, now, !atBoss(snapshot))

    if (!attemptRules) {
      return withUnlocked(await buildState(db, user.id, now), unlocked)
    }

    await db.batch(cleared)
    await closeAttempt(db, user, now)

    // Le rattrapage réussi enchaîne directement sur l'ascension : plus d'écran
    // intermédiaire. drawAndReserve ne lit que currentFloor et floorCursor,
    // qu'openAttempt n'a pas touchés — le user périmé (lives: 0) suffit, et son
    // curseur périmé ressert la question qu'une requête arrivée entre-temps
    // aurait déjà réservée, au lieu de la sauter. La question est celle de la
    // tentative qui s'ouvre : ses effets fraîchement ancrés jouent dès elle.
    await drawAndReserve(db, user, heldForLesson(user, snapshot.floorTotal, attemptRules), now)

    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  // Manqué : l'attente plus courte part dans le même lot que l'effacement.
  await db.batch([
    ...cleared,
    db
      .update(users)
      .set({ lives: verdict.livesAfter, ...cooldownFields(verdict.cooldownUntil, now) })
      .where(eq(users.id, user.id)),
  ])

  // Le verdict du rattrapage se lit sur le verdict de la question qui l'a
  // scellé.
  return withUnlocked(await buildState(db, user.id, now), unlocked)
}

/**
 * Une question vue, telle que le Volumen la relit : l'énoncé avec sa réponse —
 * c'est une fiche de révision, pas une punition — ce que le joueur avait saisi,
 * et ce qu'il en reste à faire si elle est encore au Pool Échecs.
 * Voir specs/ecrans.md#volumen.
 */
export interface QuestionLogEntryView {
  questionId: string
  statement: string
  answerLabel: string
  /** What the player answered — justifies disputing. Null on timeout. */
  submittedAnswer: string | null
  correct: boolean
  /** Ses Réussites, tant qu'elle est au Pool Échecs ; null ailleurs. */
  poolSuccesses: number | null
  /** Ses échecs de rattrapage quand c'est une Sangsue et que le joueur porte le Filet ; null sinon. */
  leechFailures: number | null
  /** Statut de la contestation : none si pas disputée, pending en attente d'arbitrage, rejected si refusée. */
  disputeStatus: 'none' | 'pending' | 'rejected'
}

export interface QuestionLogPage {
  entries: QuestionLogEntryView[]
  /**
   * Compté en page 1 seulement, null au-delà : le total ne bouge pas d'une page
   * à l'autre, et compter lit chaque ligne comptée — Turso facture chacune.
   * L'écran garde celui de la page 1.
   */
  total: number | null
  /** Le seuil de sortie du pool, pour lire les Réussites sur ce qu'il exige. */
  poolSuccessesToLeave: number
}

export interface QuestionLogQuery {
  limit: number
  offset: number
  /** Du texte libre, cherché dans l'énoncé et la réponse affichée. */
  search?: string
  /** Le code d'une catégorie : seules ses questions restent. */
  category?: string
  /** Le joueur porte le Filet à sangsues : ses Sangsues disent leurs échecs. */
  hasLeechNet?: boolean
}

/**
 * Le filtre de recherche et de catégorie du Volumen, posé sur la colonne qui
 * porte l'identifiant de la question. Rien à filtrer, rien à poser.
 *
 * ponytail: LIKE de SQLite ne plie la casse que pour l'ASCII — « été » ne
 * trouve pas « Été ». Une colonne normalisée si ça gêne.
 */
function matchesFilters(db: Database, column: SQLiteColumn, { search, category }: QuestionLogQuery): SQL | undefined {
  if (!search && !category) {
    return undefined
  }

  // Les jokers de LIKE saisis par le joueur se cherchent tels quels.
  const pattern = `%${search?.replace(/[\\%_]/g, '\\$&')}%`
  const inCategory = db
    .select({ id: questionCategories.questionId })
    .from(questionCategories)
    .innerJoin(categories, eq(categories.id, questionCategories.categoryId))
    .where(eq(categories.name, category ?? ''))

  return inArray(
    column,
    db
      .select({ id: questions.id })
      .from(questions)
      .where(and(
        search
          ? or(
              sql`${questions.statement} like ${pattern} escape '\\'`,
              sql`${questions.answerLabel} like ${pattern} escape '\\'`,
            )
          : undefined,
        category ? inArray(questions.id, inCategory) : undefined,
      )),
  )
}

/**
 * Ce qui fait une Sangsue. Le `> 0` en toutes lettres est ce qui ouvre l'index
 * partiel `seen_questions_user_leech_idx` : un seuil lié ne prouve rien à SQLite.
 */
function isLeech(leechThreshold: number): SQL {
  return sql`(${seenQuestions.recoveryFailures} > 0 and ${seenQuestions.recoveryFailures} >= ${leechThreshold})`
}

/**
 * Ce que les deux lectures du Volumen sélectionnent, joint de la même façon. Une
 * contestation acceptée a rendu la question juste : il n'y a plus rien à en
 * dire, elle se lit comme une question jamais contestée.
 */
function questionLogColumns(user: User, { hasLeechNet }: QuestionLogQuery) {
  return {
    questionId: seenQuestions.questionId,
    statement: questions.statement,
    answerLabel: questions.answerLabel,
    submittedAnswer: seenQuestions.submittedAnswer,
    correct: seenQuestions.correct,
    poolSuccesses: missedPool.poolSuccesses,
    leechFailures: hasLeechNet
      ? sql<number | null>`case when ${isLeech(rulesForFloor(user.currentFloor).leechThreshold)} then ${seenQuestions.recoveryFailures} end`
      : sql<number | null>`null`,
    disputeStatus: sql<QuestionLogEntryView['disputeStatus']>`case when ${disputes.status} in ('pending', 'rejected') then ${disputes.status} else 'none' end`,
  }
}

/**
 * Une page du Volumen, et son total quand c'est la première : la page et le
 * compte partent dans le même lot, un clic de pagination fait un aller-retour.
 */
async function questionLogPage(
  db: Database,
  user: User,
  offset: number,
  rows: RunnableQuery<QuestionLogEntryView[], 'sqlite'> & PromiseLike<QuestionLogEntryView[]>,
  total: RunnableQuery<{ value: number }[], 'sqlite'>,
): Promise<QuestionLogPage> {
  const poolSuccessesToLeave = rulesForFloor(user.currentFloor).poolSuccessesToLeave

  if (offset > 0) {
    return { entries: await rows, total: null, poolSuccessesToLeave }
  }

  const [entries, [{ value }]] = await db.batch([rows, total])

  return { entries, total: value, poolSuccessesToLeave }
}

/**
 * The player's missed pool, answers included — the Volumen's first
 * tab. By last failure, newest first: what resists is what one wants to reread.
 * See specs/ecrans.md#volumen.
 */
export async function readMissedPool(
  db: Database,
  user: User,
  query: QuestionLogQuery,
): Promise<QuestionLogPage> {
  const inPool = and(
    eq(missedPool.userId, user.id),
    matchesFilters(db, missedPool.questionId, query),
  )

  return questionLogPage(
    db,
    user,
    query.offset,
    db
      .select(questionLogColumns(user, query))
      .from(missedPool)
      .innerJoin(questions, eq(questions.id, missedPool.questionId))
      .innerJoin(seenQuestions, and(
        eq(seenQuestions.userId, missedPool.userId),
        eq(seenQuestions.questionId, missedPool.questionId),
      ))
      .leftJoin(disputes, and(
        eq(disputes.userId, missedPool.userId),
        eq(disputes.questionId, missedPool.questionId),
      ))
      .where(inPool)
      // L'identifiant départage deux échecs de la même seconde : une page ne
      // doit pas en reprendre une de la précédente.
      .orderBy(desc(missedPool.lastFailedAt), asc(missedPool.questionId))
      .limit(query.limit)
      .offset(query.offset),
    db.select({ value: count() }).from(missedPool).where(inPool),
  )
}

/** Le joueur a-t-il au moins une Sangsue ? Lu à l'ouverture d'un coffre, et seulement tant que le Filet reste à donner. */
async function hasLeech(db: Database, userId: number, leechThreshold: number): Promise<boolean> {
  const [leech] = await db
    .select({ one: sql`1` })
    .from(seenQuestions)
    .where(and(eq(seenQuestions.userId, userId), isLeech(leechThreshold)))
    .limit(1)

  return leech !== undefined
}

/**
 * Les questions vues depuis la dernière remise à zéro, tous étages confondus —
 * toutes, les justes seulement, ou les Sangsues. La plus récente en tête, et les
 * Sangsues les plus ratées d'abord. Les onglets Connues, Sangsues et Toutes du
 * Volumen. See specs/ecrans.md#volumen.
 *
 * Les vingt de la page se choisissent d'abord, dans l'index couvrant des vues
 * (`seen_questions_user_log_idx`), et seules elles sont jointes : une page
 * sautée ne coûte qu'une entrée d'index, pas quatre lignes jointes.
 */
export async function readQuestionLog(
  db: Database,
  user: User,
  query: QuestionLogQuery & { filter: 'correct' | 'leeches' | 'all' },
): Promise<QuestionLogPage> {
  const filter = and(
    eq(seenQuestions.userId, user.id),
    query.filter === 'correct' ? eq(seenQuestions.correct, true) : undefined,
    query.filter === 'leeches' ? isLeech(rulesForFloor(user.currentFloor).leechThreshold) : undefined,
    matchesFilters(db, seenQuestions.questionId, query),
  )
  // L'identifiant départage deux vues de la même seconde, dans le sens de
  // l'index de chaque onglet : il se lit à rebours d'un bout à l'autre, sans
  // rien trier.
  const pageOrder = [
    ...query.filter === 'leeches' ? [desc(seenQuestions.recoveryFailures)] : [],
    desc(seenQuestions.seenAt),
    desc(seenQuestions.questionId),
  ]

  const onThisPage = db
    .select({ questionId: seenQuestions.questionId })
    .from(seenQuestions)
    .where(filter)
    .orderBy(...pageOrder)
    .limit(query.limit)
    .offset(query.offset)
    .as('on_this_page')

  return questionLogPage(
    db,
    user,
    query.offset,
    db
      .select(questionLogColumns(user, query))
      .from(onThisPage)
      .innerJoin(seenQuestions, and(
        eq(seenQuestions.userId, user.id),
        eq(seenQuestions.questionId, onThisPage.questionId),
      ))
      .innerJoin(questions, eq(questions.id, seenQuestions.questionId))
      .leftJoin(missedPool, and(
        eq(missedPool.userId, seenQuestions.userId),
        eq(missedPool.questionId, seenQuestions.questionId),
      ))
      .leftJoin(disputes, and(
        eq(disputes.userId, seenQuestions.userId),
        eq(disputes.questionId, seenQuestions.questionId),
      ))
      .orderBy(...pageOrder),
    db.select({ value: count() }).from(seenQuestions).where(filter),
  )
}

/**
 * The player's answer. A submission about a reservation that is already resolved —
 * or about none at all — is ignored: the device that sent it is late, not at fault.
 */
export async function submitAnswer(
  db: Database,
  user: User,
  answer: string,
  now: Date,
  source: AnswerSource = 'player',
  /** Le tour du duel auquel elle répond. Sans effet hors duel. */
  turn?: number,
): Promise<GameState> {
  // Les libellés acceptés voyagent avec l'instantané : juger la réponse ne coûte
  // plus d'aller-retour à part.
  const [accepted, ...rows] = await db.batch([acceptedQuery(db, user.id), ...snapshotQueries(db, user.id)])
  const snapshot = toSnapshot(rows)
  const { reservation } = snapshot
  const trial = servedTrial(snapshot.trials)

  // Une épreuve de boss : jugée côté serveur, comme une question. Une perte de
  // focus y envoie la réponse en l'état, sans l'enregistrer — la table
  // des pertes de focus ne connaît que les questions du deck.
  if (trial) {
    const unlocked = await resolveTrial(db, snapshot.user, trial, answer, fightRules(snapshot.user, snapshot.trials), now)
    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  // Le duel : un tour, jugé de même. La perte de focus y joue ce qui est saisi.
  if (snapshot.duel?.expiresAt) {
    // Le tour suivant s'ouvre avec la réplique du boss, sans clic : une réponse
    // renvoyée parce que son résultat s'est perdu y serait jugée « déjà dit ».
    if (turn !== snapshot.duel.turn) {
      return stateFrom(snapshot, now)
    }

    const unlocked = await resolveTurn(db, snapshot.user, snapshot.duel, answer, rulesForFloor(snapshot.user.currentFloor), now)
    return withUnlocked(await buildState(db, user.id, now), unlocked)
  }

  if (!reservation || reservation.resolvedAt) {
    // Rien à résoudre : l'appareil qui a envoyé ça est en retard, pas fautif.
    return stateFrom(snapshot, now)
  }

  if (source === 'focusLoss') {
    // La sanction est de perdre la main sur la question — la réponse part en
    // l'état, bonne ou vide — et d'être marqué pour l'administration.
    // Voir specs/anti-triche.md#perte-de-focus.
    await db.insert(focusLosses).values({
      userId: user.id,
      questionId: reservation.questionId,
      mode: reservation.mode,
      lostAt: now,
    })
  }

  const resolution = await resolve(db, snapshot, reservation, answer, now, source, accepted.map(row => row.text))
  const resolved = { ...resolution.snapshot, focusLoss: source === 'focusLoss' }

  return withUnlocked(stateFrom(resolved, now), resolution.unlocked)
}
