import { describe, expect, it } from 'vitest'
import { bossPick, bossRemark, drawStall, duelView, openRound, patternsOf, playTurn, recognizeElement, roundWinner } from '../../server/utils/duel'
import { rulesForFloor } from '../../server/utils/rules'
import { ELEMENTS, elementOf } from '../../shared/utils/elements'
import type { Duel } from '../../server/utils/duel'

const NOW = new Date('2026-12-22T12:00:00.000Z')
const rules = rulesForFloor(2)
const first = (): number => 0
const last = (): number => 0.999999

const opened = (values: Partial<Duel> = {}): Duel => ({ ...openRound(null, 1, rules, NOW, first), ...values })
const numberOf = (name: string): number => ELEMENTS.find(element => element.name === name)!.number
/** Les éléments du joueur, le boss disant entre eux ceux de la seconde liste. */
const said = (player: string[], boss: string[]): number[] =>
  player.flatMap((name, index) => boss[index] ? [numberOf(name), numberOf(boss[index])] : [numberOf(name)])
const kinds = (numbers: number[]): string[] => patternsOf(numbers).map(({ kind }) => kind)

// specs/boss-etage2-elements.md
describe('catalogue des éléments', () => {
  it('compte les 118, chacun à sa place dans le tableau', () => {
    expect(ELEMENTS).toHaveLength(118)
    expect(new Set(ELEMENTS.map(({ symbol }) => symbol)).size).toBe(118)

    const places = Object.fromEntries(ELEMENTS.map(({ symbol, period, group }) => [symbol, [period, group]]))
    expect(places).toMatchObject({
      H: [1, 1], He: [1, 18], Be: [2, 2], B: [2, 13], Ar: [3, 18], Sc: [4, 3], Fe: [4, 8], Kr: [4, 18],
      Xe: [5, 18], Ba: [6, 2], La: [6, null], Lu: [6, null], Hf: [6, 4], Au: [6, 11], Rn: [6, 18],
      Ra: [7, 2], Ac: [7, null], Lr: [7, null], Rf: [7, 4], Og: [7, 18],
    })
    expect(ELEMENTS.filter(({ family }) => family === 'lanthanides')).toHaveLength(15)
    expect(ELEMENTS.filter(({ family }) => family === 'actinides')).toHaveLength(15)
  })

  it('reconnaît chaque nom et chaque synonyme sans le confondre avec un autre', () => {
    for (const element of ELEMENTS) {
      for (const name of [element.name, ...element.aliases, element.name.toLowerCase()]) {
        expect(recognizeElement(name)?.name).toBe(element.name)
      }
    }
  })

  it('refuse un symbole, un mot inconnu et un champ vide', () => {
    for (const answer of ['Fe', 'Au', 'Kryptonite', '', '   ']) {
      expect(recognizeElement(answer)).toBeUndefined()
    }
  })
})

describe('tour du duel', () => {
  it('prend un élément neuf, et le boss en dit un autre : 2 s de réflexion puis 15 s au joueur', () => {
    const duel = playTurn(opened(), 'fer', rules, NOW, first)

    expect(duel).toMatchObject({ turn: 1, roundEnd: null, said: [numberOf('Fer'), 1] })
    expect(duel.expiresAt).toEqual(new Date(NOW.getTime() + 17_000))
  })

  it('perd la manche sur un mot inconnu, un élément déjà dit ou un chrono écoulé', () => {
    const late = new Date(NOW.getTime() + rules.bossTrialTimerMs + rules.latencyGraceMs + 1)

    expect(playTurn(opened(), 'Mithril', rules, NOW, first)).toMatchObject({ roundEnd: 'unknown', submittedAnswer: 'Mithril', expiresAt: null })
    expect(playTurn(opened({ said: [26, 1] }), 'Hydrogène', rules, NOW, first)).toMatchObject({ roundEnd: 'repeated' })
    expect(playTurn(opened(), 'Fer', rules, late, first)).toMatchObject({ roundEnd: 'timeout' })
    expect(roundWinner(playTurn(opened(), '', rules, NOW, first))).toBe('boss')
  })

  it('gagne la manche quand le boss cale', () => {
    const duel = playTurn(opened({ said: [26, 1], stallAt: 3 }), 'Or', rules, NOW, first)

    expect(duel).toMatchObject({ roundEnd: 'bossStalled', roundsWon: 1, said: [26, 1, 79], expiresAt: null })
    expect(roundWinner(duel)).toBe('player')
  })

  it('tire le seuil du combat, à 5 près', () => {
    expect([1, 2, 3].map(fight => [drawStall(fight, rules, first), drawStall(fight, rules, last)]))
      .toEqual([[95, 105], [70, 80], [45, 55]])
    // Un joueur que le passage n'aurait pas franchi rejoue le dernier.
    expect(drawStall(4, rules, first)).toBe(45)
  })

  it('rouvre une manche neuve : rien n est dit, les manches gagnées restent', () => {
    const next = openRound(opened({ said: [26, 1, 79], roundsWon: 1, roundEnd: 'bossStalled', turn: 4 }), 1, rules, NOW, first)

    expect(next).toMatchObject({ round: 1, turn: 5, roundsWon: 1, said: [], roundEnd: null })
  })

  it('se joue jusqu au bout sans que le boss ne redise un élément', () => {
    let duel = opened({ stallAt: drawStall(1, rules, last) })
    while (duel.roundEnd === null) {
      const free = ELEMENTS.find(({ number }) => !duel.said.includes(number))!
      duel = playTurn(duel, free.name, rules, NOW, Math.random)
      expect(new Set(duel.said).size).toBe(duel.said.length)
    }
    expect(duel.roundEnd).toBe('bossStalled')
  })
})

