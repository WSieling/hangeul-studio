import { describe, expect, it } from 'vitest'
import {
  REVISED_ROMANIZATION_LIMITATIONS,
  romanizeRevised,
} from '.'

describe('romanizeRevised', () => {
  it.each([
    ['가', 'ga'],
    ['나', 'na'],
    ['다', 'da'],
    ['라', 'ra'],
    ['마', 'ma'],
    ['바', 'ba'],
    ['사', 'sa'],
    ['아', 'a'],
    ['자', 'ja'],
    ['차', 'cha'],
    ['카', 'ka'],
    ['타', 'ta'],
    ['파', 'pa'],
    ['하', 'ha'],
    ['까', 'kka'],
    ['따', 'tta'],
    ['빠', 'ppa'],
    ['싸', 'ssa'],
    ['짜', 'jja'],
  ])('maps the basic syllable %s to %s', (source, expected) => {
    expect(romanizeRevised(source)).toBe(expected)
  })

  it.each([
    ['과', 'gwa'],
    ['괘', 'gwae'],
    ['괴', 'goe'],
    ['궈', 'gwo'],
    ['궤', 'gwe'],
    ['귀', 'gwi'],
    ['의', 'ui'],
  ])('maps the compound vowel in %s to %s', (source, expected) => {
    expect(romanizeRevised(source)).toBe(expected)
  })

  it.each([
    ['각', 'gak'],
    ['간', 'gan'],
    ['갇', 'gat'],
    ['갈', 'gal'],
    ['감', 'gam'],
    ['갑', 'gap'],
    ['강', 'gang'],
    ['값', 'gap'],
  ])('maps the batchim in %s to %s', (source, expected) => {
    expect(romanizeRevised(source)).toBe(expected)
  })

  it.each([
    ['국어', 'gu-geo'],
    ['옷이', 'o-si'],
    ['같이', 'ga-chi'],
    ['읽어', 'il-geo'],
    ['많아', 'ma-na'],
    ['싫어', 'si-reo'],
    ['국물', 'gung-mul'],
    ['앞니', 'am-ni'],
    ['신라', 'sil-la'],
    ['설날', 'seol-lal'],
    ['좋다', 'jo-ta'],
    ['많고', 'man-ko'],
    ['닳지', 'dal-chi'],
  ])('applies a contextual rule in %s as %s', (source, expected) => {
    expect(romanizeRevised(source)).toBe(expected)
  })

  it.each([
    ['안녕하세요', 'an-nyeong-ha-se-yo'],
    ['한국어 공부', 'han-gu-geo gong-bu'],
    ['서울 특별시', 'seo-ul teuk-byeol-si'],
    ['한글, English 123!', 'han-geul, English 123!'],
    ['가격: ₩5,000 (VAT 포함)', 'ga-gyeok: ₩5,000 (VAT po-ham)'],
  ])('romanizes phrases and preserves non-Hangul in %s', (source, expected) => {
    expect(romanizeRevised(source)).toBe(expected)
  })

  it('does not apply pronunciation rules across punctuation or spaces', () => {
    expect(romanizeRevised('국 어 / 국-물')).toBe('guk eo / guk-mul')
  })

  it('publishes the important manual-editing limitations', () => {
    expect(REVISED_ROMANIZATION_LIMITATIONS).toEqual(expect.arrayContaining([
      expect.stringContaining('precomposed'),
      expect.stringContaining('adjacent'),
      expect.stringContaining('tensing'),
    ]))
  })
})
