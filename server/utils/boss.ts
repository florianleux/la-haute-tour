import { and, asc, eq, exists, isNull, sql } from 'drizzle-orm'
import { isAnswerAccepted } from '../../shared/utils/answers'
import { FLOOR_COUNT } from '../../shared/utils/floors'
import { BOSS_RELICS } from '../../shared/utils/items'
import { earnedByPlayStreak, earnedByTrial, unlock } from './achievements'
import { closeAttempt, soberUp } from './journey'
import { grantItemWhere, notCarrying } from './items'
import { rulesForFloor } from './rules'
import { duelView, openRound, playTurn, roundWinner } from './duel'
import { bossBeaten, bossFightOpening, bossFightState, bossOutcome, isExpired, judgeTrial } from './mechanics'
import { playedToday } from './playedDays'
import { bossDuels, bossTrials, flags, users } from '../db/schema'
import type { DuelView, Random } from './duel'
import type { FloorRules } from './rules'
import type { Database } from '../db/client'
import type { BossOutcome } from './mechanics'
import type { BossDuel, BossTrial, Flag, User } from '../db/schema'
import type { AchievementId } from '../../shared/utils/achievements'
import type { ItemId } from '../../shared/utils/items'

/**
 * Le combat de boss : ses épreuves, tirées à l'ouverture et servies une à une,
 * et ce qu'une réponse y coûte. À l'étage du duel (`bossGame`), une manche tient
 * lieu d'épreuve ; ses règles sont dans server/utils/duel.ts. Le reste — vies,
 * attente, rattrapage — est celui de l'ascension : un combat est une tentative de
 * plus (ADR 0006).
 * Voir specs/boss.md.
 */

/** Une épreuve du combat, avec le drapeau qu'elle sert. */
export type HeldTrial = BossTrial & Pick<Flag, 'image' | 'answerLabel' | 'acceptedAnswers'>

/** L'épreuve servie, telle que l'écran la montre : l'image et le chrono, jamais ce qui la valide. */
export interface BossTrialView {
  image: string
  /** ISO 8601, fixé au service. Le décompte du client ne fait que le rendre. */
  expiresAt: string
  focusGraceMs: number
}

/** L'épreuve qui vient d'être jugée : la réponse ne se montre qu'après le verdict. */
export interface BossVerdict {
  image: string
  correct: boolean
  answerLabel: string
  submittedAnswer: string
}

export interface BossView {
  hp: number
  maxHp: number
  /** L'épreuve en cours, null entre deux épreuves et au terme du combat. */
  trial: BossTrialView | null
  /** La dernière épreuve jugée, null avant la première. */
  verdict: BossVerdict | null
  /** Le duel des éléments, à l'étage qui le joue : les épreuves sont alors nulles. */
  duel: DuelView | null
  /** Le terme du combat, null tant qu'il dure. */
  outcome: BossOutcome | null
  /** La relique que le combat gagné ou passé a laissée au sac, null sinon. */
  relic: ItemId | null
}

/**
 * Les drapeaux du combat qui s'ouvre : chaque combat a les siens, de plus en
 * plus faciles. Au-delà du dernier, ceux du dernier : un joueur vaincu au 6e
 * sans passer (joueur test envoyé en attente, défaite d'avant les paliers)
 * rejoue plutôt que de rester au palier sans combat à ouvrir.
 * ponytail: Julien à tous les étages, tant que les autres boss n'existent pas.
 */
function fightFlags(user: User, rules: FloorRules) {
  return eq(flags.bossAttemptNumber, Math.min(user.bossAttemptNumber + 1, rules.bossFightCount))
}

/**
 * Les épreuves du joueur et leurs drapeaux, rangées dans l'ordre du service.
 * Rendue plutôt qu'exécutée : elle part dans le lot de l'instantané. Vide hors
 * combat de boss, et c'est le cas presque toujours.
 */
