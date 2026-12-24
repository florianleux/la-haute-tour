import type { ItemLabel } from './items'

/** Une entrée du catalogue des portes (`bossDoors`) : ce que l'écran de porte affiche pour un étage. */
export interface BossDoorEntry {
  /** Son nom côté joueur, celui de l'étage suivant (specs/lore.md#étages). */
  name: string
  /** Le nom de sa clé, dans « Utiliser … » : il suit celui de la porte. */
  keyName: string
  /**
   * L'illustration, en 20:9 comme tous les décors plein écran (CLAUDE.md#images),
   * sous public/images/boss/<étage>/ : l'écran de chargement du jeu ne
   * l'attend pas, celui du boss si.
   */
  image: string
  /**
   * Le fond de l'arche, une couleur unie en classe Tailwind (`bg-[…]`) : le
   * décor laisse l'arche transparente, ce qu'on posera derrière la porte s'y
   * glissera entre ce fond et l'illustration.
   */
  archColor: string
  /**
   * Le cœur de l'arche, en `origin-[x%_y%]` du décor 20:9 entier : le point
   * vers lequel « Entrer » plonge : au milieu de l'arche, près du sol, comme si
   * on y marchait.
   */
  archCenter: string
  /** Le verso des battants, une couleur unie en classe Tailwind (`bg-[…]`) : le bois vu de dos. */
  leafBackColor: string
  /**
   * Ses deux battants, gauche puis droite : la porte détourée, coupée en deux
   * à la verticale. Ils couvrent l'arche vide de l'illustration et pivotent
   * vers le joueur quand il ouvre la porte. Sous public/images/boss/<étage>/ aussi.
   */
  leaves: [string, string]
  /**
   * La boîte des deux battants réunis, en classes Tailwind (`left-[x%] top-[y%]
   * w-[…] h-[…]` de la scène 16:9), relevée sur le calque 20:9 de la porte
   * détourée : x moins la marge de 240 px, sur 1920.
   */
  doorway: string
  /** La clé posée dans une serrure, détourée : la même image pour les deux. */
  key: string
  /**
   * La clé comme Objet : ce que le coffre qui la donne et l'Inventaire en
   * montrent. Son image, à même public/images/ : le coffre la montre en plein
   * étage, l'écran de chargement du jeu l'attend d'office.
   */
  keyItem: ItemLabel
  /**
   * Ses deux serrures, gauche puis droite, chacune sur son battant : le centre
   * et la largeur de la clé qu'on y pose, en classes Tailwind (`left-[x%]
   * top-[y%] w-[w%]`) en % du battant. La clé suit ainsi le battant qui pivote.
   * Seule la première reçoit la clé de l'équipe ; la seconde est du décor,
   * gardée pour la symétrie des battants.
   */
  keyholes: [string, string]
}

const MOON_DOOR: BossDoorEntry = {
  name: 'Porte de la Lune',
  keyName: 'la clé de la Lune',
  image: '/images/boss/1/door-moon.webp',
  archColor: 'bg-[#1f1c2e]',
  archCenter: 'origin-[49.9%_74%]',
  leafBackColor: 'bg-[#0c1f3a]',
  leaves: ['/images/boss/1/door-moon-left.webp', '/images/boss/1/door-moon-right.webp'],
  doorway: 'left-[36.2%] top-[19.17%] w-[27.29%] h-[79.35%]',
  key: '/images/boss/1/door-moon-key.webp',
  keyItem: {
    name: 'Clé de la Lune',
    description: 'Une clé mystérieuse, ornée du motif de la Lune. Reste plus qu\'à trouver une Porte.',
    image: '/images/key-moon.webp',
  },
  keyholes: ['left-[61.6%] top-[48.4%] w-[8.78%]', 'left-[41.2%] top-[48.4%] w-[8.78%]'],
}

/**
 * Les portes de boss, par étage. Catalogue fixe, écrit dans le code comme les
 * Succès : une nouvelle porte, c'est une illustration et une entrée ici, rien
 * d'autre. Un étage sans entrée n'a pas encore sa porte.
 */
export const BOSS_DOORS: Readonly<Partial<Record<number, BossDoorEntry>>> = {
  1: MOON_DOOR,
  // ponytail: les images de la Lune en attendant l'illustration de la Porte de
  // Véga ; elles passeront alors sous public/images/boss/2/.
  2: {
    ...MOON_DOOR,
    name: 'Porte de Véga',
    keyName: 'la clé de Véga',
    keyItem: {
      ...MOON_DOOR.keyItem,
      name: 'Clé de Véga',
      description: 'Une clé mystérieuse, qui brille comme une étoile. Reste plus qu\'à trouver une Porte.',
    },
  },
}
