/**
 * La saisie la plus longue qu'un joueur peut envoyer. Le verdict la réaffiche
 * dans un panneau qui ne défile pas (voir PlayFrame) ; la plus longue bonne
 * réponse à taper du deck fait 57 caractères, ce plafond ne gêne donc personne.
 * Au-delà de 60, « Ta réponse : … » passe sur deux lignes et le verdict faux
 * déborde.
 */
export const ANSWER_MAX_LENGTH = 60

/** Articles dropped before matching: they carry no answer. */
const ARTICLES = new Set(['le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'l', 'd'])

/**
 * What two answers are compared as: trimmed, lowercased, unaccented, stripped of
 * punctuation and articles. See specs/validation.md.
 */
export function normalizeAnswer(answer: string): string {
  return answer
    // Ligatures first: NFD does not split them, and the punctuation pass would
    // erase them — « Cœur » would become « c ur ».
    .replace(/œ/g, 'oe').replace(/Œ/g, 'Oe').replace(/æ/g, 'ae').replace(/Æ/g, 'Ae')
    .normalize('NFD')
    // Combining marks left by NFD — this is what drops the accents.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 0 && !ARTICLES.has(word))
    .join(' ')
}

/** Un chiffre romain bien formé : I, IV, IX, XIV, LXXVI… */
const ROMAN = /^(?=[ivxlcdm])m*(c[md]|d?c{0,3})(x[cl]|l?x{0,3})(i[xv]|v?i{0,3})$/

/**
 * Le son d'un mot, réduit à un code. Deux orthographes qui se prononcent pareil
 * rendent le même code — c'est tout ce que la comparaison regarde ensuite.
 *
 * Les symboles ne valent que par leur unicité : `C` pour le son ch, `J` pour le j,
 * `N` pour gn, `W` pour oi, et `@` `1` `O` pour les trois nasales. Aucun n'est une
 * lettre du mot d'origine, donc aucun ne peut se confondre avec elle.
 */
function phoneticCode(word: string): string {
  // Un chiffre romain est une valeur, pas une orthographe : Louis IX et Louis II
  // ne se prononcent pas pareil et ne doivent jamais se confondre. Gardé tel quel,
  // marqué pour qu'aucun mot ne puisse produire le même code.
  if (ROMAN.test(word)) {
    return `#${word}`
  }

  let code = word

  // Consonne finale muette, tant qu'elle est encore reconnaissable : après le
  // passage de `x` à `ks`, le x final de « Bordeaux » ne se verrait plus.
  code = code.replace(/x$/, '')

  // Les doubles se replient avant tout le reste. « Vanessa » écrit « Vanesa » est
  // la faute la plus courante du français ; la replier ici la fait passer, au prix
  // de confondre « poisson » et « poison » — un mot commun, là où le deck répond
  // surtout des noms propres.
  code = code.replace(/(.)\1+/g, '$1')

  // Digrammes d'abord : ils décident du son avant que les lettres qui les
  // composent ne soient traitées séparément.
  code = code.replace(/ph/g, 'f')
  code = code.replace(/tch/g, 'C')
  code = code.replace(/s?ch/g, 'C')
  code = code.replace(/sh/g, 'C')
  // Le s ou le z qui précède un ch se fond dedans : « Nietzsche » = « Nietsche ».
  code = code.replace(/[sz]C/g, 'C')
  code = code.replace(/gn/g, 'N')
  code = code.replace(/th/g, 't')
  code = code.replace(/h/g, '')

  // g et c, durs ou doux selon la voyelle qui suit.
  code = code.replace(/gu([eiy])/g, 'g$1')
  code = code.replace(/g([eiy])/g, 'J$1')
  code = code.replace(/ge([aou])/g, 'J$1')
  code = code.replace(/j/g, 'J')
  code = code.replace(/c([eiy])/g, 's$1')
  code = code.replace(/qu/g, 'k')
  code = code.replace(/q/g, 'k')
  code = code.replace(/c/g, 'k')
  code = code.replace(/x/g, 'ks')

  // Le s entre deux voyelles se prononce z : c'est ce qui fait tenir
  // « Sarkosy » et « Sarkozy ».
  code = code.replace(/([aeiouy])s([aeiouy])/g, '$1z$2')

  // Voyelles composées. L'ordre compte : `eau` avant `au`, sinon « eau » sortirait
  // par la seconde règle en laissant un e devant.
  code = code.replace(/eau/g, 'o')
  code = code.replace(/au/g, 'o')
  code = code.replace(/ou/g, 'u')
  code = code.replace(/o[iy]/g, 'W')
  code = code.replace(/e[iy]/g, 'e')
  code = code.replace(/ai/g, 'e')

  // Nasales, seulement quand rien ne suit qui rouvrirait la syllabe : « Monet »
  // nasalise, « Monet » suivi d'une voyelle — « monnaie » — non.
  code = code.replace(/([aeiouy])[nm](?![aeiouynm])/g, (_, vowel: string) => {
    if (vowel === 'a' || vowel === 'e') return '@'
    if (vowel === 'i' || vowel === 'y' || vowel === 'u') return '1'
    return 'O'
  })

  // Le s du pluriel tombe d'abord : « Achéménides » s'entend comme « Achéménide ».
  // Un e muet derrière lui fait entendre la consonne qui le précède — le d
  // d'« Achéménide », le z de « rose » — et clôt les finales. Sans e, les
  // consonnes finales tombent en boucle : « escargot » perd son t.
  code = code.replace(/s$/, '')

  if (code.endsWith('e')) {
    code = code.slice(0, -1)
  }
  else {
    let previous: string
    do {
      previous = code
      code = code.replace(/(?:ent|s|t|d|p|z|x|g)$/, '')
    } while (code !== previous && code.length > 1)
  }

  code = code.replace(/y/g, 'i')
  code = code.replace(/(.)\1+/g, '$1')

  // Un mot entièrement muet ne doit pas devenir la chaîne vide, qui vaudrait
  // n'importe quel autre mot muet.
  return code || word
}

/**
 * Les lectures possibles d'une réponse. Une seule en général ; deux quand un `ch`
 * traîne, parce qu'il se dit /ʃ/ dans « Michel » et /k/ dans « orchestre ». Les
 * deux lectures valent, il suffit qu'une coïncide.
 *
 * Appliqué à la réponse entière plutôt que mot à mot : deux lectures au total,
 * là où un choix par mot en produirait deux puissance le nombre de mots.
 */
export function phoneticKeys(normalized: string): string[] {
  const spellings = /ch/.test(normalized)
    ? [normalized, normalized.replace(/ch/g, 'k')]
    : [normalized]

  return [...new Set(spellings.map(spelling =>
    spelling.split(' ').filter(Boolean).map(phoneticCode).join(' '),
  ))]
}

/**
 * Les chiffres d'une réponse, dans l'ordre. Comparés à l'identique, jamais à
 * l'oreille : se tromper d'un chiffre dans une année, ce n'est pas mal l'écrire,
 * c'est répondre autre chose.
 */
function digitsOf(normalized: string): string {
  return (normalized.match(/[0-9]/g) ?? []).join('')
}

/**
 * Edit distance, two letters swapped counting as one edit — « Serraeu » is one
 * slip from « Serreau », not two. Three rows at a time: the strings are short.
 */
function editDistance(a: string, b: string): number {
  let beforePrevious: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)

  for (let i = 1; i <= a.length; i++) {
    const current = [i]

    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )

      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j]!, beforePrevious[j - 2]! + 1)
      }
    }

    beforePrevious = previous
    previous = current
  }

  return previous[b.length]!
}

