import { and, asc, count, desc, eq, isNull, isNotNull, ne, notExists, notInArray } from 'drizzle-orm'
import { z } from 'zod'
import { unlock } from './achievements'
import { grantDivineJustice } from './lives'
import {
  acceptedAnswers,
  disputes,
  focusLosses,
  missedPool,
  questions,
  recoveryQuestions,
  reservations,
  seenQuestions,
  users,
} from '../db/schema'
import type { Database } from '../db/client'
import type { User } from '../db/schema'
import type { AchievementId } from '~~/shared/utils/achievements'

/**
 * La contestation : le joueur affirme que sa réponse valait la bonne, l'admin
 * tranche. Ce fichier décide de ce qui est contestable et de ce qu'accepter
 * change ; l'arbitrage lui-même est humain. Voir specs/validation.md#contestation.
 */

/**
 * Une erreur contestable, telle que l'écran la connaît : son identifiant, et
 * rien d'autre. Ni l'énoncé ni la réponse — cette lecture reste ouverte pendant
 * le rattrapage, qui tire ses questions parmi ces erreurs-là, et en lire les
 * réponses y serait tricher, comme au Volumen. Voir server/utils/camp.ts.
 */
export interface DisputableError {
  questionId: string
}

/**
 * Les erreurs contestables du joueur. Voir specs/validation.md#quand.
 *
 * Une réponse vide n'en fait jamais partie : l'accepter ajouterait la chaîne
 * vide aux réponses acceptées, et validerait le vide pour tout le monde.
 */
export async function disputableErrors(db: Database, user: User): Promise<DisputableError[]> {
  // Sans les contestations dont la question est supprimée : un NULL dans la
  // liste ferait de `NOT IN` une inconnue, et plus rien ne serait contestable.
  const alreadyDisputed = db
    .select({ questionId: disputes.questionId })
    .from(disputes)
    .where(and(eq(disputes.userId, user.id), isNotNull(disputes.questionId)))

  // Quitter la page n'est pas un motif d'arbitrage : le joueur a perdu la main,
  // pas été mal jugé. Ce qui est écarté, c'est la réponse que le départ de page
  // a soumise — la question vue et la perte de focus portent le même instant,
  // celui de submitAnswer —, pas la question. Voir specs/validation.md#quand.
  const lostFocus = db
    .select({ id: focusLosses.id })
    .from(focusLosses)
    .where(and(
      eq(focusLosses.userId, missedPool.userId),
      eq(focusLosses.questionId, missedPool.questionId),
      eq(focusLosses.lostAt, seenQuestions.seenAt),
    ))

  // `<> ''` écarte aussi une réponse absente : comparé à null, rien n'est vrai.
  return db
    .select({ questionId: missedPool.questionId })
    .from(missedPool)
    .leftJoin(seenQuestions, and(
      eq(seenQuestions.userId, missedPool.userId),
      eq(seenQuestions.questionId, missedPool.questionId),
    ))
    .where(and(
      eq(missedPool.userId, user.id),
      ne(seenQuestions.submittedAnswer, ''),
      notInArray(missedPool.questionId, alreadyDisputed),
      notExists(lostFocus),
    ))
    .orderBy(asc(missedPool.lastFailedAt))
}

/**
 * Ouvre une contestation. Refusée si la question n'est pas parmi les erreurs
 * contestables (disputableErrors).
 */
