export interface VocabularyEntry {
  id: number
  koreanText: string
  englishMeaning: string
  romanization: string
  pronunciationNotes: string
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface SaveVocabularyEntry {
  koreanText: string
  englishMeaning: string
  romanization: string
  pronunciationNotes: string
  tags: string[]
}

export interface VocabularyFilters {
  search?: string
  tag?: string
}

interface ApiErrorBody {
  error?: string
  errors?: Record<string, string[]> | null
}

export class ApiError extends Error {
  readonly status: number
  readonly validationErrors: Record<string, string[]>

  constructor(
    message: string,
    status: number,
    validationErrors: Record<string, string[]> | null = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.validationErrors = validationErrors ?? {}
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })

  if (!response.ok) {
    let body: ApiErrorBody = {}
    try {
      body = (await response.json()) as ApiErrorBody
    } catch {
      // A non-JSON server error still needs to surface with its HTTP status.
    }

    throw new ApiError(
      body.error ?? `The request failed with status ${response.status}.`,
      response.status,
      body.errors ?? {},
    )
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

function buildQuery(filters: VocabularyFilters): string {
  const query = new URLSearchParams()
  if (filters.search?.trim()) {
    query.set('search', filters.search.trim())
  }
  if (filters.tag?.trim()) {
    query.set('tag', filters.tag.trim())
  }

  const queryString = query.toString()
  return queryString ? `?${queryString}` : ''
}

export const vocabularyApi = {
  list(filters: VocabularyFilters = {}): Promise<VocabularyEntry[]> {
    return request(`/api/entries${buildQuery(filters)}`)
  },

  listTags(): Promise<string[]> {
    return request('/api/tags')
  },

  get(id: number): Promise<VocabularyEntry> {
    return request(`/api/entries/${id}`)
  },

  create(entry: SaveVocabularyEntry): Promise<VocabularyEntry> {
    return request('/api/entries', {
      method: 'POST',
      body: JSON.stringify(entry),
    })
  },

  update(id: number, entry: SaveVocabularyEntry): Promise<VocabularyEntry> {
    return request(`/api/entries/${id}`, {
      method: 'PUT',
      body: JSON.stringify(entry),
    })
  },

  delete(id: number): Promise<void> {
    return request(`/api/entries/${id}`, { method: 'DELETE' })
  },
}
