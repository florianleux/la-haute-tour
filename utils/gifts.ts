import type { GiftId } from '~~/shared/utils/gifts'

/** Ce qu'un cadeau dit sur le poster du camp. Voir specs/ecrans.md#nouvelles. */
const LABELS: Record<GiftId, string> = {
  CHRISTMAS_2026: 'Joyeux Noël ! Deux exemplaires de chaque sort t\'attendent dans ton Grimoire.',
}

export function giftLabel(gift: GiftId): string {
  return LABELS[gift]
}
