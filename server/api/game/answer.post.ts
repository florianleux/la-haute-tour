import { z } from 'zod'
import { ANSWER_MAX_LENGTH } from '~~/shared/utils/answers'
import { useDatabase } from '~~/server/db/client'
import { submitAnswer } from '~~/server/utils/game'
import type { GameState } from '~~/server/utils/game'

// An empty answer is a legitimate submission — the timer running out, or the page
// being left — and it is simply wrong. See specs/validation.md. Trimmed at the
// boundary: an answer made of spaces is an empty one for everything downstream,
// disputes and achievements included.
const bodySchema = z.object({
  answer: z.string().trim().max(ANSWER_MAX_LENGTH),
  /**
   * Qui envoie : le joueur, ou son départ de la page. Le client le dit ; le
   * serveur l'enregistre, sans sanction supplémentaire.
   * Voir specs/anti-triche.md#perte-de-focus.
   */
  source: z.enum(['player', 'focusLoss']).optional(),
  /** Le tour du duel que le joueur avait sous les yeux. Voir specs/boss-etage2-elements.md. */
  turn: z.number().int().nonnegative().optional(),
})

export default defineEventHandler(async (event): Promise<GameState> => {
  const user = await requireAuth(event)
  const { answer, source, turn } = await readValidatedBody(event, bodySchema.parse)

  return submitAnswer(useDatabase(), user, answer, new Date(), source, turn)
})
