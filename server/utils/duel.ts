import { isAnswerAccepted } from '../../shared/utils/answers'
import { ELEMENTS, elementOf, initialOf } from '../../shared/utils/elements'
import { isExpired } from './mechanics'
import type { ChemicalElement, RoundEnd } from '../../shared/utils/elements'
import type { FloorRules } from './rules'

/**
 * Le duel des éléments chimiques, le combat du boss de l'étage 2 : le joueur et
 * le boss citent chacun leur tour, et le premier qui cale perd la manche.
 *
 * Un module pur : ni base ni requête, et le hasard est donné par l'appelant. Le
 * banc (pages/test/boss/2/index.vue) joue donc exactement ce que joue le serveur.
 * Voir specs/boss-etage2-elements.md.
 */

/** Le duel tel que la base le tient (`boss_duels`). */
export interface Duel {
  /** La manche en cours, 0 pour la première. */
  round: number
  /** Le tour du joueur, compté sur tout le combat : il départage deux envois simultanés. */
  turn: number
  roundsWon: number
  /** Combien d'éléments cités à deux font caler le boss. Jamais montré. */
  stallAt: number
  /** Les numéros cités dans la manche, dans l'ordre : le joueur ouvre, donc les siens sont aux rangs pairs. */
  said: number[]
  /** La fin du tour du joueur, réflexion du boss comprise. Null manche finie. */
  expiresAt: Date | null
  roundEnd: RoundEnd | null
  /** Ce que le joueur a tapé au tour qui a fini la manche. */
  submittedAnswer: string | null
}

/** Un nombre de [0, 1[, comme `Math.random`. */
export type Random = () => number

/** Un schéma que le boss a repéré chez le joueur. */
export interface Pattern {
  kind: 'order' | 'family' | 'period' | 'initial'
  /** Ce que les éléments ont en commun : une famille, une ligne, une lettre. Vide pour l'ordre du tableau. */
  key: string
}

/** Combien d'éléments de suite font un schéma. */
const PATTERN_LENGTH = 3
/** Combien d'éléments le 2e combat laisse à l'écran. */
const RECENT_COUNT = 10

/** Ce que l'écran montre des éléments dits : rien que le dernier du boss, les derniers, ou tous. */
export type DuelMemory = 'none' | 'recent' | 'all'

export interface SaidElement {
  number: number
  by: 'player' | 'boss'
}

/** Le duel tel que l'écran le montre : jamais le seuil du boss, ni ce que ce combat cache. */
export interface DuelView {
  round: number
  /** Le tour en cours, à renvoyer avec la réponse : elle ne vaut que pour lui. */
  turn: number
  memory: DuelMemory
  /** Les éléments dits que ce combat laisse voir, dans l'ordre. */
  said: SaidElement[]
  /** Le dernier élément du boss, null tant qu'il n'a rien dit dans la manche. */
  bossElement: number | null
  /** Ce qu'il dit du schéma qu'il vient de repérer, null sinon. */
  remark: string | null
  /** ISO 8601. Null manche finie. */
  expiresAt: string | null
  /** Le temps du joueur : le boss réfléchit tant qu'il reste davantage. */
  timerMs: number
  focusGraceMs: number
  end: { reason: RoundEnd, submittedAnswer: string } | null
}

/** L'élément que désigne cette saisie, avec la tolérance de toutes les réponses du jeu. */
export function recognizeElement(answer: string): ChemicalElement | undefined {
  return ELEMENTS.find(({ name, aliases }) => isAnswerAccepted(answer, [name, ...aliases]))
}

/** Le seuil d'une manche : celui de ce combat, à quelques éléments près. */
export function drawStall(fight: number, rules: FloorRules, random: Random): number {
  const base = rules.duelStalls[Math.min(fight, rules.duelStalls.length) - 1]!
  const spread = rules.duelStallSpread
  return base - spread + Math.floor(random() * (2 * spread + 1))
}

