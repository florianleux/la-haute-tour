import { describe, expect, it } from 'vitest'
import { campDoorLine, campObjects, picksMushroom } from '../../utils/camp'

const newcomer = { team: null, volumen: false, spellbook: false, mushroom: false }

describe('objets du camp', () => {
  it('pose la corde et le sac, même pour un joueur neuf sans équipe', () => {
    expect([...campObjects(newcomer)].sort()).toEqual(['backpack', 'rope'])
  })

  it('pose la bannière pour tout joueur qui a une équipe', () => {
    expect(campObjects({ ...newcomer, team: 'MIDI' }).has('banner')).toBe(true)
    expect(campObjects({ ...newcomer, team: 'TLM' }).has('banner')).toBe(true)
  })

  it('pose le parchemin dès la première question vue', () => {
    expect(campObjects({ ...newcomer, volumen: true }).has('scroll')).toBe(true)
  })

  it('pose le grimoire dès le premier sort obtenu', () => {
    expect(campObjects({ ...newcomer, spellbook: true }).has('spellbook')).toBe(true)
  })

  it('pose le champignon quand il pousse', () => {
    expect(campObjects({ ...newcomer, mushroom: true }).has('mushroom')).toBe(true)
  })

  it('pose tout pour un joueur qui a tout découvert', () => {
    expect(campObjects({ team: 'TLM', volumen: true, spellbook: true, mushroom: true }).size).toBe(6)
  })
})

// specs/boss.md#attendre-au-camp : la porte nommée, la clé qui manque, sans le poseur.
describe('la cueillette du Champignon', () => {
  it('attend le troisième clic d un triple clic', () => {
    expect(picksMushroom(1)).toBe(false)
    expect(picksMushroom(2)).toBe(false)
    expect(picksMushroom(3)).toBe(true)
  })

  it('répond au clavier, qui ne fait jamais trois clics', () => {
    expect(picksMushroom(0)).toBe(true)
  })
})

describe('porte vue du camp', () => {
  const door = { sealed: false, unlocked: false, opened: false, hasKey: false, keyHolders: [], spot: 'camp' as const, bossAttemptNumber: 0 }

  it('dit la clé qui manque', () => {
    expect(campDoorLine(door, 1)).toBe('La Porte de la Lune attend toujours sa clé.')
  })

  it('dit la porte déverrouillée', () => {
    expect(campDoorLine({ ...door, unlocked: true, keyHolders: ['frodon'] }, 1))
      .toBe('La Porte de la Lune est déverrouillée, tu peux maintenant l\'ouvrir.')
  })

  // specs/boss.md#porte-scellée
  it('dit la porte scellée, clé ou pas', () => {
    expect(campDoorLine({ ...door, sealed: true, hasKey: true }, 2))
      .toBe('La Porte de Véga est scellée. Son gardien n\'est pas encore prêt, reviens bientôt.')
  })

  it('dit « la porte » à un étage qui n a pas encore la sienne', () => {
    expect(campDoorLine(door, 6)).toBe('La porte attend toujours sa clé.')
  })
})
