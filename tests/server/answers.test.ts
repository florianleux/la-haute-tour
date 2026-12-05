import { describe, expect, it } from 'vitest'
import { isAnswerAccepted, normalizeAnswer, phoneticKeys } from '../../shared/utils/answers'

describe('normalisation', () => {
  it('met de côté casse, espaces, accents et ponctuation', () => {
    expect(normalizeAnswer('  Élysée !  ')).toBe('elysee')
  })

  it('laisse tomber les articles', () => {
    expect(normalizeAnswer('la ville de Bordeaux')).toBe('ville bordeaux')
  })

  it('rend une chaîne vide pour une réponse vide', () => {
    expect(normalizeAnswer('   ')).toBe('')
  })

  it('lit les ligatures œ et æ comme leurs deux lettres', () => {
    expect(normalizeAnswer('Cœur de Marie')).toBe('coeur marie')
    expect(isAnswerAccepted('soeur fidelma', ['Sœur Fidelma'])).toBe(true)
    expect(isAnswerAccepted('Aesir', ['Æsir'])).toBe(true)
  })
})

describe('lectures phonétiques', () => {
  it('rend une seule lecture pour un mot sans ambiguïté', () => {
    expect(phoneticKeys('sarkozy')).toHaveLength(1)
  })

  it('rend deux lectures quand un ch traîne, qui se dit /ʃ/ ou /k/', () => {
    expect(phoneticKeys('nabuchodonosor')).toHaveLength(2)
  })

  it('ne fait pas exploser le nombre de lectures avec le nombre de mots', () => {
    expect(phoneticKeys('chose chose chose chose')).toHaveLength(2)
  })
})

describe('validation à l oreille', () => {
  const accepted = ['Bordeaux', 'la ville de Bordeaux']

  it('accepte la réponse exacte', () => {
    expect(isAnswerAccepted('Bordeaux', accepted)).toBe(true)
  })

  it('accepte une autre orthographe du même son', () => {
    expect(isAnswerAccepted('Bordaux', accepted)).toBe(true)
    expect(isAnswerAccepted('Bordo', accepted)).toBe(true)
    expect(isAnswerAccepted('la ville de Bordo', accepted)).toBe(true)
  })

  it('accepte le s qui se prononce z entre deux voyelles', () => {
    expect(isAnswerAccepted('Sarkosy', ['Sarkozy'])).toBe(true)
  })

  it('accepte une consonne doublée ou non', () => {
    expect(isAnswerAccepted('Flemming', ['Fleming'])).toBe(true)
    expect(isAnswerAccepted('Vanesa', ['Vanessa'])).toBe(true)
  })

  it('accepte le ch dit /k/ des mots savants', () => {
    expect(isAnswerAccepted('Nabukodonosor', ['Nabuchodonosor'])).toBe(true)
  })

  it('accepte le pluriel comme le singulier, qui s entendent pareil', () => {
    expect(isAnswerAccepted('Escargots', ['Escargot'])).toBe(true)
  })

  it('refuse une faute qui change le son sur un mot court', () => {
    expect(isAnswerAccepted('Rose', ['Rome'])).toBe(false)
    expect(isAnswerAccepted('Manet', ['Monet'])).toBe(false)
  })

  it('refuse une réponse sans rapport', () => {
    expect(isAnswerAccepted('Toulouse', accepted)).toBe(false)
  })

  it('refuse une réponse vide, quelles que soient les réponses acceptées', () => {
    expect(isAnswerAccepted('', accepted)).toBe(false)
    expect(isAnswerAccepted('   ', accepted)).toBe(false)
    expect(isAnswerAccepted('', ['ok'])).toBe(false)
  })

  it('accepte le singulier d un pluriel en -es, et l inverse', () => {
    expect(isAnswerAccepted('achéménide', ['Achéménides'])).toBe(true)
    expect(isAnswerAccepted('salomonides', ['Salomonide'])).toBe(true)
    expect(isAnswerAccepted('scombridé', ['Scombridés'])).toBe(true)
  })

  it('garde la consonne que le e muet fait entendre', () => {
    expect(isAnswerAccepted('Rod', ['Rose'])).toBe(false)
    expect(isAnswerAccepted('Rate', ['Rat'])).toBe(false)
  })
})