function buildTrialsQuery(db: Database, userId: number) {
  return db
    .select({
      trial: bossTrials,
      image: flags.image,
      answerLabel: flags.answerLabel,
      acceptedAnswers: flags.acceptedAnswers,
    })
    .from(bossTrials)
    .innerJoin(flags, eq(flags.slug, bossTrials.flagSlug))
    .where(eq(bossTrials.userId, userId))
    .orderBy(asc(bossTrials.position))
}

type TrialsQuery = ReturnType<typeof buildTrialsQuery>

export function trialsQuery(db: Database, userId: number): TrialsQuery {
  return buildTrialsQuery(db, userId)
}

export function toHeldTrials(rows: Awaited<TrialsQuery>): HeldTrial[] {
  return rows.map(({ trial, ...flag }) => ({ ...trial, ...flag }))
}

/** L'épreuve servie et pas encore jugée : son chrono court. */
export function servedTrial(trials: HeldTrial[]): HeldTrial | undefined {
  return trials.find(trial => trial.expiresAt !== null && trial.resolvedAt === null)
}

/**
 * Les règles du combat en cours. Des épreuves en main sont des drapeaux : un
 * combat ouvert à l'étage 2 avant qu'il ne passe au duel se finit sous les règles
 * de Julien, celles de l'étage 1.
 */
export function fightRules(user: User, trials: HeldTrial[]): FloorRules {
  const rules = rulesForFloor(user.currentFloor)
  return trials.length && rules.bossGame === 'duel' ? rulesForFloor(1) : rules
}

function buildDuelQuery(db: Database, userId: number) {
  return db.select().from(bossDuels).where(eq(bossDuels.userId, userId)).limit(1)
}

type DuelQuery = ReturnType<typeof buildDuelQuery>

/** Le duel du joueur. Rendue plutôt qu'exécutée, et vide hors combat, comme les épreuves. */
export function duelQuery(db: Database, userId: number): DuelQuery {
  return buildDuelQuery(db, userId)
}

/** Le combat tel que l'écran le montre. Null hors combat : ni épreuve tirée, ni duel ouvert. */
export function bossView(user: User, trials: HeldTrial[], duel: BossDuel | undefined, rules: FloorRules): BossView | null {
  if (duel) {
    const outcome = bossOutcome(bossFightState(user, true))

    return {
      // Relus dans les manches gagnées, comme dans les épreuves plus bas.
      hp: rules.bossHp - duel.roundsWon,
      maxHp: rules.bossHp,
      trial: null,
      verdict: null,
      duel: duelView(duel, user.bossAttemptNumber, rules),
      outcome,
      relic: relicOf(user.currentFloor, outcome),
    }
  }

  if (!trials.length) {
    return null
  }

  const served = servedTrial(trials)
  const judged = trials.filter(trial => trial.resolvedAt !== null).at(-1)
  const outcome = bossOutcome(bossFightState(user, true))

  return {
    // Les PV se relisent dans les épreuves : la défaite efface la colonne, le
    // passage la met à zéro, et le boss garde pourtant ceux qu'il avait.
    hp: rules.bossHp - trials.filter(trial => trial.correct).length,
    maxHp: rules.bossHp,
    trial: served?.expiresAt
      ? { image: served.image, expiresAt: served.expiresAt.toISOString(), focusGraceMs: rules.focusGraceMs }
      : null,
    verdict: judged
      ? {
          image: judged.image,
          correct: judged.correct ?? false,
          answerLabel: judged.answerLabel,
          submittedAnswer: judged.submittedAnswer ?? '',
        }
      : null,
    duel: null,
    outcome,
    relic: relicOf(user.currentFloor, outcome),
  }
}

/**
 * La relique du boss de l'étage, à qui l'a battu ou que le boss a laissé passer.
 * Voir specs/boss.md#récompense.
 */
function relicOf(floor: number, outcome: BossOutcome | null): ItemId | null {
  return bossBeaten(outcome) ? BOSS_RELICS[floor] ?? null : null
}

