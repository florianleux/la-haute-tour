import { useClockTick } from './useClockTick'
import { useGameState } from './useGameState'
import { usePlay } from './usePlay'
import { formatCountdown } from '../utils/date'
import { isCooldown, isDoorLocked, runningTimer } from '../utils/phase'
import { serverNow } from '../utils/serverClock'
import type { Ref } from 'vue'
import type { AnswerSource } from '~~/server/utils/mechanics'
import type { GameState } from '~~/server/utils/game'

export interface QuestionRun {
  /** L'état de jeu tel que le serveur l'a rendu. La page ne fait que l'afficher. */
  state: Ref<GameState | null>
  /** L'horloge du chrono, en millisecondes : la question d'essai bat sur la même. */
  now: Ref<number>
  /** Ce que le joueur a tapé, conservé tant que la réponse n'est pas partie. */
  typed: Ref<string>
  /** Secondes restantes sur la question ou l'épreuve de boss en cours, null sinon. */
  secondsLeft: Ref<number | null>
  /** Temps restant avant la reprise, tel qu'on le lit sur l'écran d'attente. */
  cooldownRemaining: Ref<string>
  /** Envoie la réponse saisie. */
  submit: () => Promise<void>
  /** Passe à la suite : commencer, question suivante, démarrer un rattrapage. */
  advance: () => Promise<void>
  /** L'admin passe son attente. Sans effet pour un joueur non admin. */
  skipCooldown: () => Promise<void>
  /** Ouvre le coffre d'une question loot réussie. */
  openChest: () => Promise<void>
  /** « Utiliser la clé » : pose la clé du joueur sur la porte du boss. */
  placeKey: () => Promise<void>
  /** « Ouvrir » : la porte du boss, retenue côté serveur. */
  openDoor: () => Promise<void>
  /** « Redescendre » : de la porte verrouillée au camp, retenu côté serveur. */
  descendToCamp: () => Promise<void>
  /** « Remonter » : du camp à la porte déverrouillée, retenu côté serveur. */
  climbToDoor: () => Promise<void>
  /** « Entrer » : ouvre le combat de boss. */
  enterBoss: () => Promise<void>
  /** Cueille le Champignon appétissant du décor du camp. */
  pickMushroom: () => Promise<void>
  pending: Ref<boolean>
  /** Une action a échoué. */
  actionFailed: Ref<boolean>
  /** L'état n'a pas pu être lu. */
  readFailed: Ref<boolean>
  /** Une relecture est en cours. */
  loading: Ref<boolean>
  /** Relit l'état servi : après une écriture qui ne le renvoie pas, comme une leçon datée. */
  refresh: () => Promise<void>
}

export interface QuestionRunOptions {
  /**
   * Horloge, en millisecondes. Fournie par un test pour piloter le temps ;
   * sinon la page en démarre une, côté client seulement.
   */
  now?: Ref<number>
  /**
   * La page est-elle sous les yeux du joueur ? Fournie par un test ; sinon la
   * page écoute la fenêtre, côté client seulement.
   */
  visible?: Ref<boolean>
}

/** Cadence du décompte affiché : assez fine pour que la seconde ne saute pas. */
const TICK_MS = 250

/** Combien de fois l'envoi au chrono part, au plus, quand le réseau le refuse. */
const AUTO_SUBMIT_ATTEMPTS = 3

/** Cadence de relecture de la porte verrouillée. Voir specs/boss.md#attendre-au-camp. */
export const DOOR_READ_MS = 30_000

/**
 * Ce qu'il faut pour jouer une question : le décompte, l'envoi, le passage à la
 * suite, et les deux règles de temps qui vont avec — envoyer ce qui est saisi
 * quand le chrono tombe à zéro, relire l'état quand l'attente s'achève.
 *
 * Le chrono n'est qu'un rendu de l'échéance fixée par le serveur : l'arbitrage
 * reste serveur, le trafiquer ne gagne rien. Voir specs/anti-triche.md.
 */
