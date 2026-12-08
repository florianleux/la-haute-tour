import { and, eq, notExists, sql } from 'drizzle-orm'
import { gifts, pocketSpells, users } from '../db/schema'
import { SPELL_IDS } from '~~/shared/utils/spells'
import { unlockWrites } from './achievements'
import type { Database } from '../db/client'
import type { User } from '../db/schema'
import type { AchievementId } from '~~/shared/utils/achievements'
import type { GiftId } from '~~/shared/utils/gifts'
import type { SpellId } from '~~/shared/utils/spells'

/** Le cadeau de Noël et son succès portent le même nom. */
const CHRISTMAS = 'CHRISTMAS_2026' satisfies GiftId & AchievementId

/**
 * Le cadeau de Noël 2026 : deux exemplaires de chaque sort et le succès
 * « Joyeux Noël », au premier passage au camp jusqu'au 31 décembre inclus, heure
 * de Paris. Aux joueurs inscrits avant l'offre seulement : un nouveau venu fait
 * son apprentissage des sorts, Vitalité d'abord. Voir specs/ecrans.md#nouvelles.
 */
export const CHRISTMAS_GIFT_STARTS = new Date('2026-12-08T00:00:00+01:00')
export const CHRISTMAS_GIFT_ENDS = new Date('2027-01-01T00:00:00+01:00')

const CHRISTMAS_COPIES = 2

/**
 * Offre le cadeau s'il y a droit et ne l'a pas encore. Un seul lot, donc tout ou
 * rien. La ligne `gifts`, écrite en dernier, est le verrou : chaque sort n'entre
 * en poche que si elle manque encore. Deux requêtes ensemble passent l'une après
 * l'autre, et la seconde la trouve.
 *
 * Le succès déjà porté évite seulement de relire la base à chaque passage : il
 * part dans le même lot que la ligne, donc l'un ne va jamais sans l'autre.
 */
export async function giveChristmasGift(db: Database, user: User, now: Date): Promise<void> {
  if (now >= CHRISTMAS_GIFT_ENDS || user.createdAt >= CHRISTMAS_GIFT_STARTS || user.achievementsHeld.includes(CHRISTMAS)) {
    return
  }

  const notGiven = notExists(db
    .select({ one: sql`1` })
    .from(gifts)
    .where(and(eq(gifts.userId, user.id), eq(gifts.gift, CHRISTMAS))))

  const copies = SPELL_IDS.flatMap(spell => Array.from({ length: CHRISTMAS_COPIES }, () => spell))

  await db.batch([
    ...unlockWrites(db, user.id, [CHRISTMAS], now, { announced: false }),
    ...copies.map(spell => db.insert(pocketSpells).select(db
      .select({
        id: sql<number>`null`.as('id'),
        userId: users.id,
        spell: sql<SpellId>`${spell}`.as('spell'),
        obtainedAt: sql<Date>`${Math.floor(now.getTime() / 1000)}`.as('obtained_at'),
      })
      .from(users)
      .where(and(eq(users.id, user.id), notGiven)))),
    db.insert(gifts).values({ userId: user.id, gift: CHRISTMAS, givenAt: now }).onConflictDoNothing(),
  ])
}
