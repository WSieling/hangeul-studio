const HANGUL_BASE = 0xac00
const HANGUL_END = 0xd7a3
const VOWEL_COUNT = 21
const FINAL_COUNT = 28

const INITIALS = [
  'g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's',
  'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h',
] as const

const VOWELS = [
  'a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae',
  'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i',
] as const

const FINALS = [
  '', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k',
  'm', 'p', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't',
  't', 'ng', 't', 't', 'k', 't', 'p', 't',
] as const

const LIAISON_ONSETS: Readonly<Record<number, string>> = {
  1: 'g',
  2: 'kk',
  4: 'n',
  7: 'd',
  8: 'r',
  16: 'm',
  17: 'b',
  19: 's',
  20: 'ss',
  22: 'j',
  23: 'ch',
  24: 'k',
  25: 't',
  26: 'p',
}

const CLUSTER_LIAISON: Readonly<Record<number, readonly [string, string]>> = {
  3: ['k', 's'],
  5: ['n', 'j'],
  9: ['l', 'g'],
  10: ['l', 'm'],
  11: ['l', 'b'],
  12: ['l', 's'],
  13: ['l', 't'],
  14: ['l', 'p'],
  18: ['p', 's'],
}

const VELAR_FINALS = new Set([1, 2, 3, 9, 24])
const CORONAL_FINALS = new Set([7, 19, 20, 22, 23, 25, 27])
const LABIAL_FINALS = new Set([11, 14, 17, 18, 26])

interface Syllable {
  readonly initial: number
  readonly vowel: number
  readonly final: number
}

interface PronouncedSyllable extends Syllable {
  onset: string
  coda: string
}

/**
 * Deterministic orthography-based Revised Romanization intended as an
 * editable prefill. It handles precomposed modern Hangul syllables only.
 */
export function romanizeRevised(text: string): string {
  let result = ''
  let hangulRun: Syllable[] = []

  const flush = () => {
    if (hangulRun.length > 0) {
      result += romanizeRun(hangulRun)
      hangulRun = []
    }
  }

  for (const character of text) {
    const syllable = decompose(character)
    if (syllable === undefined) {
      flush()
      result += character
    } else {
      hangulRun.push(syllable)
    }
  }

  flush()
  return result
}

/**
 * Deliberate limits of the prefill: lexical/morphological sound changes,
 * word-boundary pronunciation, and standalone/decomposed jamo are not inferred.
 */
export const REVISED_ROMANIZATION_LIMITATIONS = [
  'Only precomposed modern Hangul syllables are romanized.',
  'Contextual rules apply only between adjacent Hangul syllables.',
  'Lexical and morphology-dependent changes, including most tensing, require manual editing.',
] as const

function decompose(character: string): Syllable | undefined {
  const codePoint = character.codePointAt(0)
  if (codePoint === undefined || codePoint < HANGUL_BASE || codePoint > HANGUL_END) {
    return undefined
  }

  const offset = codePoint - HANGUL_BASE
  return {
    initial: Math.floor(offset / (VOWEL_COUNT * FINAL_COUNT)),
    vowel: Math.floor((offset % (VOWEL_COUNT * FINAL_COUNT)) / FINAL_COUNT),
    final: offset % FINAL_COUNT,
  }
}

function romanizeRun(syllables: readonly Syllable[]): string {
  const pronounced: PronouncedSyllable[] = syllables.map((syllable) => ({
    ...syllable,
    onset: INITIALS[syllable.initial],
    coda: FINALS[syllable.final],
  }))

  for (let index = 0; index < pronounced.length - 1; index += 1) {
    applyBoundaryRules(pronounced[index], pronounced[index + 1])
  }

  return pronounced
    .map((syllable) => `${syllable.onset}${VOWELS[syllable.vowel]}${syllable.coda}`)
    .join('-')
}

function applyBoundaryRules(current: PronouncedSyllable, next: PronouncedSyllable): void {
  if (current.final === 0) {
    return
  }

  if (next.initial === 11) {
    applyLiaison(current, next)
    return
  }

  if (next.initial === 2 || next.initial === 6) {
    if (VELAR_FINALS.has(current.final)) {
      current.coda = 'ng'
    } else if (CORONAL_FINALS.has(current.final)) {
      current.coda = 'n'
    } else if (LABIAL_FINALS.has(current.final)) {
      current.coda = 'm'
    }
  }

  if ((current.final === 4 && next.initial === 5) ||
      (current.final === 8 && next.initial === 2)) {
    current.coda = 'l'
    next.onset = 'l'
  }

  if (current.final === 27 || current.final === 6 || current.final === 15) {
    applyHAspiration(current, next)
  }
}

function applyLiaison(current: PronouncedSyllable, next: PronouncedSyllable): void {
  if ((current.final === 7 || current.final === 25) && next.vowel === 20) {
    current.coda = ''
    next.onset = current.final === 7 ? 'j' : 'ch'
    return
  }

  if (current.final === 6 || current.final === 15) {
    current.coda = ''
    next.onset = current.final === 6 ? 'n' : 'r'
    return
  }

  if (current.final === 27) {
    current.coda = ''
    return
  }

  const cluster = CLUSTER_LIAISON[current.final]
  if (cluster !== undefined) {
    current.coda = cluster[0]
    next.onset = cluster[1]
    return
  }

  const onset = LIAISON_ONSETS[current.final]
  if (onset !== undefined) {
    current.coda = ''
    next.onset = onset
  }
}

function applyHAspiration(current: PronouncedSyllable, next: PronouncedSyllable): void {
  const aspiratedOnset = next.initial === 0
    ? 'k'
    : next.initial === 3
      ? 't'
      : next.initial === 12
        ? 'ch'
        : undefined

  if (aspiratedOnset === undefined) {
    return
  }

  current.coda = current.final === 6 ? 'n' : current.final === 15 ? 'l' : ''
  next.onset = aspiratedOnset
}
