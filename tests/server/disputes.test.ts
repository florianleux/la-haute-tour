import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  acceptedAnswers,
  disputes,
  missedPool,
  questions,
  recoveryQuestions,
  seenQuestions,
  users,
} from '../../server/db/schema'
import {
  disputableErrors,
  openDispute,
  pendingDisputes,
  settleDispute,
  settledDisputes,
} from '../../server/utils/disputes'
import { readGameState, serveNextQuestion, submitAnswer } from '../../server/utils/game'
import { unreadNotices } from '../../server/utils/notices'
import { removeQuestion } from '../../server/utils/questions'
import { rulesForFloor } from '../../server/utils/rules'
import { createPlayer, createQuestion, createTestDatabase, loadPlayer } from '../helpers/db'
import { installNitroGlobals } from '../helpers/nitro'
import type { Database } from '../../server/db/client'
import type { User } from '../../server/db/schema'

// Les utils de contestation refusent avec createError, comme un handler.
installNitroGlobals()

const NOW = new Date('2026-09-03T12:00:00.000Z')
const rules = rulesForFloor(1)

describe('contestation', () => {
  let db: Database
  let player: User

  beforeEach(async () => {
    db = await createTestDatabase()
    const id = await createPlayer(db)
    player = await loadPlayer(db, id)
  })

  const reload = (): Promise<User> => loadPlayer(db, player.id)

  /** Joue une question d'ascension et répond ce qu'on lui dit. */
  async function play(answer: string, at: Date = NOW): Promise<string> {
    const served = await serveNextQuestion(db, await reload(), at)
    await submitAnswer(db, await reload(), answer, new Date(at.getTime() + 1_000))

    return served.question?.id ?? ''
  }

  describe('ce qui est contestable', () => {
    beforeEach(async () => {
      // Les deux questions acceptent la même réponse : le tirage est au hasard,
      // le test ne doit pas l'être.
      await createQuestion(db, { statement: 'Capitale de la Gironde ?', accepted: ['Bordeaux'] })
      await createQuestion(db, { statement: 'Autre ?', accepted: ['Bordeaux'] })
    })

    // L'identifiant seul : le rattrapage tire dans ces erreurs-là, leurs
    // réponses ne sortent pas d'ici. Voir server/utils/disputes.ts.
    it('rend les erreurs de la tentative, sans leur énoncé ni leur réponse', async () => {
      const questionId = await play('Toulouse')

      const errors = await disputableErrors(db, await reload())

      expect(errors).toEqual([{ questionId }])
    })

    it('ne rend jamais une bonne réponse', async () => {
      await play('Bordeaux')

      expect(await disputableErrors(db, await reload())).toEqual([])
    })

    it('ne rend jamais une réponse vide : l accepter validerait le vide pour tous', async () => {
      await play('')

      expect(await disputableErrors(db, await reload())).toEqual([])
    })

    it('ne rend plus une question déjà contestée', async () => {
      const questionId = await play('Toulouse')
      await openDispute(db, await reload(), questionId, NOW)

      expect(await disputableErrors(db, await reload())).toEqual([])
    })

    it('garde les erreurs des tentatives précédentes tant qu elles sont au pool', async () => {
      const questionId = await play('Toulouse')
      // Une reprise commence une tentative : l'erreur reste au pool et donc
      // contestable — c'est la fusion des écrans qui le veut.
      await db
        .update(users)
        .set({ attemptStartedAt: new Date(NOW.getTime() + 60_000) })
        .where(eq(users.id, player.id))

      expect(await disputableErrors(db, await reload())).toMatchObject([{ questionId }])
    })
  })

  describe('après un étage franchi', () => {
    it('garde contestable une erreur encore au pool', async () => {
      await createQuestion(db, { statement: 'Capitale de la Gironde ?', accepted: ['Bordeaux'] })
      const questionId = await play('Toulouse')
      await db.update(users).set({ currentFloor: 2 }).where(eq(users.id, player.id))

      expect(await disputableErrors(db, await reload())).toMatchObject([{ questionId }])
    })
  })

  describe('ouverture', () => {
    beforeEach(async () => {
      // Les deux questions acceptent la même réponse : le tirage est au hasard,
      // le test ne doit pas l'être.
      await createQuestion(db, { statement: 'Capitale de la Gironde ?', accepted: ['Bordeaux'] })
      await createQuestion(db, { statement: 'Autre ?', accepted: ['Bordeaux'] })
    })

    it('ouvre une contestation en attente', async () => {
      const questionId = await play('Toulouse')

      await openDispute(db, await reload(), questionId, NOW)

      expect(await db.select().from(disputes)).toMatchObject([
        { userId: player.id, questionId, status: 'pending' },
      ])
    })

    it('refuse une deuxième contestation sur la même question', async () => {
      const questionId = await play('Toulouse')
      await openDispute(db, await reload(), questionId, NOW)

      await expect(openDispute(db, await reload(), questionId, NOW)).rejects.toThrow()
      expect(await db.select().from(disputes)).toHaveLength(1)
    })

    it('refuse une réponse vide', async () => {
      const questionId = await play('')

      await expect(openDispute(db, await reload(), questionId, NOW)).rejects.toThrow()
      expect(await db.select().from(disputes)).toHaveLength(0)
    })
  })

  describe('file admin', () => {
    it('montre la réponse du joueur face aux réponses acceptées', async () => {
      await createQuestion(db, {
        statement: 'Capitale de la Gironde ?',
        answerLabel: 'BORDEAUX',
        accepted: ['Bordeaux', 'bordeaux (33)'],
      })
      const questionId = await play('Toulouse')
      await openDispute(db, await reload(), questionId, NOW)

      expect(await pendingDisputes(db)).toMatchObject([{
        questionId,
        username: 'gandalf',
        statement: 'Capitale de la Gironde ?',
        submittedAnswer: 'Toulouse',
        acceptedAnswers: ['Bordeaux', 'bordeaux (33)'],
      }])
    })

    it('ne montre que les contestations en attente', async () => {
      await createQuestion(db, { accepted: ['Bordeaux'] })
      const questionId = await play('Toulouse')
      await openDispute(db, await reload(), questionId, NOW)
      const [dispute] = await db.select().from(disputes)

      await settleDispute(db, dispute.id, 'rejected', NOW)

      expect(await pendingDisputes(db)).toEqual([])
    })
  })

  describe('historique admin', () => {
    it('montre les verdicts rendus, le plus récent en tête, sans ceux en attente', async () => {
      for (const statement of ['Une ?', 'Deux ?', 'Trois ?']) {
        await createQuestion(db, { statement, accepted: ['Bordeaux'] })
      }
      const first = await play('Toulouse')
      const second = await play('Lyon')
      const third = await play('Nantes')
      for (const questionId of [first, second, third]) {
        await openDispute(db, await reload(), questionId, NOW)
      }
      const opened = await db.select().from(disputes)
      const idOf = (questionId: string): number => opened.find(row => row.questionId === questionId)!.id
      const later = new Date(NOW.getTime() + 60_000)

      await settleDispute(db, idOf(first), 'rejected', NOW)
      await settleDispute(db, idOf(second), 'accepted', later)

      expect(await settledDisputes(db, 1)).toEqual({ pageCount: 1, disputes: [
        { id: idOf(second), username: 'gandalf', statement: expect.any(String), answerLabel: expect.any(String), submittedAnswer: 'Lyon', verdict: 'accepted', settledAt: later.toISOString() },
        { id: idOf(first), username: 'gandalf', statement: expect.any(String), answerLabel: expect.any(String), submittedAnswer: 'Toulouse', verdict: 'rejected', settledAt: NOW.toISOString() },
      ] })
    })

    it('se lit par pages de vingt', async () => {
      const at = (minute: number): Date => new Date(NOW.getTime() + minute * 60_000)
      for (let i = 0; i < 21; i++) {
        const questionId = await createQuestion(db, { statement: `Question ${i} ?` })
        await db.insert(disputes).values({
          userId: player.id,
          questionId,
          statement: `Question ${i} ?`,
          answerLabel: 'BORDEAUX',
          submittedAnswer: 'Toulouse',
          status: 'rejected',
          settledAt: at(i),
        })
      }

      const first = await settledDisputes(db, 1)
      const second = await settledDisputes(db, 2)

      expect(first.pageCount).toBe(2)
      expect(first.disputes).toHaveLength(20)
      expect(first.disputes[0].statement).toBe('Question 20 ?')
      expect(second.disputes.map(dispute => dispute.statement)).toEqual(['Question 0 ?'])
    })
  })

  describe('question supprimée', () => {
    it('garde le verdict rendu, énoncé et réponses compris, à l historique comme sur le poster', async () => {
      await createQuestion(db, { statement: 'Capitale de la Gironde ?', answerLabel: 'BORDEAUX', accepted: ['Bordeaux'] })
      await createQuestion(db, { statement: 'Autre ?', answerLabel: 'BORDEAUX', accepted: ['Bordeaux'] })
      const questionId = await play('Toulouse')
      await openDispute(db, await reload(), questionId, NOW)
      const [dispute] = await db.select().from(disputes)
      await settleDispute(db, dispute.id, 'rejected', NOW)
      const statement = dispute.statement

      await removeQuestion(db, questionId)

      expect(await db.select().from(disputes)).toMatchObject([{ id: dispute.id, questionId: null, submittedAnswer: 'Toulouse' }])
      expect((await settledDisputes(db, 1)).disputes).toMatchObject([{ id: dispute.id, statement, answerLabel: 'BORDEAUX', submittedAnswer: 'Toulouse', verdict: 'rejected' }])
      expect((await unreadNotices(db, await reload())).disputes).toMatchObject([{ id: dispute.id, statement, verdict: 'rejected' }])
    })

    it('emporte la contestation encore en attente', async () => {
      await createQuestion(db, { accepted: ['Bordeaux'] })
      await createQuestion(db, { accepted: ['Bordeaux'] })
      const questionId = await play('Toulouse')
      await openDispute(db, await reload(), questionId, NOW)

      await removeQuestion(db, questionId)

      expect(await db.select().from(disputes)).toEqual([])
    })

    it('laisse contestables les autres erreurs du joueur', async () => {
      for (const statement of ['Une ?', 'Deux ?', 'Trois ?']) {
        await createQuestion(db, { statement, accepted: ['Bordeaux'] })
      }
      const gone = await play('Toulouse')
      const kept = await play('Lyon')
      await openDispute(db, await reload(), gone, NOW)
      const [dispute] = await db.select().from(disputes)
      await settleDispute(db, dispute.id, 'rejected', NOW)
      await removeQuestion(db, gone)

      expect(await disputableErrors(db, await reload())).toEqual([{ questionId: kept }])
    })
  })

  describe('arbitrage', () => {
    let questionId: string

    beforeEach(async () => {
      await createQuestion(db, {
        statement: 'Capitale de la Gironde ?',
        answerLabel: 'BORDEAUX',
        accepted: ['Bordeaux'],
      })
      await createQuestion(db, { statement: 'Autre ?', accepted: ['Bordeaux'] })
      questionId = await play('Bordo-sur-Garonne')
      await openDispute(db, await reload(), questionId, NOW)
    })

    async function settle(verdict: 'accepted' | 'rejected', at: Date = NOW): Promise<void> {
      const [dispute] = await db.select().from(disputes)
      await settleDispute(db, dispute.id, verdict, at)
    }

    it('accepter ajoute la réponse aux réponses acceptées, pour tous les joueurs', async () => {
      await settle('accepted')

      const accepted = await db
        .select()
        .from(acceptedAnswers)
        .where(eq(acceptedAnswers.questionId, questionId))
      expect(accepted.map(row => row.text)).toContain('Bordo-sur-Garonne')
    })

    it('accepter efface les échecs de rattrapage : la question n est plus une Sangsue', async () => {
      await db.update(seenQuestions).set({ recoveryFailures: 4 }).where(eq(seenQuestions.questionId, questionId))

      await settle('accepted')

      const [seen] = await db.select().from(seenQuestions).where(eq(seenQuestions.questionId, questionId))
      expect(seen.recoveryFailures).toBe(0)
    })

    it('refuser laisse les échecs de rattrapage', async () => {
      await db.update(seenQuestions).set({ recoveryFailures: 4 }).where(eq(seenQuestions.questionId, questionId))

      await settle('rejected')

      const [seen] = await db.select().from(seenQuestions).where(eq(seenQuestions.questionId, questionId))
      expect(seen.recoveryFailures).toBe(4)
    })

    it('accepter corrige le verdict du joueur et sort la question du Pool Échecs', async () => {
      await settle('accepted')

      const [seen] = await db
        .select()
        .from(seenQuestions)
        .where(eq(seenQuestions.questionId, questionId))
      expect(seen.correct).toBe(true)
      expect(await db.select().from(missedPool)).toHaveLength(0)

      // Le verdict encore à l'écran suit la correction.
      const state = await readGameState(db, await reload(), NOW)
      expect(state.verdict).toMatchObject({ correct: true })
    })

    it('accepter rend une vie, sans plafond', async () => {
      // Le joueur a déjà retrouvé ses vies pleines : la réparation passe outre.
      await db.update(users).set({ lives: rules.lives }).where(eq(users.id, player.id))

      await settle('accepted')

      expect((await reload()).lives).toBe(rules.lives + 1)
      expect((await reload()).divineHearts).toBe(1)
    })

    it('rejeter clôt la contestation sans aucun effet', async () => {
      await settle('rejected')

      const [seen] = await db
        .select()
        .from(seenQuestions)
        .where(eq(seenQuestions.questionId, questionId))
      expect(seen.correct).toBe(false)
      expect((await reload()).lives).toBe(rules.lives - 1)
      expect(await db.select().from(missedPool)).toHaveLength(1)
      expect(await db.select().from(disputes)).toMatchObject([{ status: 'rejected' }])
    })

    it('ne s arbitre pas deux fois', async () => {
      await settle('accepted')

      await expect(settle('accepted')).rejects.toThrow()
      const accepted = await db
        .select()
        .from(acceptedAnswers)
        .where(eq(acceptedAnswers.questionId, questionId))
      expect(accepted.filter(row => row.text === 'Bordo-sur-Garonne')).toHaveLength(1)
    })
  })

  describe('arbitrage pendant l attente', () => {
    beforeEach(async () => {
      for (let i = 0; i < 4; i++) {
        await createQuestion(db, { statement: `Question ${i} ?`, accepted: [`reponse ${i}`] })
      }
    })

    /** Perd les trois vies, la dernière sur une réponse contestée. */
    async function loseEverything(): Promise<string> {
      await play('nawak')
      await play('nawak')

      return play('presque bon')
    }

    it('laisse l attente courir et met la vie de côté', async () => {
      const questionId = await loseEverything()
      await openDispute(db, await reload(), questionId, NOW)
      const [dispute] = await db.select().from(disputes)

      await settleDispute(db, dispute.id, 'accepted', NOW)

      const waiting = await reload()
      expect(waiting.lives).toBe(0)
      expect(waiting.divineJustice).toBe(1)
      expect(waiting.cooldownUntil).not.toBeNull()
    })

    it('garde le rattrapage en cours : la question jouée devient juste, les autres restent', async () => {
      const questionId = await loseEverything()
      await openDispute(db, await reload(), questionId, NOW)
      const [dispute] = await db.select().from(disputes)
      const other = (await db.select().from(questions)).find(question => question.id !== questionId)!
      await db.insert(recoveryQuestions).values([
        { userId: player.id, questionId, position: 0, correct: false },
        { userId: player.id, questionId: other.id, position: 1, correct: null },
      ])

      await settleDispute(db, dispute.id, 'accepted', NOW)

      const rows = await db.select().from(recoveryQuestions).orderBy(recoveryQuestions.position)
      expect(rows.map(row => row.correct)).toEqual([true, null])
    })

    it('retire du rattrapage la question contestée pas encore servie', async () => {
      const questionId = await loseEverything()
      await openDispute(db, await reload(), questionId, NOW)
      const [dispute] = await db.select().from(disputes)
      await db.insert(recoveryQuestions).values({ userId: player.id, questionId, position: 0, correct: null })

      await settleDispute(db, dispute.id, 'accepted', NOW)

      expect(await db.select().from(recoveryQuestions)).toHaveLength(0)
    })

    it('ajoute la vie aux vies pleines de la tentative suivante', async () => {
      const questionId = await loseEverything()
      await openDispute(db, await reload(), questionId, NOW)
      const [dispute] = await db.select().from(disputes)
      await settleDispute(db, dispute.id, 'accepted', NOW)
      const { cooldownUntil } = await reload()

      // Le pool est sous le seuil du rattrapage : l'attente échue rend les vies.
      const later = new Date(cooldownUntil!.getTime() + 1000)
      await readGameState(db, await reload(), later)

      const resumed = await reload()
      expect(resumed.lives).toBe(rules.lives + 1)
      expect(resumed.divineJustice).toBe(0)
      expect(resumed.divineHearts).toBe(1)
    })
  })
})
