import type { DisputeVerdict } from '~~/server/utils/disputes'

/** Le verdict en toutes lettres, accordé à « contestation » : un seul mot pour le joueur et l'admin. */
export const VERDICT_LABELS: Record<DisputeVerdict, string> = {
  accepted: 'acceptée',
  rejected: 'refusée',
}
