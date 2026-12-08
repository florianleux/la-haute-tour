/**
 * Le catalogue des cadeaux que l'administration offre à tous, un identifiant par
 * occasion. Partagé : le schéma en fait une énumération, l'écran les nomme sur
 * le poster. Voir server/utils/gifts.ts.
 */
export const GIFT_IDS = ['CHRISTMAS_2026'] as const

export type GiftId = typeof GIFT_IDS[number]
