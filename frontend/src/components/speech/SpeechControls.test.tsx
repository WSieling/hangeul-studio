import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SpeechPlayer } from '../../speech'
import { SpeechControlsContent } from './SpeechControls'

const voices = [
  {
    default: true,
    lang: 'ko-KR',
    localService: true,
    name: 'Korean Local',
    voiceURI: 'ko-local',
  },
  {
    default: false,
    lang: 'ko-KR',
    localService: false,
    name: 'Korean Remote',
    voiceURI: 'ko-remote',
  },
] as SpeechSynthesisVoice[]

function createPlayer(overrides: Partial<SpeechPlayer> = {}): SpeechPlayer {
  return {
    state: {
      status: 'ready',
      voices,
      selectedVoiceUri: 'ko-local',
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
    ...overrides,
  }
}

describe('SpeechControls', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('uses compact accessible icon controls and plays arbitrary text', async () => {
    const user = userEvent.setup()
    const player = createPlayer()
    render(<SpeechControlsContent text=" 안녕하세요 " player={player} />)

    for (const label of ['Speech settings', 'Play', 'Pause', 'Resume', 'Stop', 'Replay']) {
      const button = screen.getByRole('button', { name: label })
      expect(button).toHaveAttribute('title', label)
      expect(button.querySelector('svg')).toBeInTheDocument()
    }
    expect(screen.queryByText('Play')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Play' }))
    await user.click(screen.getByRole('button', { name: 'Replay' }))
    expect(player.play).toHaveBeenCalledWith(' 안녕하세요 ')
    expect(player.replay).toHaveBeenCalledOnce()
    expect(screen.getByText('Speech status: ready')).toBeInTheDocument()
  })

  it('shows every setting in a centered modal and forwards changes', async () => {
    const user = userEvent.setup()
    const player = createPlayer()
    render(<SpeechControlsContent text="안녕" player={player} />)
    await user.click(screen.getByRole('button', { name: 'Speech settings' }))

    expect(screen.getByRole('dialog', { name: 'Speech settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close speech settings' })).toHaveFocus()
    expect(screen.getByRole('option', {
      name: 'Korean Local — ko-KR (local)',
    })).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Korean voice'), 'ko-remote')
    await user.selectOptions(screen.getByLabelText('Playback mode'), 'per-word')
    await user.selectOptions(screen.getByLabelText('Repeat'), '3')
    fireEvent.change(screen.getByRole('slider', { name: 'Rate' }), {
      target: { value: '1.2' },
    })
    fireEvent.change(screen.getByRole('slider', { name: 'Pitch' }), {
      target: { value: '0.8' },
    })
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), {
      target: { value: '0.5' },
    })

    expect(player.selectVoice).toHaveBeenCalledWith('ko-remote')
    expect(player.setMode).toHaveBeenCalledWith('per-word')
    expect(player.setRepeatCount).toHaveBeenCalledWith(3)
    expect(player.setRate).toHaveBeenCalledWith(1.2)
    expect(player.setPitch).toHaveBeenCalledWith(0.8)
    expect(player.setVolume).toHaveBeenCalledWith(0.5)
  })

  it('closes by X, Escape, and backdrop, but not by clicks inside, restoring gear focus', async () => {
    const user = userEvent.setup()
    render(<SpeechControlsContent text="안녕" player={createPlayer()} />)
    const gear = screen.getByRole('button', { name: 'Speech settings' })

    await user.click(gear)
    await user.click(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close speech settings' }))
    await waitFor(() => expect(gear).toHaveFocus())

    await user.click(gear)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(gear).toHaveFocus()

    await user.click(gear)
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(gear).toHaveFocus()
  })

  it('traps Tab focus within the modal', async () => {
    const user = userEvent.setup()
    render(<SpeechControlsContent text="안녕" player={createPlayer()} />)
    await user.click(screen.getByRole('button', { name: 'Speech settings' }))
    const close = screen.getByRole('button', { name: 'Close speech settings' })
    const volume = screen.getByRole('slider', { name: 'Volume' })

    close.focus()
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(volume).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus()
  })

  it('routes pause, resume, and stop according to current status', async () => {
    const user = userEvent.setup()
    const player = createPlayer()
    const { rerender } = render(
      <SpeechControlsContent
        text="안녕"
        player={{ ...player, state: { ...player.state, status: 'playing' } }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await user.click(screen.getByRole('button', { name: 'Stop' }))

    rerender(
      <SpeechControlsContent
        text="안녕"
        player={{ ...player, state: { ...player.state, status: 'paused' } }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Resume' }))

    expect(player.pause).toHaveBeenCalledOnce()
    expect(player.stop).toHaveBeenCalledOnce()
    expect(player.resume).toHaveBeenCalledOnce()
  })

  it('keeps errors visible and disables actions based on player state', () => {
    const player = createPlayer({
      supported: false,
      state: {
        status: 'error',
        voices: [],
        selectedVoiceUri: null,
        error: 'Speech synthesis is not supported by this browser.',
      },
    })
    render(<SpeechControlsContent text="안녕" compact player={player} />)

    expect(screen.queryByRole('heading', { name: 'Listen' })).not.toBeInTheDocument()
    expect(screen.getByText(player.state.error!)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Replay' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Speech settings' })).toBeEnabled()
  })
})
