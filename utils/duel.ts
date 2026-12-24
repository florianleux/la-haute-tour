import type { DuelView, SaidElement } from '~~/server/utils/duel'

/** La couleur d'un élément dit, par qui l'a dit : la liste et le tableau la partagent. */
export const SAID_INK: Record<SaidElement['by'], string> = {
  player: 'border-cyan-200/60 bg-cyan-200 text-cyan-950',
  boss: 'border-amber-300/60 bg-amber-300 text-amber-950',
}

/**
 * Le boss réfléchit encore : son élément est déjà servi, mais le tour du joueur
 * n'a pas commencé. Se lit sur le chrono, qui compte sa réflexion en plus du
 * temps du joueur.
 */
export function bossThinks({ bossElement, expiresAt, timerMs }: DuelView, secondsLeft: number | null): boolean {
  return expiresAt !== null && bossElement !== null && secondsLeft !== null && secondsLeft > timerMs / 1000
}

/** Pourquoi la manche s'est arrêtée, dit au joueur. */
export function roundEndLine({ reason, submittedAnswer }: NonNullable<DuelView['end']>): string {
  switch (reason) {
    case 'bossStalled':
      return 'Le boss ne trouve plus rien à répondre.'
    case 'timeout':
      return 'Tu n\'as rien trouvé à temps.'
    case 'repeated':
      return `« ${submittedAnswer} » a déjà été dit.`
    case 'unknown':
      return submittedAnswer.trim() ? `« ${submittedAnswer} » n'est pas un élément chimique.` : 'Tu n\'as rien répondu.'
  }
}