describe('chiffres', () => {
  it('refuse une année fausse d un seul chiffre', () => {
    expect(isAnswerAccepted('1880', ['1889'])).toBe(false)
    expect(isAnswerAccepted('1798', ['1789'])).toBe(false)
  })

  it('accepte l année juste', () => {
    expect(isAnswerAccepted('1889', ['1889'])).toBe(true)
  })

  it('garde la tolérance sur les mots qui entourent un nombre juste', () => {
    expect(isAnswerAccepted('42 195 km', ['42,195 km'])).toBe(true)
    expect(isAnswerAccepted('42 196 km', ['42,195 km'])).toBe(false)
  })

  it('refuse un chiffre romain pour un autre', () => {
    expect(isAnswerAccepted('Louis IX', ['Louis II'])).toBe(false)
    expect(isAnswerAccepted('Charles II', ['Charles III'])).toBe(false)
  })

  it('accepte le bon chiffre romain, la casse mise à part', () => {
    expect(isAnswerAccepted('louis ix', ['Louis IX'])).toBe(true)
  })

  it('refuse une année fausse même quand ses chiffres doublés se replient', () => {
    expect(isAnswerAccepted('1800', ['1880'])).toBe(false)
    expect(isAnswerAccepted('Apollo 1', ['Apollo 11'])).toBe(false)
    expect(isAnswerAccepted('Route 66', ['Route 6'])).toBe(false)
  })

  it('accepte un nombre écrit en chiffres, en lettres ou en chiffres romains', () => {
    expect(isAnswerAccepted('philippe 4', ['Philippe IV'])).toBe(true)
    expect(isAnswerAccepted('charles 3', ['Charles III'])).toBe(true)
    expect(isAnswerAccepted('les 45', ['Les Quarante-Cinq'])).toBe(true)
    expect(isAnswerAccepted('les 1000', ['Les Mille'])).toBe(true)
    expect(isAnswerAccepted('Louis dix-huit', ['Louis XVIII'])).toBe(true)
    expect(isAnswerAccepted('72', ['soixante-douze'])).toBe(true)
  })

  it('accepte un ordinal, quelle que soit son écriture', () => {
    expect(isAnswerAccepted('maximilien 1er', ['Maximilien Ier'])).toBe(true)
    expect(isAnswerAccepted('François premier', ['François Ier'])).toBe(true)
    expect(isAnswerAccepted('16e siecle', ['XVIe siècle'])).toBe(true)
    expect(isAnswerAccepted('4e République', ['Quatrième République'])).toBe(true)
    expect(isAnswerAccepted('2nde guerre mondiale', ['Seconde Guerre mondiale'])).toBe(true)
  })

  it('garde un nombre faux pour faux, quelle que soit son écriture', () => {
    expect(isAnswerAccepted('philippe 3', ['Philippe IV'])).toBe(false)
    expect(isAnswerAccepted('les 44', ['Les Quarante-Cinq'])).toBe(false)
    expect(isAnswerAccepted('5e République', ['Quatrième République'])).toBe(false)
  })

  it('n additionne pas des nombres tapés en chiffres', () => {
    expect(isAnswerAccepted('20 5', ['25'])).toBe(false)
  })

  it('accepte « à » entre deux années là où la réponse met un tiret', () => {
    expect(isAnswerAccepted('1955 à 1975', ['1955-1975'])).toBe(true)
    expect(isAnswerAccepted('1955 à 1976', ['1955-1975'])).toBe(false)
  })
})