/** Un mot qui porte une valeur — un chiffre, un chiffre romain — n'a droit à aucun jeu. */
function carriesValue(word: string): boolean {
  return /[0-9]/.test(word) || ROMAN.test(word)
}

function soundsLike(a: string, b: string): boolean {
  const heard = new Set(phoneticKeys(a))
  return phoneticKeys(b).some(key => heard.has(key))
}

/**
 * Une initiale vaut le mot qu'elle ouvre : « A. Fleming », « I. Fleming ». Sept
 * initiales courantes — C, D, I, L, M, V, X — sont aussi des chiffres romains
 * valides ; en face d'un vrai chiffre romain, une lettre seule n'est donc pas une
 * initiale : « Louis I » ne doit pas valoir « Louis II ».
 */
function isInitialOf(word: string, other: string): boolean {
  return (word.length === 1 && !ROMAN.test(other) && other.startsWith(word))
    || (other.length === 1 && !ROMAN.test(word) && word.startsWith(other))
}

/**
 * Deux réponses de même longueur, mot à mot : chaque mot doit s'entendre comme
 * son vis-à-vis ou en être l'initiale, sauf **un seul**, qui doit passer `slip`.
 * C'est la forme commune du prénom à un son près et de la faute de frappe.
 */
function withinOneSlip(
  candidate: string,
  expected: string,
  minWords: number,
  slip: (word: string, other: string) => boolean,
): boolean {
  const got = candidate.split(' ')
  const want = expected.split(' ')

  if (got.length < minWords || got.length !== want.length) {
    return false
  }

  // Une initiale ne vaut que dans une réponse de plusieurs mots : seule, « K »
  // ne dit rien de « KW ».
  const slips = got
    .map((word, index) => [word, want[index]!] as const)
    .filter(([word, other]) => !soundsLike(word, other) && !(got.length > 1 && isInitialOf(word, other)))

  return slips.length <= 1 && slips.every(([word, other]) => slip(word, other))
}

