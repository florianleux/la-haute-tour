import { SERVER_TIME_HEADER } from '~~/shared/utils/time'

/**
 * L'heure du serveur sur chaque réponse. Les échéances sont les siennes : l'écran
 * compte le chrono à cette heure-là, pas à celle du PC du joueur, qui peut
 * retarder. Voir utils/serverClock.ts.
 */
export default defineEventHandler((event): void => {
  setResponseHeader(event, SERVER_TIME_HEADER, String(Date.now()))
})
