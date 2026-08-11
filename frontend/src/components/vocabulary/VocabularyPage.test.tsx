import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  vocabularyApi,
  type VocabularyEntry,
} from '../../api/vocabulary'
import type { SpeechPlayer } from '../../speech'
import { VocabularyPage } from './VocabularyPage'

const entries: VocabularyEntry[] = [
  {
    id: 1,
    koreanText: '사과',
    englishMeaning: 'apple',
    romanization: 'sagwa',
    pronunciationNotes: 'Keep the g light.',
    tags: ['food', 'beginner'],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
  {
    id: 2,
    koreanText: '여행',
    englishMeaning: 'travel',
    romanization: 'yeohaeng',
    pronunciationNotes: '',
    tags: ['travel'],
    createdAt: '2026-01-03T00:00:00Z',
    updatedAt: '2026-01-03T00:00:00Z',
  },
]

const player: SpeechPlayer = {
  state: {
    status: 'ready',
    voices: [{
      default: true,
      lang: 'ko-KR',
      localService: true,
      name: 'Korean',
      voiceURI: 'ko',
    }] as SpeechSynthesisVoice[],
    selectedVoiceUri: 'ko',
    error: null,
  },
  settings: {
    rate: 0.85,
    pitch: 1,
    volume: 1,
    mode: 'full-text',
    repeatCount: 1,
  },
  supported: true,
  play: vi.fn(() => true),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  replay: vi.fn(() => true),
  selectVoice: vi.fn(() => true),
  setRate: vi.fn(),
  setPitch: vi.fn(),
  setVolume: vi.fn(),
  setMode: vi.fn(),
  setRepeatCount: vi.fn(),
}

vi.mock('../../speech', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../speech')>()
  return { ...actual, useSpeechPlayer: () => player }
})

function renderPage(onLoadIntoComposer = vi.fn()) {
  const result = render(
    <MemoryRouter initialEntries={['/vocabulary']}>
      <Routes>
        <Route
          path="/vocabulary"
          element={<VocabularyPage onLoadIntoComposer={onLoadIntoComposer} />}
        />
        <Route path="/composer" element={<h1>Composer destination</h1>} />
      </Routes>
    </MemoryRouter>,
  )
  return { ...result, onLoadIntoComposer }
}

