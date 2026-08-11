import { describe, expect, it } from 'vitest'
import {
  CHOSEONG,
  CHOSEONG_BUTTONS,
  JONGSEONG,
  JONGSEONG_BUTTONS,
  JUNGSEONG,
  JUNGSEONG_BUTTONS,
  combineBatchim,
  composeSyllable,
  jongseongIndexOf,
  validBatchimContinuations,
  type BatchimClick,
  type Jongseong,
} from '.'

describe('canonical Hangul tables and button metadata', () => {
  it('contains every Unicode composition index in canonical order', () => {
    expect(CHOSEONG).toHaveLength(19)
    expect(JUNGSEONG).toHaveLength(21)
    expect(JONGSEONG).toHaveLength(28)
    expect(JONGSEONG[0]).toBeNull()
    expect(CHOSEONG_BUTTONS.map(({ jamo }) => jamo)).toEqual(CHOSEONG)
    expect(JUNGSEONG_BUTTONS.map(({ jamo }) => jamo)).toEqual(JUNGSEONG)
    expect(JONGSEONG_BUTTONS.map(({ jamo }) => jamo)).toEqual(JONGSEONG.slice(1))
  })

  it('marks tense initials and compound vowels for dedicated buttons', () => {
    expect(CHOSEONG_BUTTONS.filter(({ isTense }) => isTense).map(({ jamo }) => jamo))
      .toEqual(['ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ'])
    expect(JUNGSEONG_BUTTONS.filter(({ isCompound }) => isCompound).map(({ jamo }) => jamo))
      .toEqual(['ㅘ', 'ㅙ', 'ㅚ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅢ'])
    expect(JUNGSEONG_BUTTONS[9].components).toEqual(['ㅗ', 'ㅏ'])
  })
})

describe('composeSyllable', () => {
  it.each([
    [0, 0, 0, '가'],
    [2, 0, 4, '난'],
    [11, 20, 0, '이'],
    [18, 0, 4, '한'],
    [0, 0, 1, '각'],
    [18, 20, 27, '힣'],
  ])('composes (%i, %i, %i) as %s', (initial, vowel, final, expected) => {
    expect(composeSyllable(initial, vowel, final)).toEqual({ ok: true, value: expected })
  })

  it.each([
    ['choseong', -1, 0, 0, -1, 18],
    ['choseong', 19, 0, 0, 19, 18],
    ['choseong', 1.5, 0, 0, 1.5, 18],
    ['jungseong', 0, -1, 0, -1, 20],
    ['jungseong', 0, 21, 0, 21, 20],
    ['jongseong', 0, 0, -1, -1, 27],
    ['jongseong', 0, 0, 28, 28, 27],
  ])('rejects invalid %s indices', (field, initial, vowel, final, index, maximum) => {
    expect(composeSyllable(initial, vowel, final)).toEqual({
      ok: false,
      error: {
        code: 'INDEX_OUT_OF_BOUNDS',
        field,
        index,
        minimum: 0,
        maximum,
      },
    })
  })
})

describe('double batchim', () => {
  const clusters: readonly (readonly [BatchimClick, BatchimClick, Jongseong])[] = [
    ['ㄱ', 'ㅅ', 'ㄳ'],
    ['ㄴ', 'ㅈ', 'ㄵ'],
    ['ㄴ', 'ㅎ', 'ㄶ'],
    ['ㄹ', 'ㄱ', 'ㄺ'],
    ['ㄹ', 'ㅁ', 'ㄻ'],
    ['ㄹ', 'ㅂ', 'ㄼ'],
    ['ㄹ', 'ㅅ', 'ㄽ'],
    ['ㄹ', 'ㅌ', 'ㄾ'],
    ['ㄹ', 'ㅍ', 'ㄿ'],
    ['ㄹ', 'ㅎ', 'ㅀ'],
    ['ㅂ', 'ㅅ', 'ㅄ'],
  ]

  it.each(clusters)('combines %s + %s into %s', (first, second, cluster) => {
    expect(combineBatchim(first, second)).toEqual({ ok: true, value: cluster })
    expect(JONGSEONG[jongseongIndexOf(cluster)]).toBe(cluster)
  })

  it.each([
    ['ㄱ', 'ㄱ'],
    ['ㄴ', 'ㅅ'],
    ['ㄹ', 'ㅈ'],
    ['ㅂ', 'ㅎ'],
    ['ㅅ', 'ㄱ'],
  ] as const)('rejects invalid pair %s + %s without throwing', (first, second) => {
    expect(combineBatchim(first, second)).toEqual({
      ok: false,
      error: { code: 'INVALID_BATCHIM_PAIR', first, second },
    })
  })

  it('exposes only valid second-click continuations', () => {
    expect(validBatchimContinuations('ㄱ')).toEqual(['ㅅ'])
    expect(validBatchimContinuations('ㄴ')).toEqual(['ㅈ', 'ㅎ'])
    expect(validBatchimContinuations('ㄹ')).toEqual(['ㄱ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅌ', 'ㅍ', 'ㅎ'])
    expect(validBatchimContinuations('ㅂ')).toEqual(['ㅅ'])
    expect(validBatchimContinuations('ㅅ')).toEqual([])
  })

  it('marks all and only the 11 final-consonant clusters in metadata', () => {
    expect(JONGSEONG_BUTTONS.filter(({ isCluster }) => isCluster).map(({ jamo }) => jamo))
      .toEqual(clusters.map(([, , cluster]) => cluster))
  })
})