export async function openDispute(
  db: Database,
  user: User,
  questionId: string,
  now: Date,
): Promise<AchievementId[]> {
  const disputable = await disputableErrors(db, user)

  if (!disputable.some(error => error.questionId === questionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Question non contestable' })
  }

  // L'énoncé et la réponse sont recopiés : le verdict doit rester lisible si la
  // question disparaît. Voir server/db/schema.ts (disputes).
  const [contested] = await db
    .select({ statement: questions.statement, answerLabel: questions.answerLabel, submittedAnswer: seenQuestions.submittedAnswer })
    .from(seenQuestions)
    .innerJoin(questions, eq(questions.id, seenQuestions.questionId))
    .where(and(eq(seenQuestions.userId, user.id), eq(seenQuestions.questionId, questionId)))
    .limit(1)

  await db.insert(disputes).values({
    userId: user.id,
    questionId,
    statement: contested.statement,
    answerLabel: contested.answerLabel,
    // Contestable seulement si elle n'est pas vide : elle est donc là.
    submittedAnswer: contested.submittedAnswer ?? '',
    createdAt: now,
  })

  // Rendu pour son toast : le joueur est l'auteur du geste. Voir specs/succes.md#affichage.
  return unlock(db, user, ['DISPUTE_OPENED'], now)
}

export interface PendingDispute {
  id: number
  questionId: string
  username: string
  statement: string
  answerLabel: string
  /** Ce que le joueur avait répondu, face aux réponses acceptées. */
  submittedAnswer: string
  acceptedAnswers: string[]
}

/**
 * La file d'arbitrage : ce que l'admin voit dès sa connexion. Une seule requête,
 * les réponses acceptées comprises — la file est courte, mais elle est lue à
 * chaque ouverture du dashboard.
 */
export async function pendingDisputes(db: Database): Promise<PendingDispute[]> {
  const rows = await db
    .select({
      id: disputes.id,
      // Celui de la question, jamais null : une contestation en attente part avec elle.
      questionId: questions.id,
      username: users.username,
      statement: questions.statement,
      answerLabel: questions.answerLabel,
      submittedAnswer: disputes.submittedAnswer,
      accepted: acceptedAnswers.text,
    })
    .from(disputes)
    .innerJoin(users, eq(users.id, disputes.userId))
    .innerJoin(questions, eq(questions.id, disputes.questionId))
    .leftJoin(acceptedAnswers, eq(acceptedAnswers.questionId, disputes.questionId))
    // Les joueurs test n'entrent pas dans la file : elle sert à arbitrer de
    // vraies parties. Voir specs/admin.md#joueurs-test.
    .where(and(eq(disputes.status, 'pending'), eq(users.isTest, false)))
    .orderBy(asc(disputes.createdAt), asc(acceptedAnswers.id))

  const queue = new Map<number, PendingDispute>()

  for (const row of rows) {
    const dispute = queue.get(row.id) ?? {
      id: row.id,
      questionId: row.questionId,
      username: row.username,
      statement: row.statement,
      answerLabel: row.answerLabel,
      submittedAnswer: row.submittedAnswer,
      acceptedAnswers: [],
    }

    if (row.accepted !== null) {
      dispute.acceptedAnswers.push(row.accepted)
    }

    queue.set(row.id, dispute)
  }

  return [...queue.values()]
}

export interface SettledDispute {
  id: number
  username: string
  statement: string
  /** La réponse affichée de la question, telle qu'à l'ouverture. */
  answerLabel: string
  /** Ce que le joueur avait répondu. */
  submittedAnswer: string
  verdict: DisputeVerdict
  /** Quand l'admin a tranché, en ISO. */
  settledAt: string
}

/** Verdicts par page d'historique. */
export const DISPUTE_HISTORY_PAGE_SIZE = 20

/** Une page d'historique, et combien il y en a en tout. */
export interface DisputeHistoryPage {
  disputes: SettledDispute[]
  pageCount: number
}

/**
 * Le verdict d'une contestation tranchée. Le statut d'une ligne lue sur
 * `settledAt` ou hors `pending` n'est jamais `pending`, mais la colonne ne le
 * sait pas : c'est ici qu'on le lui dit, une fois.
 */
export function verdictOf(status: (typeof disputes.$inferSelect)['status']): DisputeVerdict {
  return status === 'accepted' ? 'accepted' : 'rejected'
}

/**
 * L'historique des arbitrages, le plus récent en tête, sous la file. Lu sur la
 * contestation seule, qui a recopié énoncé et réponse : un verdict survit à sa
 * question. Sans les réponses acceptées : une contestation acceptée a déjà la
 * sienne dedans. Paginé : `page` part de 1. Voir specs/admin.md#file-de-contestation.
 */
export async function settledDisputes(db: Database, page: number): Promise<DisputeHistoryPage> {
  // Les joueurs test n'y entrent pas plus que dans la file.
  const settled = and(ne(disputes.status, 'pending'), eq(users.isTest, false))

  const [rows, [{ total }]] = await db.batch([
    db
      .select({
        id: disputes.id,
        username: users.username,
        statement: disputes.statement,
        answerLabel: disputes.answerLabel,
        submittedAnswer: disputes.submittedAnswer,
        status: disputes.status,
        settledAt: disputes.settledAt,
      })
      .from(disputes)
      .innerJoin(users, eq(users.id, disputes.userId))
      .where(settled)
      // L'identifiant départage deux verdicts de la même seconde : une page ne
      // doit pas en reprendre un de la précédente.
      .orderBy(desc(disputes.settledAt), desc(disputes.id))
      .limit(DISPUTE_HISTORY_PAGE_SIZE)
      .offset((page - 1) * DISPUTE_HISTORY_PAGE_SIZE),
    db
      .select({ total: count() })
      .from(disputes)
      .innerJoin(users, eq(users.id, disputes.userId))
      .where(settled),
  ])

  return {
    disputes: rows.map(row => ({
      id: row.id,
      username: row.username,
      statement: row.statement,
      answerLabel: row.answerLabel,
      submittedAnswer: row.submittedAnswer,
      verdict: verdictOf(row.status),
      // Posé avec le statut : une contestation tranchée l'a toujours.
      settledAt: row.settledAt!.toISOString(),
    })),
    pageCount: Math.max(1, Math.ceil(total / DISPUTE_HISTORY_PAGE_SIZE)),
  }
}

/** La page d'historique demandée par l'admin, à partir de 1. */
export const disputeHistoryQuerySchema = z.object({
  // La query arrive en chaîne : la coercition est ce qui la rend comparable.
  page: z.coerce.number().int().min(1).default(1),
})

export type DisputeVerdict = 'accepted' | 'rejected'

/**
 * L'arbitrage. Rejeter clôt la contestation, sans autre effet.
 *
 * Accepter, c'est établir que le joueur avait raison : sa réponse rejoint les
 * réponses acceptées **pour tous les joueurs**, son verdict devient juste, la
 * question sort de son Pool Échecs — la garder ferait payer deux fois une erreur
 * d'arbitrage — et une vie lui revient. La progression, elle, ne bouge pas : la
 * question reste vue.
 */
export async function settleDispute(
  db: Database,
  id: number,
  verdict: DisputeVerdict,
  now: Date,
): Promise<void> {
  const [dispute] = await db.select().from(disputes).where(eq(disputes.id, id)).limit(1)

  if (!dispute) {
    throw createError({ statusCode: 404, statusMessage: 'Contestation introuvable' })
  }

  if (dispute.status !== 'pending') {
    throw createError({ statusCode: 409, statusMessage: 'Contestation déjà arbitrée' })
  }

  // Une contestation en attente part avec sa question : celle-ci l'a toujours.
  const questionId = dispute.questionId!

  // L'arbitrage et le contestataire partent dans le même lot : ils ne dépendent
  // pas l'un de l'autre, et la base est distante. Le joueur se lit quel que soit
  // le verdict — c'est lui qui porte son palmarès, et l'écriture du succès a
  // besoin de le connaître.
  const [, [player]] = await db.batch([
    db
      .update(disputes)
      .set({ status: verdict, settledAt: now })
      .where(eq(disputes.id, id)),
    db.select().from(users).where(eq(users.id, dispute.userId)).limit(1),
  ])

  // Le succès va au joueur qui a contesté, jamais à l'admin qui arbitre. Il
  // n'est pas là : son toast attend son retour au camp.
  await unlock(
    db,
    player,
    [verdict === 'accepted' ? 'DISPUTE_ACCEPTED' : 'DISPUTE_REJECTED'],
    now,
    { announced: false },
  )

  if (verdict === 'rejected') {
    return
  }

  await db.batch([
    // Pour tous les joueurs : ce que l'admin vient de reconnaître ne peut pas
    // rester faux pour le suivant.
    db.insert(acceptedAnswers).values({
      questionId,
      text: dispute.submittedAnswer,
    }),
    db
      .update(seenQuestions)
      .set({ correct: true, recoveryFailures: 0 })
      .where(and(
        eq(seenQuestions.userId, dispute.userId),
        eq(seenQuestions.questionId, questionId),
      )),
    // Le verdict encore à l'écran suit la correction.
    db
      .update(reservations)
      .set({ correct: true })
      .where(and(
        eq(reservations.userId, dispute.userId),
        eq(reservations.questionId, questionId),
      )),
    db.delete(missedPool).where(and(
      eq(missedPool.userId, dispute.userId),
      eq(missedPool.questionId, questionId),
    )),
    // Le rattrapage en cours, que l'attente laisse courir : la question jouée
    // devient juste, celle pas encore tirée au sort n'a plus lieu d'être.
    db
      .update(recoveryQuestions)
      .set({ correct: true })
      .where(and(
        eq(recoveryQuestions.userId, dispute.userId),
        eq(recoveryQuestions.questionId, questionId),
        isNotNull(recoveryQuestions.correct),
      )),
    db.delete(recoveryQuestions).where(and(
      eq(recoveryQuestions.userId, dispute.userId),
      eq(recoveryQuestions.questionId, questionId),
      isNull(recoveryQuestions.correct),
    )),
  ])

  // Une vie par contestation acceptée : tout de suite si le joueur en a encore,
  // sinon mise de côté pour sa prochaine tentative. Voir lives.ts.
  await grantDivineJustice(db, player)
}
