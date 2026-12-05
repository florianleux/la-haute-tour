import { SERVER_TIME_HEADER } from '~~/shared/utils/time'

/**
 * L'écart, en ms, entre l'horloge du serveur et celle du navigateur.
 *
 * Les échéances viennent du serveur et le chrono les compare à l'heure du
 * navigateur. Un PC qui retarde enverrait la réponse à zéro après l'échéance, et
 * le serveur la jugerait hors délai quel que soit son contenu.
 * Voir specs/anti-triche.md#timer.
 *
 * Une valeur pour tout le navigateur : c'est l'écart entre deux horloges, pas un
 * état de partie. Jamais écrite côté serveur, où un module sert toutes les
 * requêtes à la fois (voir serverClockHooks).
 */
let offsetMs = 0

/** L'heure du serveur, lue sur l'horloge du navigateur. */
export function serverNow(clientNow: number): number {
  return clientNow + offsetMs
}

/**
 * Mesure l'écart sur un aller-retour. L'en-tête est posé entre l'envoi et la
 * réception : le milieu des deux est la meilleure estimation de l'instant où il
 * l'a été.
 */
export function recordServerTime(serverTime: number, sentAt: number, receivedAt: number): void {
  offsetMs = serverTime - (sentAt + receivedAt) / 2
}

export interface ServerClockHooks {
  onRequest: () => void
  onResponse: (context: { response: { headers: Headers } }) => void
}

/** Les crochets d'un `$fetch` qui recale l'horloge à chaque réponse de l'API. */
export function serverClockHooks(): ServerClockHooks {
  let sentAt = 0

  return {
    onRequest: () => {
      sentAt = Date.now()
    },
    onResponse: ({ response }) => {
      const serverTime = Number(response.headers.get(SERVER_TIME_HEADER))

      if (import.meta.client && serverTime > 0) {
        recordServerTime(serverTime, sentAt, Date.now())
      }
    },
  }
}
