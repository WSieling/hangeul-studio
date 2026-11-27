export type AccuracyBand = 'Excellent' | 'Good' | 'Developing' | 'Try again'

export interface AccuracyResult {
  score: number
  band: AccuracyBand
  tokenScore: number
  characterScore: number
}

export function normalizeEnglish(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/\b(can't)\b/gu, 'cannot')
    .replace(/\b(won't)\b/gu, 'will not')
    .replace(/\b(\w+)'re\b/gu, '$1 are')
    .replace(/\b(\w+)'ve\b/gu, '$1 have')
    .replace(/\b(\w+)'ll\b/gu, '$1 will')
    .replace(/\b(\w+)'m\b/gu, '$1 am')
    .replace(/\b(\w+)n't\b/gu, '$1 not')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

export function scoreBackTranslation(
  expected: string,
  actual: string,
): AccuracyResult {
  const normalizedExpected = normalizeEnglish(expected)
  const normalizedActual = normalizeEnglish(actual)
  if (!normalizedExpected || !normalizedActual) {
    return { score: 0, band: 'Try again', tokenScore: 0, characterScore: 0 }
  }

  const tokenScore = tokenF1(
    normalizedExpected.split(' '),
    normalizedActual.split(' '),
  )
  const characterScore = editSimilarity(normalizedExpected, normalizedActual)
  const score = Math.round((tokenScore * 0.65 + characterScore * 0.35) * 100)

  return {
    score,
    band:
      score >= 90
        ? 'Excellent'
        : score >= 75
          ? 'Good'
          : score >= 50
            ? 'Developing'
            : 'Try again',
    tokenScore,
    characterScore,
  }
}

function tokenF1(expected: string[], actual: string[]): number {
  const remaining = new Map<string, number>()
  for (const token of expected) {
    remaining.set(token, (remaining.get(token) ?? 0) + 1)
  }

  let matches = 0
  for (const token of actual) {
    const count = remaining.get(token) ?? 0
    if (count > 0) {
      matches += 1
      remaining.set(token, count - 1)
    }
  }

  const precision = matches / actual.length
  const recall = matches / expected.length
  return precision + recall === 0
    ? 0
    : (2 * precision * recall) / (precision + recall)
}

function editSimilarity(expected: string, actual: string): number {
  const previous = Array.from({ length: actual.length + 1 }, (_, index) => index)
  for (let left = 1; left <= expected.length; left += 1) {
    let diagonal = previous[0]
    previous[0] = left
    for (let right = 1; right <= actual.length; right += 1) {
      const above = previous[right]
      previous[right] = Math.min(
        previous[right] + 1,
        previous[right - 1] + 1,
        diagonal + (expected[left - 1] === actual[right - 1] ? 0 : 1),
      )
      diagonal = above
    }
  }
  return 1 - previous[actual.length] / Math.max(expected.length, actual.length)
}