export async function useQuestionRun(options: QuestionRunOptions = {}): Promise<QuestionRun> {
  // Tout ce qui exige le contexte de l'appelant se prend avant le premier await :
  // après, ni la portée réactive ni l'instance Nuxt ne sont plus les siennes.
  // Un composable Nuxt appelé après l'await lève « called outside of setup ».
  const owner = getCurrentScope()
  const { next, answer, skipCooldown, openChest, placeKey, openDoor, descendToCamp, climbToDoor, enterBoss, pickMushroom, failed: actionFailed, pending } = usePlay()
  const now = options.now ?? useClockTick(TICK_MS)

  const { state, failed: readFailed, loading, refresh } = await useGameState()

  const typed = ref('')
  const visible = options.visible ?? ref(true)

  const secondsLeft = computed<number | null>(() => {
    // Retenu par la leçon de Michel : il s'affiche plein, sans courir.
    const held = state.value?.question?.lootLesson
    if (held) {
      return held.timerMs / 1000
    }

    const deadline = runningTimer(state.value)?.expiresAt
    if (!deadline) {
      return null
    }

    return Math.max(0, Math.ceil((new Date(deadline).getTime() - serverNow(now.value)) / 1000))
  })

  const cooldownRemaining = computed(
    () => formatCountdown(state.value?.cooldownUntil ?? '', serverNow(now.value)),
  )

  const cooldownOver = computed(() => {
    const deadline = state.value?.cooldownUntil
    return isCooldown(state.value)
      && deadline !== null
      && deadline !== undefined
      && serverNow(now.value) >= new Date(deadline).getTime()
  })

  async function send(source: AnswerSource): Promise<void> {
    await answer(typed.value, source)

    // Le champ n'est vidé qu'une fois la réponse partie : un envoi refusé
    // effacerait ce que le joueur avait tapé.
    if (!actionFailed.value) {
      typed.value = ''
    }
  }

  /**
   * L'envoi du joueur. Le départ de la page a le sien, plus bas. Une réponse
   * déjà en vol ne repart pas : Entrée pressée deux fois pendant l'animation de
   * jugement (usePlay) enverrait sinon un second POST.
   */
  async function submit(): Promise<void> {
    if (!pending.value) {
      await send('player')
    }
  }

  async function advance(): Promise<void> {
    typed.value = ''
    await next()
  }

  /** Les effets, créés dans la portée de l'appelant pour être libérés avec elle. */
  function watchTheClock(): void {
    // À zéro, on envoie ce qui est saisi, et le serveur le juge sur son
    // contenu : sa marge de latence couvre le trajet. Sans ça l'écran resterait
    // figé sur une question morte — y compris à l'arrivée sur une question déjà
    // expirée, d'où l'immediate. Voir specs/anti-triche.md#timer.
    //
    // Une fois par question servie, et non « tant que pending est faux » : le
    // watcher n'attend pas l'envoi, donc plusieurs passages pourraient le
    // franchir avant que la première réponse soit partie. Un envoi refusé par le
    // réseau repart au battement suivant, dans la limite de AUTO_SUBMIT_ATTEMPTS :
    // sinon la relecture d'après la marge fermerait la question sur une réponse
    // vide, et le texte saisi serait perdu.
    let autoSubmitted: string | null = null
    let attempts = 0
    // Qui a envoyé la première fois : une relance garde la perte de focus pour ce qu'elle est.
    let firstSource: AnswerSource = 'player'

    /** Envoie ce qui est saisi, une fois pour la question servie — plus, si l'envoi échoue. */
    function sendOnce(source: AnswerSource): void {
      const served = runningTimer(state.value)?.id
      // Déjà partie au clic : le chrono qui tombe à zéro pendant l'animation de
      // jugement ne la renvoie pas.
      if (!served || pending.value) {
        return
      }

      if (autoSubmitted !== served) {
        autoSubmitted = served
        attempts = 0
        firstSource = source
      }
      else if (!actionFailed.value || attempts >= AUTO_SUBMIT_ATTEMPTS) {
        return
      }

      attempts += 1
      send(firstSource)
    }

    // Le battement aussi, pas seulement le passage à zéro : c'est lui qui relance
    // un envoi refusé, le décompte restant à zéro.
    watch([secondsLeft, now], ([left]) => {
      if (left === 0) {
        sendOnce('player')
      }
    }, { immediate: true })

    // La détection ne tourne que pendant qu'un timer tourne : jamais sur un
    // verdict, pendant l'attente, ou sur l'accueil.
    // Voir specs/anti-triche.md#perte-de-focus.
    const leftAt = ref<number | null>(null)

    watch([visible, () => runningTimer(state.value)?.id], ([seen, served]) => {
      leftAt.value = seen || !served ? null : now.value
    })

    // Passé la tolérance, la réponse part en l'état. En deçà, il ne s'est rien
    // passé : un alt-tab rattrapé n'est pas de la triche.
    watch([now, leftAt], () => {
      const since = leftAt.value
      const grace = runningTimer(state.value)?.focusGraceMs

      if (since === null || grace === undefined || now.value - since < grace) {
        return
      }

      leftAt.value = null
      sendOnce('focusLoss')
    })

    // L'attente qui s'achève pendant que la page est ouverte : on relit l'état
    // plutôt que de laisser le joueur devant un décompte à zéro.
    watch(cooldownOver, (over) => {
      if (over) {
        refresh()
      }
    })

    // La porte verrouillée, devant elle ou au camp : la clé d'un coéquipier ne
    // se voit qu'en relisant l'état. Pas sans les yeux du joueur — à son retour,
    // la relecture due part aussitôt —, ni pendant un coup en vol, qui rend
    // l'état lui-même.
    let doorReadAt = now.value

    watch([now, visible], () => {
      if (!isDoorLocked(state.value)) {
        doorReadAt = now.value
        return
      }

      if (visible.value && !pending.value && now.value - doorReadAt >= DOOR_READ_MS) {
        doorReadAt = now.value
        refresh()
      }
    })

    watchTheWindow()
  }

  /** La fenêtre elle-même, quand personne ne pilote la visibilité à sa place. */
  function watchTheWindow(): void {
    if (options.visible || !import.meta.client) {
      return
    }

    const leave = (): void => {
      visible.value = false
    }
    const comeBack = (): void => {
      visible.value = document.visibilityState === 'visible'
    }

    window.addEventListener('blur', leave)
    window.addEventListener('focus', comeBack)
    document.addEventListener('visibilitychange', comeBack)

    onScopeDispose(() => {
      window.removeEventListener('blur', leave)
      window.removeEventListener('focus', comeBack)
      document.removeEventListener('visibilitychange', comeBack)
    })
  }

  if (!owner) {
    watchTheClock()
  }
  else if (owner.active) {
    owner.run(watchTheClock)
  }
  // Portée déjà arrêtée : l'appelant a disparu pendant la lecture de l'état,
  // brancher des effets sur rien ne ferait que les laisser traîner.

  return {
    state,
    now,
    typed,
    secondsLeft,
    cooldownRemaining,
    submit,
    advance,
    skipCooldown,
    openChest,
    placeKey,
    openDoor,
    descendToCamp,
    climbToDoor,
    enterBoss,
    pickMushroom,
    pending,
    actionFailed,
    readFailed,
    loading,
    refresh,
  }
}