describe('schémas', () => {
  it('ne voit rien avant trois éléments', () => {
    expect(patternsOf(said(['Lithium', 'Sodium'], ['Or', 'Fer']))).toEqual([])
  })

  it('voit une famille, une ligne, une première lettre', () => {
    expect(kinds(said(['Lithium', 'Césium', 'Sodium'], ['Or', 'Fer']))).toEqual(['family'])
    expect(kinds(said(['Fer', 'Potassium', 'Zinc'], ['Or', 'Néon']))).toEqual(['period'])
    // « Étain » est en E, sans son accent.
    expect(kinds(said(['Étain', 'Europium', 'Erbium'], ['Or', 'Néon']))).toEqual(['initial'])
  })

  it('voit l ordre du tableau, même quand le boss prend un élément au passage', () => {
    expect(kinds(said(['Hydrogène', 'Hélium', 'Lithium'], ['Or', 'Fer']))).toEqual(['order'])
    expect(kinds(said(['Hydrogène', 'Hélium', 'Béryllium'], ['Or', 'Lithium']))).toEqual(['order'])
    expect(kinds(said(['Hydrogène', 'Hélium', 'Bore'], ['Or', 'Lithium']))).toEqual([])
  })

  it('suit le plus précis d abord : l ordre avant la ligne', () => {
    const numbers = said(['Sodium', 'Magnésium', 'Aluminium'], ['Or', 'Fer'])

    expect(kinds(numbers)).toEqual(['order', 'period'])
    expect(elementOf(bossPick(numbers, last)).name).toBe('Silicium')
  })

  it('reste dans le schéma suivi, et passe au hasard une fois celui-ci épuisé', () => {
    const numbers = said(['Fluor', 'Iode', 'Chlore'], ['Or', 'Fer'])
    expect(elementOf(bossPick(numbers, first)).name).toBe('Brome')

    const exhausted = said(['Astate', 'Fluor', 'Iode', 'Chlore'], ['Or', 'Brome', 'Tennesse'])
    expect(kinds(exhausted)).toEqual(['family'])
    expect(elementOf(bossPick(exhausted, first)).name).toBe('Hydrogène')
  })

  it('commente le schéma une seule fois, quand le boss s y met', () => {
    const player = ['Fer', 'Potassium', 'Zinc', 'Cuivre']
    const boss = ['Or', 'Néon', 'Cobalt', 'Nickel']

    expect(bossRemark(said(player.slice(0, 2), boss))).toBeNull()
    expect(bossRemark(said(player.slice(0, 3), boss))).toBe('Oh, tu adores la quatrième ligne, à ce que je vois.')
    expect(bossRemark(said(player, boss))).toBeNull()
  })
})

describe('ce que l écran montre', () => {
  const duel = opened({ said: Array.from({ length: 24 }, (_, index) => index + 1), stallAt: 97 })

  it('rien que le dernier du boss, puis les dix derniers, puis tous', () => {
    expect(duelView(duel, 1, rules)).toMatchObject({ memory: 'none', said: [], bossElement: 24 })
    expect(duelView(duel, 2, rules).said.map(({ number }) => number)).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23, 24])
    expect(duelView(duel, 3, rules).said).toHaveLength(24)
    expect(duelView(duel, 3, rules).said.slice(0, 2)).toEqual([{ number: 1, by: 'player' }, { number: 2, by: 'boss' }])
  })

  it('ne livre jamais le seuil du boss', () => {
    expect(JSON.stringify(duelView(duel, 3, rules))).not.toMatch(/97|stall/i)
  })
})
