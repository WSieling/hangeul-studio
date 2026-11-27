import { describe, expect, it } from 'vitest'
import { normalizeEnglish, scoreBackTranslation } from './accuracy'

describe('back-translation accuracy', () => {
  it('normalizes punctuation, case, whitespace, and contractions', () => {
    expect(normalizeEnglish("  I CAN'T go! ")).toBe('i cannot go')
    expect(scoreBackTranslation('Hello, world!', 'hello world').score).toBe(100)
  })

  it('awards partial credit for missing and slightly changed words', () => {
    const partial = scoreBackTranslation(
      'I am going to school today',
      'I am going school',
    )

    expect(partial.score).toBeGreaterThanOrEqual(50)
    expect(partial.score).toBeLessThan(100)
  })

  it('scores unrelated and empty translations poorly', () => {
    expect(scoreBackTranslation('apple', 'train station').score).toBeLessThan(25)
    expect(scoreBackTranslation('apple', '').score).toBe(0)
  })
})
