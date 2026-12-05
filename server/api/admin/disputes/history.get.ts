import { useDatabase } from '~~/server/db/client'
import { disputeHistoryQuerySchema, settledDisputes } from '~~/server/utils/disputes'
import type { DisputeHistoryPage } from '~~/server/utils/disputes'

/**
 * L'historique des verdicts rendus, sous la file, paginé par vingt, le plus
 * récent en tête. Admin seulement. Voir specs/admin.md#file-de-contestation.
 */
export default defineEventHandler(async (event): Promise<DisputeHistoryPage> => {
  await requireAdmin(event)

  const { page } = await getValidatedQuery(event, disputeHistoryQuerySchema.parse)

  return settledDisputes(useDatabase(), page)
})