describe('prénom et nom', () => {
  const fleming = ['Fleming', 'Alexander Fleming', 'Fleming Alexander']

  it('accepte le nom de famille seul', () => {
    expect(isAnswerAccepted('Fleming', fleming)).toBe(true)
  })

  it('refuse le prénom seul, qui n identifie personne', () => {
    expect(isAnswerAccepted('Alexander', fleming)).toBe(false)
  })

  it('accepte le prénom écrit à la française', () => {
    expect(isAnswerAccepted('Alexandre Fleming', fleming)).toBe(true)
  })

  it('accepte le prénom réduit à son initiale', () => {
    expect(isAnswerAccepted('A. Fleming', fleming)).toBe(true)
  })

  it('accepte une initiale qui est aussi un chiffre romain', () => {
    // C, D, I, L, M, V et X ouvrent des prénoms courants autant qu'elles
    // chiffrent des rois.
    expect(isAnswerAccepted('I. Fleming', ['Fleming', 'Ian Fleming'])).toBe(true)
    expect(isAnswerAccepted('V. Hugo', ['Hugo', 'Victor Hugo'])).toBe(true)
    expect(isAnswerAccepted('C. Monet', ['Monet', 'Claude Monet'])).toBe(true)
  })

  it('refuse une lettre seule en face d un vrai chiffre romain', () => {
    expect(isAnswerAccepted('Louis I', ['Louis II'])).toBe(false)
  })

  it('accepte un prénom homophone du bon', () => {
    expect(isAnswerAccepted('Yann Fleming', ['Fleming', 'Ian Fleming'])).toBe(true)
  })

  it('refuse un prénom qui désigne quelqu un d autre', () => {
    expect(isAnswerAccepted('Ian Fleming', fleming)).toBe(false)
    expect(isAnswerAccepted('Arthur Fleming', fleming)).toBe(false)
  })

  it('refuse d aligner plusieurs noms pour ratisser', () => {
    expect(isAnswerAccepted('Fleming Pasteur', fleming)).toBe(false)
  })

  it('n accorde ce jeu qu à un seul mot', () => {
    expect(isAnswerAccepted('Alexandre Flemingue', fleming)).toBe(false)
  })

  it('n accorde aucun jeu à une réponse d un seul mot', () => {
    expect(isAnswerAccepted('Manet', ['Monet'])).toBe(false)
  })

  it('n accorde aucun jeu à un mot qui porte la nasale « in » ou « un »', () => {
    expect(isAnswerAccepted('Saint Marin', ['Saint Martin'])).toBe(false)
    expect(isAnswerAccepted('Robert Michon', ['Robert Mitchum'])).toBe(false)
  })

  it('ne lit pas d initiale dans une réponse d un seul mot', () => {
    expect(isAnswerAccepted('K', ['KW'])).toBe(false)
  })

  it('n accorde aucun jeu à un chiffre romain', () => {
    expect(isAnswerAccepted('Charles III', ['Charles II'])).toBe(false)
  })
})

describe('espaces', () => {
  it('accepte une réponse aux espaces mal placés', () => {
    expect(isAnswerAccepted('chambon su rlignon', ['Chambon sur Lignon'])).toBe(true)
    expect(isAnswerAccepted('tri nitro toluene', ['Trinitrotoluène'])).toBe(true)
    expect(isAnswerAccepted('rond ebosse', ['Ronde-bosse'])).toBe(true)
    expect(isAnswerAccepted('mc cormick', ['McCormick'])).toBe(true)
  })

  it('ne recolle à l oreille rien de ce qui porte une valeur', () => {
    expect(isAnswerAccepted('Louisi', ['Louis II'])).toBe(false)
    expect(isAnswerAccepted('Louis X', ['Louis'])).toBe(false)
  })
})

describe('faute de frappe', () => {
  it('accepte une lettre de travers sur un mot long', () => {
    expect(isAnswerAccepted('armtrong', ['Armstrong'])).toBe(true)
    expect(isAnswerAccepted('torquamada', ['Torquemada'])).toBe(true)
    expect(isAnswerAccepted('huckelberry finn', ['Huckleberry Finn'])).toBe(true)
    expect(isAnswerAccepted('stade du roi baudoin', ['Stade du Roi Baudouin'])).toBe(true)
  })

  it('compte deux lettres inversées comme une seule faute', () => {
    expect(isAnswerAccepted('serraeu', ['Serreau'])).toBe(true)
    expect(isAnswerAccepted('Berloiz', ['Berlioz'])).toBe(true)
  })

  it('refuse la faute de frappe sur un mot de moins de sept lettres', () => {
    expect(isAnswerAccepted('Monnet', ['Mounet'])).toBe(false)
  })

  it('refuse la faute de frappe sur la première lettre', () => {
    expect(isAnswerAccepted('jukurrpa', ['Tjukurrpa'])).toBe(false)
  })

  it('n accorde la faute de frappe qu à un seul mot', () => {
    expect(isAnswerAccepted('huckelberry fish', ['Huckleberry Finn'])).toBe(false)
  })
})
