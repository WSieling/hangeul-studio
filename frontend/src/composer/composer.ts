import {
  CHOSEONG,
  JONGSEONG,
  JUNGSEONG,
  type BatchimClick,
  type Jongseong,
} from './hangul'

export type ComposerResult<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E }

export type ComposeError = {
  readonly code: 'INDEX_OUT_OF_BOUNDS'
  readonly field: 'choseong' | 'jungseong' | 'jongseong'
  readonly index: number
  readonly minimum: number
  readonly maximum: number
}

export type BatchimError = {
  readonly code: 'INVALID_BATCHIM_PAIR'
  readonly first: BatchimClick
  readonly second: BatchimClick
}

const HANGUL_BASE = 0xac00
const JUNGSEONG_COUNT = 21
const JONGSEONG_COUNT = 28

const DOUBLE_BATCHIM = {
  'ㄱㅅ': 'ㄳ',
  'ㄴㅈ': 'ㄵ',
  'ㄴㅎ': 'ㄶ',
  'ㄹㄱ': 'ㄺ',
  'ㄹㅁ': 'ㄻ',
  'ㄹㅂ': 'ㄼ',
  'ㄹㅅ': 'ㄽ',
  'ㄹㅌ': 'ㄾ',
  'ㄹㅍ': 'ㄿ',
  'ㄹㅎ': 'ㅀ',
  'ㅂㅅ': 'ㅄ',
} as const satisfies Readonly<Record<string, Jongseong>>

const CONTINUATIONS = {
  'ㄱ': ['ㅅ'],
  'ㄴ': ['ㅈ', 'ㅎ'],
  'ㄷ': [],
  'ㄹ': ['ㄱ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅌ', 'ㅍ', 'ㅎ'],
  'ㅁ': [],
  'ㅂ': ['ㅅ'],
  'ㅅ': [],
  'ㅇ': [],
  'ㅈ': [],
  'ㅊ': [],
  'ㅋ': [],
  'ㅌ': [],
  'ㅍ': [],
  'ㅎ': [],
} as const satisfies Readonly<Record<BatchimClick, readonly BatchimClick[]>>

function boundsError(
  field: ComposeError['field'],
  index: number,
  maximum: number,
): ComposerResult<never, ComposeError> {
  return {
    ok: false,
    error: { code: 'INDEX_OUT_OF_BOUNDS', field, index, minimum: 0, maximum },
  }
}

export function composeSyllable(
  choseongIndex: number,
  jungseongIndex: number,
  jongseongIndex = 0,
): ComposerResult<string, ComposeError> {
  if (!Number.isInteger(choseongIndex) || choseongIndex < 0 || choseongIndex >= CHOSEONG.length) {
    return boundsError('choseong', choseongIndex, CHOSEONG.length - 1)
  }
  if (!Number.isInteger(jungseongIndex) || jungseongIndex < 0 || jungseongIndex >= JUNGSEONG.length) {
    return boundsError('jungseong', jungseongIndex, JUNGSEONG.length - 1)
  }
  if (!Number.isInteger(jongseongIndex) || jongseongIndex < 0 || jongseongIndex >= JONGSEONG.length) {
    return boundsError('jongseong', jongseongIndex, JONGSEONG.length - 1)
  }

  const codePoint = HANGUL_BASE
    + ((choseongIndex * JUNGSEONG_COUNT) + jungseongIndex) * JONGSEONG_COUNT
    + jongseongIndex
  return { ok: true, value: String.fromCodePoint(codePoint) }
}

export function combineBatchim(
  first: BatchimClick,
  second: BatchimClick,
): ComposerResult<Jongseong, BatchimError> {
  const cluster = DOUBLE_BATCHIM[`${first}${second}` as keyof typeof DOUBLE_BATCHIM]
  return cluster === undefined
    ? { ok: false, error: { code: 'INVALID_BATCHIM_PAIR', first, second } }
    : { ok: true, value: cluster }
}

export function validBatchimContinuations(first: BatchimClick): readonly BatchimClick[] {
  return CONTINUATIONS[first]
}

export function jongseongIndexOf(jamo: Jongseong): number {
  return JONGSEONG.indexOf(jamo)
}

