import type { VocabularyEntry } from '../api/vocabulary'

export type RandomSource = () => number

export interface PracticeChoice {
  key: string
  label: string
}

export interface PracticeQuestion {
  entry: VocabularyEntry
  correctKey: string
  choices: PracticeChoice[]
}

export function normalizeMeaning(value: string): string {
  return value.trim().toLocaleLowerCase()
}

export function getEligiblePracticeEntries(
  entries: VocabularyEntry[],
): VocabularyEntry[] {
  return entries.filter(
    (entry) =>
      entry.koreanText.trim().length > 0 &&
      normalizeMeaning(entry.englishMeaning).length > 0,
  )
}

export function countUniqueMeanings(entries: VocabularyEntry[]): number {
  return new Set(entries.map((entry) => normalizeMeaning(entry.englishMeaning))).size
}

export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ]
  }
  return shuffled
}

export function createQuestionDeck(
  entries: VocabularyEntry[],
  random: RandomSource = Math.random,
  previousEntryId?: number,
): VocabularyEntry[] {
  const deck = shuffle(getEligiblePracticeEntries(entries), random)
  if (
    deck.length > 1 &&
    previousEntryId !== undefined &&
    deck[0]?.id === previousEntryId
  ) {
    const replacementIndex = deck.findIndex((entry) => entry.id !== previousEntryId)
    ;[deck[0], deck[replacementIndex]] = [
      deck[replacementIndex],
      deck[0],
    ]
  }
  return deck
}

export function createPracticeQuestion(
  entry: VocabularyEntry,
  allEntries: VocabularyEntry[],
  random: RandomSource = Math.random,
  maximumChoices = 20,
): PracticeQuestion {
  const correctKey = normalizeMeaning(entry.englishMeaning)
  const uniqueMeanings = new Map<string, string>()

  for (const candidate of getEligiblePracticeEntries(allEntries)) {
    const key = normalizeMeaning(candidate.englishMeaning)
    if (key !== correctKey && !uniqueMeanings.has(key)) {
      uniqueMeanings.set(key, candidate.englishMeaning.trim())
    }
  }

  const distractors = shuffle(
    [...uniqueMeanings].map(([key, label]) => ({ key, label })),
    random,
  ).slice(0, Math.max(0, maximumChoices - 1))

  return {
    entry,
    correctKey,
    choices: shuffle(
      [
        {
          key: correctKey,
          label: entry.englishMeaning.trim(),
        },
        ...distractors,
      ],
      random,
    ),
  }
}
