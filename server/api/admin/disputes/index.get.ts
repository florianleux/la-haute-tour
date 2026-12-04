import { useDatabase } from '~~/server/db/client'
import { pendingDisputes, settledDisputes } from '~~/server/utils/disputes'
import type { PendingDispute, SettledDispute } from '~~/server/utils/disputes'

export interface AdminDisputesResponse {
  disputes: PendingDispute[]
  /** Les derniers verdicts rendus, le plus récent en tête. */
  history: SettledDispute[]
}

/** La file d'arbitrage, visible dès la connexion de l'admin, et l'historique dessous. Voir specs/admin.md. */
export default defineEventHandler(async (event): Promise<AdminDisputesResponse> => {
  await requireAdmin(event)

  const db = useDatabase()
  const [disputes, history] = await Promise.all([pendingDisputes(db), settledDisputes(db)])

  return { disputes, history }
})