/**
 * Ouvre un combat (voir `bossFightOpening`), et c'est une tentative neuve. Ce qui
 * attendait la prochaine tentative n'est pas ancré : les Sorts n'agissent pas
 * en combat, l'effet attend la tentative d'ascension suivante. Les épreuves sont
 * tirées dans un ordre mélangé, et la première est servie ; au duel, c'est la
 * première manche qui s'ouvre.
 *
 * Rend false quand une autre requête vient de l'ouvrir, ou que le boss n'a pas
 * d'épreuves en base. Voir specs/boss.md.
 */
export async function enterBossFight(db: Database, user: User, rules: FloorRules, now: Date): Promise<boolean> {
  // Le joueur se réclame le combat d'abord : deux clics partis ensemble
  // tireraient chacun leurs épreuves. La tentative qui s'achève les départage :
  // seul le premier la trouve encore en place. Pas sans épreuves en base : un
  // catalogue pas encore chargé laisse le joueur au palier.
  const opening = bossFightOpening(user, rules)
  const [claimed] = await db
    .update(users)
    .set({
      ...opening,
      // La Justice divine mise de côté pendant l'attente s'ajoute aux vies du
      // combat, comme à celles d'une ascension (openAttempt).
      lives: sql`${opening.lives} + ${users.divineJustice}`,
      divineHearts: sql`${users.divineJustice}`,
      divineJustice: 0,
      attemptStartedAt: now,
      attemptSeen: 0,
      streak: 0,
    })
    .where(and(
      eq(users.id, user.id),
      eq(users.attemptStartedAt, user.attemptStartedAt),
      rules.bossGame === 'flags' ? exists(db.select({ one: sql`1` }).from(flags).where(fightFlags(user, rules))) : undefined,
    ))
    .returning({ id: users.id })

  if (!claimed) {
    return false
  }

  // L'ascension qui a mené au palier est une tentative achevée : elle s'inscrit
  // avant que le combat ne prenne sa place. Le combat lui-même, sans question
  // vue, ne s'inscrira pas (#36).
  await closeAttempt(db, user, now)

  if (rules.bossGame === 'duel') {
    await serveRound(db, { ...user, ...opening }, undefined, rules, now)
    return true
  }

  const drawn = db
    .select({ slug: flags.slug })
    .from(flags)
    .where(fightFlags(user, rules))
    .orderBy(sql`RANDOM()`)
    .limit(rules.bossTrialsPerFight)
    .as('drawn')

  await db.batch([
    db.delete(bossTrials).where(eq(bossTrials.userId, user.id)),
    db.insert(bossTrials).select(db
      .select({
        userId: sql<number>`${user.id}`.as('user_id'),
        flagSlug: drawn.slug,
        position: sql<number>`row_number() over () - 1`.as('position'),
        // La première épreuve est servie d'emblée, les autres attendent leur tour.
        expiresAt: sql<Date | null>`case when row_number() over () = 1
          then ${Math.floor((now.getTime() + rules.bossTrialTimerMs) / 1000)} end`.as('expires_at'),
        resolvedAt: sql<Date | null>`null`.as('resolved_at'),
        correct: sql<boolean | null>`null`.as('correct'),
        submittedAnswer: sql<string | null>`null`.as('submitted_answer'),
      })
      .from(drawn)),
  ])

  return true
}

/**
 * Sert l'épreuve suivante, celle qui attend son tour en premier. Rien quand une
 * épreuve court déjà, ou quand il n'en reste plus.
 */
export async function serveNextTrial(db: Database, user: User, trials: HeldTrial[], rules: FloorRules, now: Date): Promise<void> {
  // ponytail: 10 épreuves suffisent toujours à trancher (7 PV + 3 vies) ; un
  // combat qui les épuiserait resterait sans épreuve. À revoir si un boss
  // s'écarte du modèle par défaut. Voir specs/boss.md#cadre-général.
  const next = trials.find(trial => trial.expiresAt === null)

  if (servedTrial(trials) || !next) {
    return
  }

  await db
    .update(bossTrials)
    .set({ expiresAt: new Date(now.getTime() + rules.bossTrialTimerMs) })
    .where(and(eq(bossTrials.userId, user.id), eq(bossTrials.position, next.position), isNull(bossTrials.expiresAt)))
}

