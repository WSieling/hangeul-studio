import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  vocabularyApi,
  type VocabularyEntry,
} from '../../api/vocabulary'
import type { SpeechPlayer } from '../../speech'
import type {
  SpeechTranslationListeners,
  SpeechTranslationSession,
} from '../../speech'
import { PracticePage } from './PracticePage'

const entries: VocabularyEntry[] = [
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
  {
    id: 3,
    koreanText: '책',
    englishMeaning: 'book',
    romanization: 'chaek',
    pronunciationNotes: '',
    tags: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 4,
    koreanText: '학교',
    englishMeaning: 'school',
    romanization: 'hakgyo',
    pronunciationNotes: '',
    tags: ['place'],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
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

function renderPage() {
  return render(<PracticePage random={() => 0} />)
}

function currentEntry(): VocabularyEntry {
  return entries.find((entry) =>
    screen.queryByText(entry.koreanText, { selector: '.practice-question__prompt' }),
  )!
}

describe('PracticePage', () => {
  beforeEach(() => {
    vi.spyOn(vocabularyApi, 'list').mockResolvedValue(entries)
    vi.mocked(player.play).mockClear()
    vi.mocked(player.stop).mockClear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows only Hangul before a hint and reuses the shared speech player', async () => {
    const user = userEvent.setup()
    renderPage()
    const prompt = await screen.findByText('여행', {
      selector: '.practice-question__prompt',
    })

    expect(prompt).toBeInTheDocument()
    expect(screen.queryByText('yeohaeng')).not.toBeInTheDocument()
    expect(screen.queryByText('activity')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Play' }))
    expect(player.play).toHaveBeenCalledWith('여행')

    const hint = screen.getByRole('button', { name: 'Hint' })
    expect(hint).toHaveAttribute('aria-expanded', 'false')
    await user.click(hint)
    await user.click(hint)
    expect(screen.getByText(/yeohaeng/)).toBeInTheDocument()
    expect(screen.getByText(/activity/)).toBeInTheDocument()
    expect(hint).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Practice session statistics'))
      .toHaveTextContent(/1\s*Hints/)
  })

  it('accepts a correct answer, locks the choices, updates stats, and advances', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('여행', { selector: '.practice-question__prompt' })

    await user.click(screen.getByRole('button', { name: 'travel' }))

    expect(screen.getByText('Correct! Continue when you are ready.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'travel, correct' })).toBeDisabled()
    expect(screen.getByText(/yeohaeng/)).toBeInTheDocument()
    expect(screen.getByText(/activity/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hint' }))
      .toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Practice session statistics'))
      .toHaveTextContent(/1\s*Correct/)
    expect(screen.getByLabelText('Practice session statistics'))
      .toHaveTextContent(/0\s*Hints/)

    await user.click(screen.getByRole('button', { name: 'Next question' }))
    expect(screen.getByText('책', { selector: '.practice-question__prompt' }))
      .toBeInTheDocument()
    expect(player.stop).toHaveBeenCalledOnce()
  })

  it('disables wrong choices and reveals the answer after three wrong attempts', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('여행', { selector: '.practice-question__prompt' })

    for (const wrongAnswer of ['book', 'school', 'apple']) {
      await user.click(screen.getByRole('button', { name: wrongAnswer }))
      expect(screen.getByRole('button', {
        name: `${wrongAnswer}, incorrect`,
      })).toBeDisabled()
    }

    expect(screen.getByText('The correct answer is “travel”.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'travel, correct' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next question' })).toBeInTheDocument()
    expect(screen.getByLabelText('Practice session statistics'))
      .toHaveTextContent(/1\s*Missed/)
  })

  it('shows no-tags hints and advances into a new cycle without a boundary repeat', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('여행', { selector: '.practice-question__prompt' })

    for (let index = 0; index < entries.length; index += 1) {
      const current = currentEntry()
      await user.click(screen.getByRole('button', { name: current.englishMeaning }))
      if (current.tags.length === 0) {
        await user.click(screen.getByRole('button', { name: 'Hint' }))
        expect(screen.getByText(/No tags/)).toBeInTheDocument()
      }
      await user.click(screen.getByRole('button', { name: 'Next question' }))
    }

    expect(screen.getByText('Cycle 2')).toBeInTheDocument()
    expect(screen.getByText('Question 1 of 4')).toBeInTheDocument()
    expect(screen.queryByText('사과', { selector: '.practice-question__prompt' }))
      .not.toBeInTheDocument()
  })

  it('renders load error, retry, empty, and insufficient-meaning states', async () => {
    vi.mocked(vocabularyApi.list)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([])
    const user = userEvent.setup()
    const { unmount } = renderPage()

    expect(await screen.findByText('Practice vocabulary could not be loaded.'))
      .toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Your vocabulary is empty' }))
      .toBeInTheDocument()

    unmount()
    vi.mocked(vocabularyApi.list).mockResolvedValueOnce([
      entries[0],
      { ...entries[1], englishMeaning: ' APPLE ' },
    ])
    renderPage()
    const state = await screen.findByRole('heading', {
      name: 'Add another distinct translation',
    })
    expect(within(state.parentElement!).getByText(
      'Practice needs at least two different English meanings.',
    )).toBeInTheDocument()
  })

  it('runs speaking practice without revealing the saved Korean before feedback', async () => {
    let listeners: SpeechTranslationListeners | undefined
    const session: SpeechTranslationSession = {
      start: vi.fn(async (nextListeners) => {
        listeners = nextListeners
      }),
      stop: vi.fn(async () => {}),
      dispose: vi.fn(),
    }
    const user = userEvent.setup()
    render(
      <PracticePage
        random={() => 0}
        speechSessionFactory={() => session}
      />,
    )

    await screen.findByText('여행', { selector: '.practice-question__prompt' })
    await user.click(screen.getByRole('button', { name: 'Speaking' }))
    expect(await screen.findByRole('heading', { name: 'travel' }))
      .toBeInTheDocument()
    expect(screen.queryByText('여행')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start speaking' }))
    expect(session.start).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Stop speaking' }))
      .toBeInTheDocument()
    await act(async () => {
      listeners?.onFinal?.({
        koreanText: '여행',
        englishText: 'travel',
      })
    })

    expect(await screen.findByText('100%')).toBeInTheDocument()
    expect(screen.getAllByText('여행')).toHaveLength(2)
    expect(screen.getByText('yeohaeng')).toBeInTheDocument()
    await user.click(screen.getByRole('button', {
      name: 'Play saved Korean reference',
    }))
    expect(player.play).toHaveBeenCalledWith('여행')
    expect(screen.getByRole('button', { name: 'Next prompt' })).toBeInTheDocument()
  })

  it('recovers cleanly when Azure rejects a stop request without a final result', async () => {
    const session: SpeechTranslationSession = {
      start: vi.fn(async () => {}),
      stop: vi.fn(async () => {
        throw 'recognizer already stopped'
      }),
      dispose: vi.fn(),
    }
    const user = userEvent.setup()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(
      <PracticePage
        random={() => 0}
        speechSessionFactory={() => session}
      />,
    )

    await screen.findByText('여행', { selector: '.practice-question__prompt' })
    await user.click(screen.getByRole('button', { name: 'Speaking' }))
    await screen.findByRole('heading', { name: 'travel' })
    await user.click(screen.getByRole('button', { name: 'Start speaking' }))
    await user.click(screen.getByRole('button', { name: 'Stop speaking' }))

    expect(await screen.findByText(/No final translation was received/))
      .toBeInTheDocument()
    expect(screen.queryByText('Speech recognition could not stop.'))
      .not.toBeInTheDocument()
    expect(warning).toHaveBeenCalled()
  })

  it('excludes speaking prompts that have selected tags', async () => {
    const user = userEvent.setup()
    render(<PracticePage random={() => 0} />)

    await screen.findByText('여행', { selector: '.practice-question__prompt' })
    await user.click(screen.getByRole('button', { name: 'Speaking' }))
    expect(await screen.findByRole('heading', { name: 'travel' }))
      .toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'activity' }))

    expect(screen.queryByRole('heading', { name: 'travel' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'book' })).toBeInTheDocument()
  })
})
