import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { pocketSpells } from '../../server/db/schema'
import { CHRISTMAS_GIFT_ENDS, CHRISTMAS_GIFT_STARTS, giveChristmasGift } from '../../server/utils/gifts'
import { resetPlayer } from '../../server/utils/players'
import { markAchievementsAnnounced, markNoticesRead, unreadNotices } from '../../server/utils/notices'
import { createPlayer, createTestDatabase, loadPlayer } from '../helpers/db'
import { installNitroGlobals } from '../helpers/nitro'
import { SPELL_IDS } from '../../shared/utils/spells'
import type { Database } from '../../server/db/client'
import type { User } from '../../server/db/schema'

installNitroGlobals()

const NOW = new Date('2026-12-08T12:00:00.000Z')
const SIGNED_UP = new Date('2026-10-01T12:00:00.000Z')

describe('le cadeau de Noël', () => {
  let db: Database
  let player: User

  beforeEach(async () => {
    db = await createTestDatabase()
    player = await loadPlayer(db, await createPlayer(db, { createdAt: SIGNED_UP }))
  })

  const reload = (): Promise<User> => loadPlayer(db, player.id)

  const pocket = async (): Promise<string[]> =>
    (await db.select().from(pocketSpells).where(eq(pocketSpells.userId, player.id))).map(row => row.spell)

  it('met deux exemplaires de chaque sort en poche', async () => {
    await giveChristmasGift(db, player, NOW)

    expect((await pocket()).sort()).toEqual([...SPELL_IDS, ...SPELL_IDS].sort())
  })

  it('débloque Joyeux Noël, annoncé en toast au camp, et le dit sur le poster', async () => {
    await giveChristmasGift(db, player, NOW)

    expect(await unreadNotices(db, await reload())).toMatchObject({
      achievements: ['CHRISTMAS_2026'],
      gifts: ['CHRISTMAS_2026'],
    })
  })

  it('ne se reçoit qu une fois', async () => {
    await giveChristmasGift(db, player, NOW)
    await giveChristmasGift(db, await reload(), NOW)
    // Deux requêtes parties avec la même ligne joueur, avant le succès.
    await giveChristmasGift(db, player, NOW)

    expect(await pocket()).toHaveLength(SPELL_IDS.length * 2)
  })

  it('ne se donne plus après le 31 décembre', async () => {
    await giveChristmasGift(db, player, CHRISTMAS_GIFT_ENDS)

    expect(await pocket()).toEqual([])
    expect((await reload()).achievementsHeld).toEqual([])
  })

  // Un nouveau venu fait son apprentissage des sorts, Vitalité d'abord.
  it('ne va pas à un joueur inscrit pendant l offre', async () => {
    const newcomer = await loadPlayer(db, await createPlayer(db, { discordId: '2', createdAt: CHRISTMAS_GIFT_STARTS }))

    await giveChristmasGift(db, newcomer, NOW)

    expect(await db.select().from(pocketSpells).where(eq(pocketSpells.userId, newcomer.id))).toEqual([])
  })

  it('se redonne après une remise à zéro, avec sa nouvelle', async () => {
    await giveChristmasGift(db, player, NOW)
    await resetPlayer(db, await reload(), NOW)

    await giveChristmasGift(db, await reload(), NOW)

    expect(await pocket()).toHaveLength(SPELL_IDS.length * 2)
    expect(await unreadNotices(db, await reload())).toMatchObject({ gifts: ['CHRISTMAS_2026'] })
  })

  it('quitte le poster une fois lu, et le toast une fois joué', async () => {
    await giveChristmasGift(db, player, NOW)

    await markNoticesRead(db, await reload(), { disputes: [], spells: [], gifts: ['CHRISTMAS_2026'] }, NOW)
    await markAchievementsAnnounced(db, await reload(), ['CHRISTMAS_2026'], NOW)

    expect(await unreadNotices(db, await reload())).toMatchObject({ achievements: [], gifts: [] })
  })
})
