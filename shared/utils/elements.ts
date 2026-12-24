import { normalizeAnswer } from './answers'

/**
 * Les éléments chimiques, contenu du duel du boss de l'étage 2. Un catalogue
 * public : ce que le duel cache, c'est ce qui a été dit, jamais la liste.
 * Voir specs/boss-etage2-elements.md.
 */
export interface ChemicalElement {
  /** Son numéro atomique, 1 à 118 : c'est aussi son identifiant. */
  number: number
  symbol: string
  name: string
  /** Les autres noms qui le désignent. Le symbole n'en est pas un. */
  aliases: string[]
  /** Sa ligne dans le tableau, 1 à 7. */
  period: number
  /** Sa colonne, 1 à 18. Null pour un lanthanide ou un actinide, rangés à part. */
  group: number | null
  /** Ce qui le réunit à ses semblables : `group-1` à `group-18`, `lanthanides`, `actinides`. */
  family: string
}

/** Symbole et nom, dans l'ordre du tableau : le rang fait le numéro. */
const NAMES = `
H Hydrogène, He Hélium,
Li Lithium, Be Béryllium, B Bore, C Carbone, N Azote, O Oxygène, F Fluor, Ne Néon,
Na Sodium, Mg Magnésium, Al Aluminium, Si Silicium, P Phosphore, S Soufre, Cl Chlore, Ar Argon,
K Potassium, Ca Calcium, Sc Scandium, Ti Titane, V Vanadium, Cr Chrome, Mn Manganèse, Fe Fer, Co Cobalt,
Ni Nickel, Cu Cuivre, Zn Zinc, Ga Gallium, Ge Germanium, As Arsenic, Se Sélénium, Br Brome, Kr Krypton,
Rb Rubidium, Sr Strontium, Y Yttrium, Zr Zirconium, Nb Niobium, Mo Molybdène, Tc Technétium, Ru Ruthénium,
Rh Rhodium, Pd Palladium, Ag Argent, Cd Cadmium, In Indium, Sn Étain, Sb Antimoine, Te Tellure, I Iode, Xe Xénon,
Cs Césium, Ba Baryum, La Lanthane, Ce Cérium, Pr Praséodyme, Nd Néodyme, Pm Prométhium, Sm Samarium, Eu Europium,
Gd Gadolinium, Tb Terbium, Dy Dysprosium, Ho Holmium, Er Erbium, Tm Thulium, Yb Ytterbium, Lu Lutécium,
Hf Hafnium, Ta Tantale, W Tungstène, Re Rhénium, Os Osmium, Ir Iridium, Pt Platine, Au Or, Hg Mercure,
Tl Thallium, Pb Plomb, Bi Bismuth, Po Polonium, At Astate, Rn Radon,
Fr Francium, Ra Radium, Ac Actinium, Th Thorium, Pa Protactinium, U Uranium, Np Neptunium, Pu Plutonium, Am Américium,
Cm Curium, Bk Berkélium, Cf Californium, Es Einsteinium, Fm Fermium, Md Mendélévium, No Nobélium, Lr Lawrencium,
Rf Rutherfordium, Db Dubnium, Sg Seaborgium, Bh Bohrium, Hs Hassium, Mt Meitnérium, Ds Darmstadtium, Rg Roentgenium,
Cn Copernicium, Nh Nihonium, Fl Flérovium, Mc Moscovium, Lv Livermorium, Ts Tennesse, Og Oganesson`

const ALIASES: Partial<Record<string, string[]>> = {
  Cs: ['Cæsium'],
  W: ['Wolfram'],
  Ts: ['Tennessine'],
}

/** Le premier numéro de chaque ligne. */
const PERIOD_STARTS = [1, 3, 11, 19, 37, 55, 87]

function placeOf(number: number): Pick<ChemicalElement, 'period' | 'group' | 'family'> {
  const period = PERIOD_STARTS.findLastIndex(start => number >= start) + 1
  const rank = number - PERIOD_STARTS[period - 1]!

  // Quinze éléments sortis des deux dernières lignes, après les deux premières colonnes.
  if (period >= 6 && rank >= 2 && rank < 17) {
    return { period, group: null, family: period === 6 ? 'lanthanides' : 'actinides' }
  }

  const group = groupOf(period, rank)
  return { period, group, family: `group-${group}` }
}

/** Les lignes courtes laissent un trou au milieu du tableau ; les longues ont perdu quinze éléments. */
function groupOf(period: number, rank: number): number {
  if (period === 1) {
    return rank === 0 ? 1 : 18
  }
  if (rank < 2 || period === 4 || period === 5) {
    return rank + 1
  }
  return period <= 3 ? rank + 11 : rank - 13
}

export const ELEMENTS: readonly ChemicalElement[] = NAMES.trim().split(/,\s*/).map((entry, index) => {
  const [symbol, name] = entry.split(' ') as [string, string]
  return { number: index + 1, symbol, name, aliases: ALIASES[symbol] ?? [], ...placeOf(index + 1) }
})

export function elementOf(number: number): ChemicalElement {
  return ELEMENTS[number - 1]!
}

/** Sa première lettre, sans accent : « Étain » est en E. */
export function initialOf(element: ChemicalElement): string {
  return normalizeAnswer(element.name)[0]!.toUpperCase()
}

/** Pourquoi une manche du duel s'est arrêtée. Seule la première la donne au joueur. */
export const ROUND_ENDS = ['bossStalled', 'unknown', 'repeated', 'timeout'] as const
export type RoundEnd = typeof ROUND_ENDS[number]