/**
 * Juge l'épreuve servie : ce qu'elle change au combat, `judgeTrial` le décide.
 *
 * Toutes les écritures partent dans un lot gardé sur l'épreuve encore ouverte,
 * celle qui la ferme en dernier : une seconde réponse partie en même temps
 * n'écrit rien. Voir `resolve` dans server/utils/game.ts.
 *
 * Rend les succès que l'épreuve vient de graver, pour le toast.
 */
export async function resolveTrial(
  db: Database,
  user: User,
  trial: HeldTrial,
  answer: string,
  rules: FloorRules,
  now: Date,
): Promise<AchievementId[]> {
  const expired = trial.expiresAt === null || isExpired(trial.expiresAt, rules, now)
  const correct = !expired && isAnswerAccepted(answer, trial.acceptedAnswers)

  const stillOpen = and(
    eq(bossTrials.userId, user.id),
    eq(bossTrials.position, trial.position),
    isNull(bossTrials.resolvedAt),
  )
  const whileOpen = exists(db.select({ one: sql`1` }).from(bossTrials).where(stillOpen))

  const judgement = judgeTrial(user, correct, rules, now)
  const outcome = bossOutcome(bossFightState({ ...user, ...judgement }, true))
  const relic = relicOf(user.currentFloor, outcome)
  // Une épreuve résolue fait un jour joué, comme une question : une journée
  // passée face au boss est une journée jouée. Voir specs/succes.md#assiduité.
  const played = playedToday(user, now)

  const [judged] = await db.batch([
    db
      .update(users)
      .set({ ...judgement, ...played })
      .where(and(eq(users.id, user.id), whileOpen)),
    // Le verdict qui achève le combat laisse la relique, sous la même garde :
    // deux réponses simultanées n'en laissent qu'une, et un boss rebattu (le
    // joueur test reculé) n'en laisse pas une deuxième.
    ...relic
      ? [grantItemWhere(db, user.id, relic, now, and(whileOpen, notCarrying(db, user.id, relic)))]
      : [],
    db.update(bossTrials).set({ resolvedAt: now, correct, submittedAnswer: answer }).where(stillOpen),
  ])

  // Arrivée seconde, la réponse n'a rien jugé : rien à graver.
  if (!judged.rowsAffected) {
    return []
  }

  return engraveJudgement(db, user, { judgement, outcome, played, position: trial.position, correct }, rules, now)
}

/** Ce qu'une réponse au boss vient de changer, une fois écrit. */
interface Judged {
  judgement: ReturnType<typeof judgeTrial>
  outcome: BossOutcome | null
  played: ReturnType<typeof playedToday>
  /** Le rang de l'épreuve, ou de la manche, dans le combat. */
  position: number
  /** La réponse était juste. */
  correct: boolean
}

/** Grave les succès d'une réponse au boss, et dégrise qui s'en va. Rend ceux qui viennent de tomber. */
async function engraveJudgement(
  db: Database,
  user: User,
  { judgement, outcome, played, position, correct }: Judged,
  rules: FloorRules,
  now: Date,
): Promise<AchievementId[]> {
  const earned = await unlock(db, user, [
    ...earnedByTrial({
      outcome,
      floor: user.currentFloor,
      position,
      bossHp: rules.bossHp,
      bossAttemptNumber: user.bossAttemptNumber,
    }),
    // L'épreuve fait un jour joué : l'Assiduité qu'il atteint tombe ici, sans
    // attendre la prochaine question.
    ...earnedByPlayStreak(played?.playStreak ?? user.playStreak),
    ...correct && user.intoxicated ? ['MUSHROOM_CORRECT' as const] : [],
  ], now)

  // La défaite ramène au camp, et la tour finie n'y ramène plus jamais :
  // l'intoxication s'arrête là.
  const towerDone = Boolean(outcome) && user.currentFloor >= FLOOR_COUNT
  if (judgement.cooldownUntil || towerDone) {
    return [...earned, ...await soberUp(db, user, now, { announced: towerDone })]
  }

  return earned
}