/**
 * Le cas du prénom : « Alexandre Fleming » pour « Alexander Fleming ».
 *
 * Un tiers du deck répond un nom de personne, et le nom de famille suffit déjà à
 * valider. Quand le joueur donne le prénom en plus, il en dit plus, pas moins —
 * mais il l'écrit à la française, ou en initiale, et la comparaison mot à mot le
 * refuse. Ce serait punir d'avoir voulu être précis.
 *
 * Donc : sur une réponse d'au moins deux mots, **un seul** mot peut être à un son
 * près, les autres devant s'entendre exactement. Le nom de famille ancre la
 * réponse, le prénom a le jeu. Une réponse d'un seul mot n'en a aucun — « Rose »
 * ne vaudra jamais « Rome » — et un mot qui porte une valeur non plus, sinon
 * « Charles II » vaudrait « Charles III ».
 *
 * Ce qui reste refusé, et doit l'être : un prénom simplement faux. « Ian Fleming »
 * n'est pas « Alexander Fleming », c'est quelqu'un d'autre.
 */
function withinOneWord(candidate: string, expected: string): boolean {
  return withinOneSlip(candidate, expected, 2, (word, other) => {
    const codes = [...phoneticKeys(word), ...phoneticKeys(other)]
    // Lu sur les codes, pas sur les mots : `1`, la nasale de « in », « un »,
    // passe pour un chiffre, et un mot qui la porte n'a jamais de jeu. Une
    // ambiguïté du code, gardée parce qu'elle refuse « Saint Marin » pour
    // « Saint Martin » et « Robert Michon » pour « Robert Mitchum ».
    return !codes.some(code => code.startsWith('#') || /[0-9]/.test(code))
      && editDistance(phoneticKeys(word)[0]!, phoneticKeys(other)[0]!) <= 1
  })
}

/** La longueur à partir de laquelle un mot a droit à une faute de frappe. */
const TYPO_MIN_LENGTH = 7

/**
 * La faute de frappe : « Armtrong » pour « Armstrong », « Serraeu » pour « Serreau ».
 *
 * Elle change parfois le son, et l'oreille la refuse alors. Sur un mot long, une
 * lettre de travers ne fait pourtant pas un autre mot : la tolérer ne coûte rien.
 * Sur un mot court, elle en fait un — « Rose » n'est pas « Rome » —, d'où le
 * plancher de sept lettres. La première lettre doit être juste : c'est elle qu'on
 * tape le plus sûrement, et celle qui distingue le plus.
 *
 * Un seul mot de la réponse peut porter la faute, les autres doivent s'entendre
 * exactement, et un mot qui porte une valeur n'y a pas droit.
 */
function withinOneTypo(candidate: string, expected: string): boolean {
  return withinOneSlip(candidate, expected, 1, (word, other) =>
    Math.min(word.length, other.length) >= TYPO_MIN_LENGTH
    && word[0] === other[0]
    && !carriesValue(word) && !carriesValue(other)
    && editDistance(word, other) <= 1)
}

/**
 * Les nombres qu'un joueur écrit en toutes lettres. « un » et « une » sont des
 * articles, déjà tombés ; « second » vaut « deuxième ».
 */
const NUMBER_WORDS: Record<string, number> = {
  premier: 1, premiere: 1, second: 2, seconde: 2,
  deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, mille: 1000,
}

/** Ce qui relie deux nombres sans rien dire : « de 1955 à 1975 ». */
const NUMBER_LINKS = new Set(['a', 'au', 'et'])

/** La valeur d'un chiffre romain déjà reconnu par ROMAN : un symbole devant un plus grand se retranche. */
function romanValue(roman: string): number {
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 }

  return [...roman].reduce((total, letter, index) => {
    const value = values[letter]!
    return total + (value < (values[roman[index + 1] ?? ''] ?? 0) ? -value : value)
  }, 0)
}

/**
 * Un nombre écrit en toutes lettres, cardinal ou ordinal : « quatre »,
 * « quatrième », « cinquième », « neuvième ». Null sinon.
 */
function numberWordValue(word: string): number | null {
  const stem = word.replace(/ieme$/, '')
  const spellings = stem === word ? [word] : [stem, `${stem}e`, stem.replace(/u$/, ''), stem.replace(/v$/, 'f')]
  const known = spellings.find(spelling => spelling in NUMBER_WORDS)

  return known === undefined ? null : NUMBER_WORDS[known]!
}

