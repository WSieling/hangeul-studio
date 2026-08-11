import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  vocabularyApi,
  type SaveVocabularyEntry,
  type VocabularyEntry,
} from '../../api/vocabulary'
import { SaveEntryModal } from './SaveEntryModal'

const savedEntry: VocabularyEntry = {
  id: 4,
  koreanText: '사과',
  englishMeaning: 'apple',
  romanization: 'sagwa',
  pronunciationNotes: '',
  tags: ['food'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

function translation(body: unknown, ok = true) {
  return {
    ok,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response
}

function successfulTranslation(text = 'apple') {
  return translation({
    configured: true,
    success: true,
    sourceLanguage: 'ko',
    targetLanguage: 'en',
    sourceText: '사과',
    translatedText: text,
    error: null,
  })
}

function renderCreate(
  onSaved = vi.fn(),
  onClose = vi.fn(),
  koreanText = '사과',
) {
  render(
    <SaveEntryModal
      initialKoreanText={koreanText}
      onSaved={onSaved}
      onClose={onClose}
    />,
  )
  return { onSaved, onClose }
}

describe('SaveEntryModal', () => {
  beforeEach(() => {
    vi.spyOn(vocabularyApi, 'listTags').mockResolvedValue(['food', 'travel'])
    vi.spyOn(vocabularyApi, 'create').mockResolvedValue(savedEntry)
    vi.spyOn(vocabularyApi, 'update').mockResolvedValue(savedEntry)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('prefills create fields and automatically translates the opening snapshot', async () => {
    const fetchMock = vi.fn().mockResolvedValue(successfulTranslation())
    vi.stubGlobal('fetch', fetchMock)
    renderCreate()

    expect(screen.getByLabelText('Korean text')).toHaveValue('사과')
    expect(screen.getByLabelText('Romanization')).toHaveValue('sa-gwa')
    await waitFor(() => expect(screen.getByLabelText('English meaning')).toHaveValue('apple'))
    expect(fetchMock).toHaveBeenCalledWith('/api/translation', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: '사과' }),
    })
  })

  it('keeps romanization editable and does not overwrite English edited during translation', async () => {
    let resolveTranslation!: (value: Response) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveTranslation = resolve
      }),
    ))
    const user = userEvent.setup()
    renderCreate()

    await user.clear(screen.getByLabelText('Romanization'))
    await user.type(screen.getByLabelText('Romanization'), 'custom')
    await user.type(screen.getByLabelText('English meaning'), 'manual')
    resolveTranslation(successfulTranslation('automatic'))

    await screen.findByText(/New translation:/)
    expect(screen.getByLabelText('English meaning')).toHaveValue('manual')
    await user.click(screen.getByRole('button', { name: 'Replace English meaning' }))
    expect(screen.getByLabelText('English meaning')).toHaveValue('automatic')
    expect(screen.getByLabelText('Romanization')).toHaveValue('custom')
  })

  it('allows manual saving when translation is not configured', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(translation({
      configured: false,
      success: false,
      error: {
        code: 'translation_not_configured',
        message: 'Translation is not configured.',
      },
    })))
    const user = userEvent.setup()
    renderCreate()

    expect(await screen.findByText(/Translation is not configured/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('English meaning'), 'apple')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))

    expect(vocabularyApi.create).toHaveBeenCalledWith(expect.objectContaining({
      englishMeaning: 'apple',
    }))
  })

  it('shows translation failure and retries without replacing a manual meaning', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(successfulTranslation('automatic'))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderCreate()

    expect(await screen.findByText(/Translation failed/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('English meaning'), 'manual')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText(/New translation:/)
    expect(screen.getByLabelText('English meaning')).toHaveValue('manual')
  })

  it('selects prior tags, creates normalized tags, deduplicates, and removes chips', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(successfulTranslation()))
    const user = userEvent.setup()
    renderCreate()
    const input = await screen.findByRole('combobox', { name: 'Tags' })

    await user.click(input)
    await user.type(input, 'fo')
    await user.keyboard('{ArrowDown}{Enter}')
    await user.type(input, '  NEW Tag{Enter}')
    await user.type(input, 'FOOD{Enter}')

    expect(screen.getByText('new tag')).toBeInTheDocument()
    expect(screen.getAllByText('food')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Remove food tag' }))
    expect(screen.queryByRole('button', { name: 'Remove food tag' })).not.toBeInTheDocument()
  })

  it('shows every existing tag in the scrollable suggestion list', async () => {
    const suggestions = Array.from(
      { length: 14 },
      (_, index) => `tag-${String(index + 1).padStart(2, '0')}`,
    )
    vi.mocked(vocabularyApi.listTags).mockResolvedValueOnce(suggestions)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(successfulTranslation()))
    const user = userEvent.setup()
    renderCreate()

    await user.click(await screen.findByRole('combobox', { name: 'Tags' }))

    expect(screen.getAllByRole('option')).toHaveLength(14)
    expect(screen.getByRole('option', { name: 'tag-14' })).toBeInTheDocument()
  })

  it('validates required fields and displays structured API field errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(successfulTranslation()))
    const user = userEvent.setup()
    renderCreate()
    await waitFor(() => expect(screen.getByLabelText('English meaning')).toHaveValue('apple'))

    await user.clear(screen.getByLabelText('Romanization'))
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    expect(screen.getByText('Romanization is required.')).toBeInTheDocument()
    expect(vocabularyApi.create).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Romanization'), 'sagwa')
    vi.mocked(vocabularyApi.create).mockRejectedValueOnce(new ApiError(
      'Validation failed.',
      422,
      { englishMeaning: ['English meaning was rejected.'] },
    ))
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Validation failed.')
    expect(screen.getByText('English meaning was rejected.')).toBeInTheDocument()
  })

  it('keeps the save dialog open and displays duplicate conflicts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(successfulTranslation()))
    vi.mocked(vocabularyApi.create).mockRejectedValueOnce(new ApiError(
      'A vocabulary entry with the same Korean text already exists.',
      409,
      null,
    ))
    const user = userEvent.setup()
    renderCreate()
    await waitFor(() => expect(screen.getByLabelText('English meaning')).toHaveValue('apple'))

    await user.click(screen.getByRole('button', { name: 'Save entry' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('already exists')
    expect(screen.getByRole('dialog', { name: 'Save to vocabulary' }))
      .toBeInTheDocument()
    expect(screen.getByLabelText('English meaning')).toHaveValue('apple')
  })

  it('submits a normalized create payload, closes, and returns the saved entry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(successfulTranslation()))
    const user = userEvent.setup()
    const { onSaved, onClose } = renderCreate()
    await waitFor(() => expect(screen.getByLabelText('English meaning')).toHaveValue('apple'))

    await user.type(screen.getByLabelText('Pronunciation notes (optional)'), '  note  ')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))

    const expected: SaveVocabularyEntry = {
      koreanText: '사과',
      englishMeaning: 'apple',
      romanization: 'sa-gwa',
      pronunciationNotes: 'note',
      tags: [],
    }
    expect(vocabularyApi.create).toHaveBeenCalledWith(expected)
    expect(onSaved).toHaveBeenCalledWith(savedEntry)
    expect(onClose).toHaveBeenCalled()
  })

  it('bulk saves blank entries, resets the form, and remains open', async () => {
    const onSaved = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(
      <SaveEntryModal
        initialKoreanText=""
        keepOpenAfterSave
        onSaved={onSaved}
        onClose={onClose}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Bulk save vocabulary' }))
      .toBeInTheDocument()
    expect(screen.getByLabelText('Korean text')).toHaveValue('')
    expect(screen.getByLabelText('Romanization')).toHaveValue('')
    expect(screen.getByLabelText('English meaning')).toHaveValue('')

    await user.type(screen.getByLabelText('Korean text'), '사과')
    expect(screen.getByLabelText('Romanization')).toHaveValue('sa-gwa')
    await user.type(screen.getByLabelText('English meaning'), 'apple')
    await user.click(screen.getByRole('button', { name: 'Save and add another' }))

    expect(vocabularyApi.create).toHaveBeenCalledWith({
      koreanText: '사과',
      englishMeaning: 'apple',
      romanization: 'sa-gwa',
      pronunciationNotes: '',
      tags: [],
    })
    expect(onSaved).toHaveBeenCalledWith(savedEntry)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Bulk save vocabulary' }))
      .toBeInTheDocument()
    expect(screen.getByText('Saved “사과”. Enter another entry.'))
      .toBeInTheDocument()
    expect(screen.getByLabelText('Korean text')).toHaveValue('')
    expect(screen.getByLabelText('Romanization')).toHaveValue('')
    expect(screen.getByLabelText('English meaning')).toHaveValue('')
  })

  it('stops regenerating romanization after it is manually edited', async () => {
    const user = userEvent.setup()
    render(
      <SaveEntryModal
        initialKoreanText=""
        keepOpenAfterSave
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    await user.type(screen.getByLabelText('Korean text'), '한국어')
    expect(screen.getByLabelText('Romanization')).toHaveValue('han-gu-geo')

    await user.clear(screen.getByLabelText('Romanization'))
    await user.type(screen.getByLabelText('Romanization'), 'custom')
    await user.type(screen.getByLabelText('Korean text'), ' 공부')

    expect(screen.getByLabelText('Romanization')).toHaveValue('custom')
  })

  it('prefills edit mode, skips automatic translation, and updates the entry', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const onSaved = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(
      <SaveEntryModal
        mode="edit"
        entry={savedEntry}
        onSaved={onSaved}
        onClose={onClose}
      />,
    )

    expect(screen.getByLabelText('English meaning')).toHaveValue('apple')
    expect(screen.getByText('Existing meaning retained.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('English meaning'))
    await user.type(screen.getByLabelText('English meaning'), 'fruit')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(vocabularyApi.update).toHaveBeenCalledWith(
      4,
      expect.objectContaining({ englishMeaning: 'fruit' }),
    )
    expect(vocabularyApi.create).not.toHaveBeenCalled()
  })

  it('keeps saving available when prior tags cannot be loaded', async () => {
    vi.mocked(vocabularyApi.listTags).mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(successfulTranslation()))
    const user = userEvent.setup()
    renderCreate()

    expect(await screen.findByText(/Previous tags are unavailable/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('English meaning')).toHaveValue('apple'))
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    expect(vocabularyApi.create).toHaveBeenCalled()
  })
})
