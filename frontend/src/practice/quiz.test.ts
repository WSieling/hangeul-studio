import { describe, expect, it } from 'vitest'
import type { VocabularyEntry } from '../api/vocabulary'
import {
  countUniqueMeanings,
  createPracticeQuestion,
  createQuestionDeck,
  getEligiblePracticeEntries,
  normalizeMeaning,
} from './quiz'

function entry(
  id: number,
  koreanText: string,
  englishMeaning: string,
): VocabularyEntry {
  return {
    id,
    koreanText,
    englishMeaning,
    romanization: `romanization-${id}`,
    pronunciationNotes: '',
    tags: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }
}

describe('practice quiz engine', () => {
  it('normalizes meanings and excludes incomplete entries', () => {
    const entries = [
      entry(1, '사과', ' Apple '),
      entry(2, '', 'travel'),
      entry(3, '책', '  '),
    ]

    expect(normalizeMeaning(' Apple ')).toBe('apple')
    expect(getEligiblePracticeEntries(entries).map((item) => item.id)).toEqual([1])
  })

  it('caps choices at 20, includes the answer, and removes duplicate meanings', () => {
    const entries = [
      entry(1, '사과', 'Apple'),
      entry(2, '애플', ' apple '),
      ...Array.from({ length: 24 }, (_, index) =>
        entry(index + 3, `단어${index}`, `Meaning ${index}`),
      ),
    ]

    const question = createPracticeQuestion(entries[0], entries, () => 0)

    expect(question.choices).toHaveLength(20)
    expect(question.choices.filter((choice) => choice.key === 'apple')).toHaveLength(1)
    expect(new Set(question.choices.map((choice) => choice.key)).size).toBe(20)
  })

  it('uses every available distinct meaning for a small vocabulary', () => {
    const entries = [
      entry(1, '사과', 'apple'),
      entry(2, '여행', 'travel'),
      entry(3, '책', 'book'),
    ]

    const question = createPracticeQuestion(entries[0], entries, () => 0)

    expect(question.choices.map((choice) => choice.key).sort()).toEqual([
      'apple',
      'book',
      'travel',
    ])
    expect(countUniqueMeanings(entries)).toBe(3)
  })

  it('builds a full deterministic cycle and avoids a boundary repeat', () => {
    const entries = [
      entry(1, '하나', 'one'),
      entry(2, '둘', 'two'),
      entry(3, '셋', 'three'),
    ]
    const firstDeck = createQuestionDeck(entries, () => 0)
    const nextDeck = createQuestionDeck(
      entries,
      () => 0,
      firstDeck[firstDeck.length - 1].id,
    )

    expect(firstDeck.map((item) => item.id).sort()).toEqual([1, 2, 3])
    expect(nextDeck.map((item) => item.id).sort()).toEqual([1, 2, 3])
    expect(nextDeck[0].id).not.toBe(firstDeck[firstDeck.length - 1].id)
  })
})