/** Une manche neuve : rien n'est dit, et le joueur ouvre. */
export function openRound(previous: Duel | null, fight: number, rules: FloorRules, now: Date, random: Random): Duel {
  return {
    round: previous ? previous.round + 1 : 0,
    turn: previous ? previous.turn + 1 : 0,
    roundsWon: previous?.roundsWon ?? 0,
    stallAt: drawStall(fight, rules, random),
    said: [],
    expiresAt: new Date(now.getTime() + rules.bossTrialTimerMs),
    roundEnd: null,
    submittedAnswer: null,
  }
}

/** Le tour du joueur, puis la réplique du boss s'il ne cale pas. */
export function playTurn(duel: Duel, answer: string, rules: FloorRules, now: Date, random: Random): Duel {
  const end = (roundEnd: RoundEnd, said = duel.said): Duel => ({
    ...duel,
    said,
    expiresAt: null,
    roundEnd,
    roundsWon: duel.roundsWon + (roundEnd === 'bossStalled' ? 1 : 0),
    submittedAnswer: answer,
  })

  if (duel.expiresAt === null || isExpired(duel.expiresAt, rules, now)) {
    return end('timeout')
  }

  const element = recognizeElement(answer)
  if (!element) {
    return end('unknown')
  }
  if (duel.said.includes(element.number)) {
    return end('repeated')
  }

  const said = [...duel.said, element.number]
  if (said.length >= duel.stallAt) {
    return end('bossStalled', said)
  }

  return {
    ...duel,
    turn: duel.turn + 1,
    said: [...said, bossPick(said, random)],
    expiresAt: new Date(now.getTime() + rules.duelThinkMs + rules.bossTrialTimerMs),
  }
}

/** La manche finie est au joueur, au boss, ou à personne encore. */
export function roundWinner(duel: Duel): 'player' | 'boss' | null {
  if (duel.roundEnd === null) {
    return null
  }
  return duel.roundEnd === 'bossStalled' ? 'player' : 'boss'
}

/** L'élément que ce numéro appelle dans l'ordre du tableau : le suivant que personne n'a dit. */
function nextInOrder(number: number, said: number[]): number | undefined {
  return ELEMENTS.find(element => element.number > number && !said.includes(element.number))?.number
}

/** Les schémas que suivent les derniers éléments du joueur, du plus précis au plus vague. */
export function patternsOf(said: number[]): Pattern[] {
  const recent = said.map((number, index) => ({ number, index })).filter(({ index }) => index % 2 === 0).slice(-PATTERN_LENGTH)
  if (recent.length < PATTERN_LENGTH) {
    return []
  }

  const elements = recent.map(({ number }) => elementOf(number))
  const [first] = elements as [ChemicalElement]
  // Le boss s'intercale : un élément qu'il a pris ne rompt pas la récitation.
  const inOrder = recent.slice(1).every(({ number, index }, rank) =>
    nextInOrder(recent[rank]!.number, said.slice(0, index)) === number)

  return [
    ...inOrder ? [{ kind: 'order', key: '' } as const] : [],
    ...elements.every(({ family }) => family === first.family) ? [{ kind: 'family', key: first.family } as const] : [],
    ...elements.every(({ period }) => period === first.period) ? [{ kind: 'period', key: String(first.period) } as const] : [],
    ...elements.every(element => initialOf(element) === initialOf(first)) ? [{ kind: 'initial', key: initialOf(first) } as const] : [],
  ]
}

/** Les éléments encore libres que ce schéma appelle. */
function candidatesOf({ kind, key }: Pattern, said: number[]): number[] {
  if (kind === 'order') {
    const next = nextInOrder(said.at(-1)!, said)
    return next === undefined ? [] : [next]
  }

  const matches: Record<Exclude<Pattern['kind'], 'order'>, (element: ChemicalElement) => boolean> = {
    family: element => element.family === key,
    period: element => String(element.period) === key,
    initial: element => initialOf(element) === key,
  }
  return ELEMENTS.filter(element => matches[kind](element) && !said.includes(element.number)).map(({ number }) => number)
}