/**
 * La valeur d'un mot écrit en chiffres, arabes ou romains, ordinal compris :
 * « 4 », « 4e », « 2nde », « IV », « Ier », « XVIe ». Null sinon.
 */
function figureValue(word: string): number | null {
  const digits = /^(\d+)(?:er|re|e|eme|nd|nde)?$/.exec(word)?.[1]
  if (digits !== undefined) {
    return Number(digits)
  }

  const roman = /^([ivxlcdm]+)(?:er|e)?$/.exec(word)?.[1]
  return roman !== undefined && ROMAN.test(roman) ? romanValue(roman) : null
}

/**
 * La réponse, ses nombres écrits en chiffres : « Philippe IV » et « Philippe 4 »,
 * « les Quarante-Cinq » et « les 45 » se lisent pareil.
 *
 * Seuls les nombres en lettres se composent : une dizaine suivie d'une unité
 * s'additionne (« dix-sept », « quarante-cinq »), et soixante prend aussi dix à
 * dix-neuf (« soixante-douze »). « quatre-vingts » et « deux mille » ne se
 * composent pas. Des chiffres côte à côte restent distincts : « 20 5 » n'est pas
 * « 25 ». Un mot qui relie deux nombres tombe.
 */
function withFigures(normalized: string): string {
  const words: (string | number)[] = []
  let composable = false

  for (const word of normalized.split(' ')) {
    // Avant les chiffres romains : « dix » en est un, qui vaudrait 509.
    const spelled = numberWordValue(word)
    const value = spelled ?? figureValue(word)
    const last = words.at(-1)

    if (composable && spelled !== null && typeof last === 'number'
      && last % 10 === 0 && last >= 10 && last < 100 && spelled < (last === 60 ? 20 : 10)) {
      words[words.length - 1] = last + spelled
    }
    else {
      words.push(value ?? word)
    }

    composable = spelled !== null
  }

  return words
    .filter((word, index) => !(typeof word === 'string' && NUMBER_LINKS.has(word)
      && typeof words[index - 1] === 'number' && typeof words[index + 1] === 'number'))
    .join(' ')
}

/**
 * Les mots recollés : « Chambon su rlignon », « tri nitro toluène ». À l'oreille,
 * sauf si un mot porte une valeur, d'un côté ou de l'autre : le recollage la
 * fondrait dans le mot d'avant — « Louisi » vaudrait « Louis II », et le code
 * phonétique, qui replie les doubles, ferait de « 1880 » « 180 ». Il faut alors
 * les mêmes lettres : « Mc Cormick » reste « McCormick ». Jamais avec la faute de
 * frappe : recollés, deux mots courts en font un long, et « Rose Bowl » vaudrait
 * « Rome Bowl ».
 */
function sameOnceJoined(candidate: string, expected: string): boolean {
  const got = candidate.replace(/ /g, '')
  const want = expected.replace(/ /g, '')

  return got === want
    || (!`${candidate} ${expected}`.split(' ').some(carriesValue) && soundsLike(got, want))
}

/**
 * Une réponse comparée à une réponse acceptée, toutes deux normalisées : mêmes
 * chiffres, puis le même son, un prénom à un son près, une faute de frappe, ou
 * les mêmes mots une fois recollés.
 */
function sameAnswer(candidate: string, expected: string): boolean {
  return digitsOf(candidate) === digitsOf(expected)
    && (soundsLike(candidate, expected)
      || withinOneWord(candidate, expected)
      || withinOneTypo(candidate, expected)
      || sameOnceJoined(candidate, expected))
}

/**
 * True when the answer matches one of the accepted answers. No accepted answer is
 * privileged: each is compared the same way.
 *
 * La comparaison se fait à l'oreille, pas à la lettre : ce que le joueur sait,
 * c'est une réponse, et l'orthographe d'un nom propre n'en fait pas partie. Les
 * chiffres échappent à cette indulgence — ils portent la réponse eux-mêmes —,
 * mais pas leur écriture : « 4 » vaut « IV » et « quatre ».
 *
 * An empty answer is always wrong — otherwise a short accepted answer would sit
 * within earshot of saying nothing at all.
 */
export function isAnswerAccepted(answer: string, acceptedAnswers: string[]): boolean {
  const candidate = normalizeAnswer(answer)
  if (!candidate) {
    return false
  }

  return acceptedAnswers.some((accepted) => {
    const expected = normalizeAnswer(accepted)
    return sameAnswer(candidate, expected) || sameAnswer(withFigures(candidate), withFigures(expected))
  })
}