describe('VocabularyPage', () => {
  beforeEach(() => {
    player.state = { ...player.state, status: 'ready', error: null }
    vi.mocked(player.play).mockClear()
    vi.mocked(player.stop).mockClear()
    vi.mocked(player.pause).mockClear()
    vi.mocked(player.resume).mockClear()
    vi.mocked(player.replay).mockClear()
    vi.spyOn(vocabularyApi, 'list').mockResolvedValue(entries)
    vi.spyOn(vocabularyApi, 'listTags').mockResolvedValue(['beginner', 'food', 'travel'])
    vi.spyOn(vocabularyApi, 'delete').mockResolvedValue()
    vi.spyOn(vocabularyApi, 'update').mockImplementation(async (id, entry) => ({
      ...entries.find((item) => item.id === id)!,
      ...entry,
    }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('loads tags and cards, applies search/select filters, refreshes, resets, and uses tag chips', async () => {
    const user = userEvent.setup()
    renderPage()

    expect(screen.getByText('Loading vocabulary…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '사과' })).toBeInTheDocument()
    expect(screen.getByText('sagwa')).toBeInTheDocument()
    expect(screen.getByText('apple')).toBeInTheDocument()
    expect(screen.getByText(/Keep the g light/)).toBeInTheDocument()
    expect(vocabularyApi.listTags).toHaveBeenCalledOnce()
    expect(vocabularyApi.list).toHaveBeenCalledWith({})

    await user.type(screen.getByRole('searchbox', { name: 'Search vocabulary' }), 'apple')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tag' }), 'food')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() =>
      expect(vocabularyApi.list).toHaveBeenLastCalledWith({ search: 'apple', tag: 'food' }),
    )

    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(vocabularyApi.list).toHaveBeenCalledTimes(3))

    await user.click(screen.getByRole('button', { name: 'Reset' }))
    await waitFor(() => expect(vocabularyApi.list).toHaveBeenLastCalledWith({}))

    await user.click(screen.getByRole('button', { name: 'travel' }))
    await waitFor(() =>
      expect(vocabularyApi.list).toHaveBeenLastCalledWith({ tag: 'travel' }),
    )
  })

  it('plays entries through one shared player, marks active playback, replaces playback, and exposes controls/settings', async () => {
    const user = userEvent.setup()
    vi.mocked(player.play).mockImplementation(() => {
      player.state = { ...player.state, status: 'playing' }
      return true
    })
    renderPage()
    await screen.findByRole('heading', { name: '사과' })

    await user.click(screen.getByRole('button', { name: 'Play 사과' }))
    expect(player.play).toHaveBeenCalledWith('사과')
    expect(screen.getByText('Playing')).toBeInTheDocument()
    expect(screen.getByLabelText('사과 vocabulary entry')).toHaveClass('vocabulary-card--active')

    await user.click(screen.getByRole('button', { name: 'Play 여행' }))
    expect(player.play).toHaveBeenLastCalledWith('여행')
    expect(screen.getByLabelText('여행 vocabulary entry')).toHaveClass('vocabulary-card--active')

    for (const label of ['Speech settings', 'Pause', 'Resume', 'Stop', 'Replay']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: 'Speech settings' }))
    expect(screen.getByRole('dialog', { name: 'Speech settings' })).toBeInTheDocument()
  })

  it('loads an entry into the shared composer state and navigates', async () => {
    const user = userEvent.setup()
    const { onLoadIntoComposer } = renderPage()
    await screen.findByRole('heading', { name: '사과' })

    await user.click(screen.getByRole('button', { name: 'Load 사과 into composer' }))

    expect(onLoadIntoComposer).toHaveBeenCalledWith('사과')
    expect(screen.getByRole('heading', { name: 'Composer destination' })).toBeInTheDocument()
  })

  it('edits in place without automatic translation and handles cancelled, confirmed, active, and failed deletes', async () => {
    const user = userEvent.setup()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    vi.spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true)
    renderPage()
    await screen.findByRole('heading', { name: '사과' })

    await user.click(screen.getByRole('button', { name: 'Edit 사과' }))
    expect(screen.getByRole('dialog', { name: 'Edit vocabulary entry' })).toBeInTheDocument()
    expect(screen.getByLabelText('English meaning')).toHaveValue('apple')
    await user.clear(screen.getByLabelText('English meaning'))
    await user.type(screen.getByLabelText('English meaning'), 'red apple')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('red apple')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete 사과' }))
    expect(vocabularyApi.delete).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Play 사과' }))
    player.state = { ...player.state, status: 'playing' }
    await user.click(screen.getByRole('button', { name: 'Delete 사과' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: '사과' })).not.toBeInTheDocument())
    expect(player.stop).toHaveBeenCalledOnce()

    vi.mocked(vocabularyApi.delete).mockRejectedValueOnce(new ApiError('Delete failed.', 500))
    await user.click(screen.getByRole('button', { name: 'Delete 여행' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Delete failed.')
  })

  it('renders list error/retry, empty, filtered-empty, and tag retry states', async () => {
    vi.mocked(vocabularyApi.list)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    vi.mocked(vocabularyApi.listTags)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(['food'])
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText('Vocabulary entries could not be loaded.'))
      .toBeInTheDocument()
    expect(screen.getByText('Tags could not be loaded.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry tags' }))
    await waitFor(() => expect(vocabularyApi.listTags).toHaveBeenCalledTimes(2))

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Your vocabulary is empty' }))
      .toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search vocabulary' }), 'missing')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(await screen.findByRole('heading', { name: 'No matching entries' }))
      .toBeInTheDocument()
    expect(within(screen.getByText('No matching entries').parentElement!)
      .getByRole('button', { name: 'Reset filters' })).toBeInTheDocument()
  })
})
