import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import { achievements, activeEffects, disputes, gifts, users } from '../db/schema'
import { receivedBy } from './effects'
import { verdictOf } from './disputes'
import { displayNameColumn } from './names'
import type { SQL } from 'drizzle-orm'
import type { Database } from '../db/client'
import type { User } from '../db/schema'
import type { GiftId } from '~~/shared/utils/gifts'
import type { DisputeVerdict } from './disputes'
import type { ReceivedView } from './effects'
import type { AchievementId } from '~~/shared/utils/achievements'

/**
 * Les nouvelles : ce qui est arrivé au joueur sans lui, et qu'il lit sur le
 * poster du camp. Rien n'est stocké à part : chaque source porte déjà sa date,
 * et une colonne `noticedAt` dit si le joueur l'a lue (« OK »).
 * Voir specs/ecrans.md#nouvelles.
 */

/** Une contestation tranchée que le joueur n'a pas encore lue. */
export interface DisputeNotice {
  id: number
  verdict: DisputeVerdict
  statement: string
}

/** Un sort qu'un autre joueur a lancé sur lui, et qu'il n'a pas encore lu. */
export interface SpellNotice extends ReceivedView {
  id: number
}

export interface Notices {
  disputes: DisputeNotice[]
  spells: SpellNotice[]
  /** Les cadeaux reçus, pas encore lus. Voir server/utils/gifts.ts. */
  gifts: GiftId[]
  /**
   * Les succès débloqués sans lui, dont le toast n'a pas encore été joué. Ce ne
   * sont pas des lignes du poster : l'écran les annonce en toast, comme les
   * autres. Voir specs/succes.md#affichage.
   */
  achievements: AchievementId[]
}

/** Ses contestations tranchées, pas encore lues : ce que montre le poster, et ce que « OK » peut lire. */
function unreadDisputesOf(user: User): SQL | undefined {
  return and(eq(disputes.userId, user.id), isNotNull(disputes.settledAt), isNull(disputes.noticedAt))
}

/** Les sorts lancés sur lui par un autre, pas encore lus. */
function unreadSpellsOf(user: User): SQL | undefined {
  return and(receivedBy(user.id), isNull(activeEffects.noticedAt))
}

/** Ses cadeaux, pas encore lus. */
function unreadGiftsOf(user: User): SQL | undefined {
  return and(eq(gifts.userId, user.id), isNull(gifts.noticedAt))
}

export async function unreadNotices(db: Database, user: User): Promise<Notices> {
  // Des lectures indépendantes, un seul aller-retour : la base est distante.
  const [disputeRows, spellRows, achievementRows, giftRows] = await db.batch([
    db
      // L'énoncé recopié : un verdict se lit même si la question a été supprimée.
      .select({ id: disputes.id, verdict: disputes.status, statement: disputes.statement })
      .from(disputes)
      .where(unreadDisputesOf(user))
      .orderBy(disputes.settledAt),
    db
      .select({
        id: activeEffects.id,
        spell: activeEffects.spell,
        face: activeEffects.face,
        casterName: displayNameColumn,
        castAt: activeEffects.castAt,
      })
      .from(activeEffects)
      .innerJoin(users, eq(users.id, activeEffects.casterId))
      .where(unreadSpellsOf(user))
      .orderBy(activeEffects.castAt),
    db
      .select({ id: achievements.achievement })
      .from(achievements)
      .where(and(eq(achievements.userId, user.id), isNull(achievements.announcedAt)))
      .orderBy(achievements.unlockedAt),
    db
      .select({ gift: gifts.gift })
      .from(gifts)
      .where(unreadGiftsOf(user))
      .orderBy(gifts.givenAt),
  ])

  return {
    disputes: disputeRows.map(row => ({ ...row, verdict: verdictOf(row.verdict) })),
    spells: spellRows.map(row => ({ ...row, castAt: row.castAt.toISOString() })),
    achievements: achievementRows.map(row => row.id),
    gifts: giftRows.map(row => row.gift),
  }
}

/**
 * Ce que le joueur lit, par identifiant : une nouvelle (« OK »), ou toutes celles
 * que le poster montrait (« Tout marquer lu »). Jamais « tout ce qui est en
 * base » : ce qui est tombé entre l'affichage et le clic n'a pas été vu.
 */
export interface NoticeRead {
  disputes: number[]
  spells: number[]
  gifts: GiftId[]
}

/**
 * Date la lecture. Chaque écriture est bornée à ses nouvelles non lues : un
 * identifiant qui n'est pas à lui ne touche rien, sans erreur — il n'y avait
 * rien à lire.
 */
export async function markNoticesRead(db: Database, user: User, read: NoticeRead, now: Date): Promise<void> {
  await db.batch([
    db.update(disputes).set({ noticedAt: now }).where(and(unreadDisputesOf(user), inArray(disputes.id, read.disputes))),
    db.update(activeEffects).set({ noticedAt: now }).where(and(unreadSpellsOf(user), inArray(activeEffects.id, read.spells))),
    db.update(gifts).set({ noticedAt: now }).where(and(unreadGiftsOf(user), inArray(gifts.gift, read.gifts))),
  ])
}

/**
 * Les toasts de ces succès débloqués sans lui ont été joués : ils ne reviennent
 * plus. Ceux-là seulement : un succès débloqué depuis attend encore le sien.
 */
export async function markAchievementsAnnounced(db: Database, user: User, ids: AchievementId[], now: Date): Promise<void> {
  await db
    .update(achievements)
    .set({ announcedAt: now })
    .where(and(eq(achievements.userId, user.id), isNull(achievements.announcedAt), inArray(achievements.achievement, ids)))
}