/** Le schéma que le boss suit après ce tour du joueur : le plus précis où il reste quelque chose à prendre. */
function followedPattern(said: number[]): Pattern | undefined {
  return patternsOf(said).find(pattern => candidatesOf(pattern, said).length > 0)
}

/** L'élément du boss : dans le schéma du joueur s'il en suit un, au hasard sinon. */
export function bossPick(said: number[], random: Random): number {
  const pattern = followedPattern(said)
  const candidates = pattern
    ? candidatesOf(pattern, said)
    : ELEMENTS.filter(({ number }) => !said.includes(number)).map(({ number }) => number)
  return candidates[Math.floor(random() * candidates.length)]!
}

const FAMILY_REMARKS: Partial<Record<string, string>> = {
  'group-1': 'Les métaux alcalins ? Attention, ça explose au contact de l\'eau. Et du mien.',
  'group-2': 'Les alcalino-terreux… Tu as les pieds sur terre, toi.',
  'group-17': 'Les halogènes ! Tu cherches à m\'éblouir ?',
  'group-18': 'Les gaz nobles, quelle distinction. Je t\'accompagne.',
  'lanthanides': 'Les lanthanides ? Un connaisseur. On va bien s\'entendre.',
  'actinides': 'Les actinides… Tu commences à devenir radioactif.',
}

const ORDINALS = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième']

function remarkOn({ kind, key }: Pattern): string {
  switch (kind) {
    case 'order':
      return 'Tu récites le tableau dans l\'ordre ? Je connais la suite, figure-toi.'
    case 'family':
      return FAMILY_REMARKS[key] ?? `Toujours la colonne ${key.replace('group-', '')} ? Je descends avec toi.`
    case 'period':
      return `Oh, tu adores la ${ORDINALS[Number(key) - 1]} ligne, à ce que je vois.`
    case 'initial':
      return `Tu révises la lettre ${key} ? Moi aussi, justement.`
  }
}

/**
 * Ce que le boss dit en suivant un schéma : une fois, quand il s'y met. Relu
 * dans les éléments dits plutôt que stocké.
 */
export function bossRemark(said: number[]): string | null {
  if (said.length === 0 || said.length % 2 !== 0) {
    return null
  }
  const now = followedPattern(said.slice(0, -1))
  const before = followedPattern(said.slice(0, -3))
  return now && (now.kind !== before?.kind || now.key !== before.key) ? remarkOn(now) : null
}

export function duelMemory(fight: number): DuelMemory {
  if (fight <= 1) {
    return 'none'
  }
  return fight === 2 ? 'recent' : 'all'
}

const SHOWN_COUNT: Record<DuelMemory, number> = { none: 0, recent: RECENT_COUNT, all: Infinity }

export function duelView(duel: Duel, fight: number, rules: FloorRules): DuelView {
  const memory = duelMemory(fight)
  const said = duel.said.map((number, index): SaidElement => ({ number, by: index % 2 === 0 ? 'player' : 'boss' }))

  return {
    round: duel.round,
    turn: duel.turn,
    memory,
    said: said.slice(Math.max(0, said.length - SHOWN_COUNT[memory])),
    bossElement: said.findLast(({ by }) => by === 'boss')?.number ?? null,
    remark: duel.roundEnd === null ? bossRemark(duel.said) : null,
    expiresAt: duel.expiresAt?.toISOString() ?? null,
    timerMs: rules.bossTrialTimerMs,
    focusGraceMs: rules.focusGraceMs,
    end: duel.roundEnd === null ? null : { reason: duel.roundEnd, submittedAnswer: duel.submittedAnswer ?? '' },
  }
}
