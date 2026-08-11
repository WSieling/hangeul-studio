import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  vocabularyApi,
  type SaveVocabularyEntry,
  type VocabularyEntry,
} from './vocabulary'

const savedEntry: VocabularyEntry = {
  id: 7,
  koreanText: '사과',
  englishMeaning: 'Apple',
  romanization: 'sagwa',
  pronunciationNotes: '',
  tags: ['food'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

const newEntry: SaveVocabularyEntry = {
  koreanText: '사과',
  englishMeaning: 'Apple',
  romanization: 'sagwa',
  pronunciationNotes: '',
  tags: ['food'],
}

function response(options: {
  ok?: boolean
  status?: number
  body?: unknown
  jsonError?: unknown
}) {
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    json: options.jsonError === undefined
      ? vi.fn().mockResolvedValue(options.body)
      : vi.fn().mockRejectedValue(options.jsonError),
  } as unknown as Response
}

describe('vocabularyApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('trims and URL-encodes list filters without adding empty query values', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ body: [] }))
    vi.stubGlobal('fetch', fetchMock)

    await vocabularyApi.list({
      search: '  빨간 사과  ',
      tag: '  fresh & food  ',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/entries?search=%EB%B9%A8%EA%B0%84+%EC%82%AC%EA%B3%BC&tag=fresh+%26+food',
      {
        headers: { Accept: 'application/json' },
      },
    )

    await vocabularyApi.list({ search: ' ', tag: '\n' })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/entries', {
      headers: { Accept: 'application/json' },
    })
  })

  it('uses the expected paths, methods, JSON body, and content headers', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ body: savedEntry }))
      .mockResolvedValueOnce(response({ body: ['food'] }))
      .mockResolvedValueOnce(response({ body: savedEntry }))
      .mockResolvedValueOnce(response({ body: savedEntry }))
      .mockResolvedValueOnce(response({ status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await vocabularyApi.get(7)
    await vocabularyApi.listTags()
    await vocabularyApi.create(newEntry)
    await vocabularyApi.update(7, newEntry)
    await vocabularyApi.delete(7)

    expect(fetchMock.mock.calls).toEqual([
      ['/api/entries/7', { headers: { Accept: 'application/json' } }],
      ['/api/tags', { headers: { Accept: 'application/json' } }],
      ['/api/entries', {
        method: 'POST',
        body: JSON.stringify(newEntry),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      }],
      ['/api/entries/7', {
        method: 'PUT',
        body: JSON.stringify(newEntry),
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      }],
      ['/api/entries/7', {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      }],
    ])
  })

  it('surfaces JSON API messages and structured validation errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      ok: false,
      status: 422,
      body: {
        error: 'Validation failed.',
        errors: { koreanText: ['Korean text is required.'] },
      },
    })))

    const error = await vocabularyApi.create(newEntry).catch((caught) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      name: 'ApiError',
      message: 'Validation failed.',
      status: 422,
      validationErrors: { koreanText: ['Korean text is required.'] },
    })
  })

  it('falls back to an HTTP status message for non-JSON failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      ok: false,
      status: 503,
      jsonError: new SyntaxError('not JSON'),
    })))

    await expect(vocabularyApi.list()).rejects.toMatchObject({
      message: 'The request failed with status 503.',
      status: 503,
      validationErrors: {},
    })
  })

  it('normalizes null field errors from conflict responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      ok: false,
      status: 409,
      body: {
        error: 'A matching vocabulary entry already exists.',
        errors: null,
      },
    })))

    await expect(vocabularyApi.create(newEntry)).rejects.toMatchObject({
      message: 'A matching vocabulary entry already exists.',
      status: 409,
      validationErrors: {},
    })
  })
})