/**
 * Ouvre une manche du duel, la première ou la suivante. Rien tant que la manche
 * en cours n'est pas finie. La suivante est gardée sur le tour lu : deux
 * « Suivant » partis ensemble n'en ouvrent qu'une.
 */
export async function serveRound(
  db: Database,
  user: User,
  duel: BossDuel | undefined,
  rules: FloorRules,
  now: Date,
  random: Random = Math.random,
): Promise<void> {
  if (duel && duel.roundEnd === null) {
    return
  }

  const opened = openRound(duel ?? null, user.bossAttemptNumber, rules, now, random)

  if (duel) {
    await db.update(bossDuels).set(opened).where(and(eq(bossDuels.userId, user.id), eq(bossDuels.turn, duel.turn)))
    return
  }

  // Le combat d'avant est encore là, sa défaite se lisait dessus : son duel, ou
  // ses drapeaux s'il date d'avant que l'étage ne passe au duel.
  await db.batch([
    db.delete(bossTrials).where(eq(bossTrials.userId, user.id)),
    db.insert(bossDuels).values({ userId: user.id, ...opened }).onConflictDoUpdate({ target: bossDuels.userId, set: opened }),
  ])
}

/**
 * Joue le tour du joueur au duel, et la réplique du boss avec. Une manche finie
 * se juge comme une épreuve (`judgeTrial`) : gagnée, elle vaut une épreuve juste.
 *
 * Gardé comme `resolveTrial` : une seconde réponse partie en même temps ne
 * trouve plus le tour ouvert, et n'écrit rien. Rend les succès gravés.
 */
export async function resolveTurn(
  db: Database,
  user: User,
  duel: BossDuel,
  answer: string,
  rules: FloorRules,
  now: Date,
  random: Random = Math.random,
): Promise<AchievementId[]> {
  const after = playTurn(duel, answer, rules, now, random)
  const winner = roundWinner(after)

  const stillOpen = and(eq(bossDuels.userId, user.id), eq(bossDuels.turn, duel.turn), isNull(bossDuels.roundEnd))
  const whileOpen = exists(db.select({ one: sql`1` }).from(bossDuels).where(stillOpen))

  const judgement = winner ? judgeTrial(user, winner === 'player', rules, now) : {}
  const outcome = winner ? bossOutcome(bossFightState({ ...user, ...judgement }, true)) : null
  const relic = relicOf(user.currentFloor, outcome)
  const played = playedToday(user, now)
  const changes = { ...judgement, ...played }

  const closing = db.update(bossDuels).set(after).where(stillOpen).returning({ turn: bossDuels.turn })
  // La plupart des tours ne changent rien au joueur : ni vie, ni jour joué.
  const writes = [
    ...Object.keys(changes).length
      ? [db.update(users).set(changes).where(and(eq(users.id, user.id), whileOpen))]
      : [],
    ...relic
      ? [grantItemWhere(db, user.id, relic, now, and(whileOpen, notCarrying(db, user.id, relic)))]
      : [],
  ]
  const [first, ...rest] = [...writes, closing]
  // Le tour se ferme en dernier : les autres écritures se gardent sur lui.
  const written = await db.batch([first!, ...rest])

  // Arrivée seconde, la réponse n'a rien joué : rien à graver.
  if (!(written.at(-1) as { turn: number }[]).length) {
    return []
  }

  // Un élément reconnu et neuf est une bonne réponse, qu'il finisse la manche ou non.
  return engraveJudgement(db, user, { judgement, outcome, played, position: duel.round, correct: winner !== 'boss' }, rules, now)
}
