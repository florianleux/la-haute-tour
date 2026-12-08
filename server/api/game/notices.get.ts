import { useDatabase } from '~~/server/db/client'
import { giveChristmasGift } from '~~/server/utils/gifts'
import { unreadNotices } from '~~/server/utils/notices'
import type { Notices } from '~~/server/utils/notices'

/**
 * Ce qui est arrivé au joueur sans lui et qu'il n'a pas encore lu. C'est son
 * « OK » qui la date, pas l'affichage. Seule écriture : le cadeau de Noël, offert
 * au premier passage au camp, que la lecture rend aussitôt. Voir
 * specs/ecrans.md#nouvelles.
 */
export default defineEventHandler(async (event): Promise<Notices> => {
  const user = await requireAuth(event)
  const db = useDatabase()
  await giveChristmasGift(db, user, new Date())

  return unreadNotices(db, user)
})
