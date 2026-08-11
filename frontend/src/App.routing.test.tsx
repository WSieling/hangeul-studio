import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { vocabularyApi, type VocabularyEntry } from './api/vocabulary'
import App from './App'

function CurrentPath() {
  return <output aria-label="Current path">{useLocation().pathname}</output>
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <CurrentPath />
    </MemoryRouter>,
  )
}

describe('application routing and workspace layout', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    vi.spyOn(vocabularyApi, 'list').mockResolvedValue([])
    vi.spyOn(vocabularyApi, 'listTags').mockResolvedValue([])
  })

  it('redirects the root path to the composer', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <App />
        <CurrentPath />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByLabelText('Current path')).toHaveTextContent('/composer')
    })
    expect(screen.getByRole('heading', { name: 'Compose Hangul' })).toBeInTheDocument()
    const workspace = container.querySelector('.workspace-grid')
    expect(workspace).toContainElement(screen.getByRole('heading', { name: 'Compose Hangul' }))
    expect(workspace).toContainElement(screen.getByRole('heading', { name: 'Listen and repeat' }))
    expect(screen.queryByText('Grow your vocabulary')).not.toBeInTheDocument()
  })

  it('uses active route links and preserves composed text across navigation', async () => {
    const user = userEvent.setup()
    renderAt('/composer')

    const composerLink = screen.getByRole('link', { name: 'Composer' })
    expect(composerLink).toHaveAttribute('aria-current', 'page')

    fireEvent.change(screen.getByLabelText('Composed Korean text'), {
      target: { value: '안녕하세요' },
    })
    await user.click(screen.getByRole('link', { name: 'Vocabulary' }))

    expect(screen.getByRole('heading', { name: 'Vocabulary' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Vocabulary' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getByRole('link', { name: 'Composer' }))
    expect(screen.getByLabelText('Composed Korean text')).toHaveValue('안녕하세요')
  })

  it('renders the dedicated vocabulary page at its direct route', async () => {
    renderAt('/vocabulary')

    expect(await screen.findByRole('heading', { name: 'Your vocabulary is empty' }))
      .toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search vocabulary' }))
      .toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Vocabulary' }))
      .toHaveAttribute('aria-current', 'page')
  })

  it('renders the dedicated practice page at its direct route', async () => {
    vi.mocked(vocabularyApi.list).mockResolvedValue([
      {
        id: 1,
        koreanText: '사과',
        englishMeaning: 'apple',
        romanization: 'sagwa',
        pronunciationNotes: '',
        tags: ['food'],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 2,
        koreanText: '여행',
        englishMeaning: 'travel',
        romanization: 'yeohaeng',
        pronunciationNotes: '',
        tags: ['activity'],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ])
    renderAt('/practice')

    expect(await screen.findByRole('heading', { name: 'Practice' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practice' }))
      .toHaveAttribute('aria-current', 'page')
    expect(screen.getByLabelText('English answer choices')).toBeInTheDocument()
  })

  it('loads vocabulary text into the composer and focuses Create', async () => {
    vi.mocked(vocabularyApi.list).mockResolvedValue([{
      id: 12,
      koreanText: '연습',
      englishMeaning: 'practice',
      romanization: 'yeonseup',
      pronunciationNotes: '',
      tags: ['study'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }])
    const user = userEvent.setup()
    renderAt('/vocabulary')

    await user.click(await screen.findByRole('button', {
      name: 'Load 연습 into composer',
    }))

    expect(screen.getByLabelText('Current path')).toHaveTextContent('/composer')
    expect(screen.getByLabelText('Composed Korean text')).toHaveValue('연습')
    expect(screen.getByLabelText('Composed Korean text')).toHaveFocus()
  })

  it('opens the save modal only for nonblank composed text', async () => {
    renderAt('/composer')
    const saveButton = screen.getByRole('button', { name: 'Save' })

    expect(saveButton).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Composed Korean text'), {
      target: { value: '  한글  ' },
    })
    expect(saveButton).toBeEnabled()

    await userEvent.click(saveButton)
    expect(screen.getByRole('dialog', { name: 'Save to vocabulary' })).toBeInTheDocument()
    expect(screen.getByLabelText('Korean text')).toHaveValue('한글')
  })

  it('opens bulk save with blank fields regardless of composed text', async () => {
    const user = userEvent.setup()
    renderAt('/composer')
    fireEvent.change(screen.getByLabelText('Composed Korean text'), {
      target: { value: '한글' },
    })

    await user.click(screen.getByRole('button', { name: 'Bulk save' }))

    expect(screen.getByRole('dialog', { name: 'Bulk save vocabulary' }))
      .toBeInTheDocument()
    expect(screen.getByLabelText('Korean text')).toHaveValue('')
    expect(screen.getByLabelText('Romanization')).toHaveValue('')
    expect(screen.getByLabelText('English meaning')).toHaveValue('')
  })

  it('confirms a successful save without clearing the composer', async () => {
    const entry: VocabularyEntry = {
      id: 9,
      koreanText: '한글',
      englishMeaning: 'Korean writing',
      romanization: 'hangeul',
      pronunciationNotes: '',
      tags: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }
    vi.spyOn(vocabularyApi, 'listTags').mockResolvedValue([])
    vi.spyOn(vocabularyApi, 'create').mockResolvedValue(entry)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        configured: true,
        success: true,
        translatedText: 'Korean writing',
      }),
    }))
    const user = userEvent.setup()
    renderAt('/composer')
    fireEvent.change(screen.getByLabelText('Composed Korean text'), {
      target: { value: '한글' },
    })

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.getByLabelText('English meaning')).toHaveValue('Korean writing'),
    )
    await user.click(screen.getByRole('button', { name: 'Save entry' }))

    expect(await screen.findByText('Saved “한글” to vocabulary.')).toBeInTheDocument()
    expect(screen.getByLabelText('Composed Korean text')).toHaveValue('한글')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows useful links for unknown routes', () => {
    renderAt('/missing')

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Composer' })).toHaveAttribute(
      'href',
      '/composer',
    )
    expect(screen.getByRole('link', { name: 'Open Vocabulary' })).toHaveAttribute(
      'href',
      '/vocabulary',
    )
    expect(screen.getByRole('link', { name: 'Open Practice' })).toHaveAttribute(
      'href',
      '/practice',
    )
  })
})
