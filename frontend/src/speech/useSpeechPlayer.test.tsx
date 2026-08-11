import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SpeechState } from './controller'
import {
  DEFAULT_SPEECH_SETTINGS,
  useSpeechPlayerController,
} from './useSpeechPlayer'

class FakeController {
  state: SpeechState = {
    status: 'ready',
    voices: [{ voiceURI: 'ko', lang: 'ko-KR' } as SpeechSynthesisVoice],
    selectedVoiceUri: 'ko',
    error: null,
  }
  listener?: (state: Readonly<SpeechState>) => void
  initialize = vi.fn(async () => this.state)
  stop = vi.fn()
  play = vi.fn(() => true)
  pause = vi.fn()
  resume = vi.fn()
  replay = vi.fn(() => true)
  selectVoice = vi.fn(() => true)
  subscribe(listener: (state: Readonly<SpeechState>) => void) {
    this.listener = listener
    listener(this.state)
    return vi.fn()
  }
}

describe('useSpeechPlayerController', () => {
  afterEach(cleanup)

  it('provides one controller facade that can play any supplied text', () => {
    const controller = new FakeController()
    const store = { load: vi.fn(() => null), save: vi.fn() }
    const { result } = renderHook(() =>
      useSpeechPlayerController(controller as never, store),
    )

    act(() => {
      result.current.play('첫 번째')
      result.current.play('두 번째')
      result.current.pause()
      result.current.resume()
      result.current.stop()
      result.current.replay()
      result.current.selectVoice('other')
    })

    expect(controller.play).toHaveBeenNthCalledWith(1, '첫 번째', DEFAULT_SPEECH_SETTINGS)
    expect(controller.play).toHaveBeenNthCalledWith(2, '두 번째', DEFAULT_SPEECH_SETTINGS)
    expect(controller.pause).toHaveBeenCalledOnce()
    expect(controller.resume).toHaveBeenCalledOnce()
    expect(controller.stop).toHaveBeenCalledOnce()
    expect(controller.replay).toHaveBeenCalledOnce()
    expect(controller.selectVoice).toHaveBeenCalledWith('other')
  })

  it('loads settings and persists every setting change while mounted', () => {
    const controller = new FakeController()
    const store = {
      load: vi.fn(() => ({ ...DEFAULT_SPEECH_SETTINGS, rate: 1.1 })),
      save: vi.fn(),
    }
    const { result } = renderHook(() =>
      useSpeechPlayerController(controller as never, store),
    )
    expect(result.current.settings.rate).toBe(1.1)

    act(() => {
      result.current.setRate(1.2)
      result.current.setPitch(0.9)
      result.current.setVolume(0.7)
      result.current.setMode('per-word')
      result.current.setRepeatCount(4)
    })

    expect(result.current.settings).toEqual({
      rate: 1.2,
      pitch: 0.9,
      volume: 0.7,
      mode: 'per-word',
      repeatCount: 4,
    })
    expect(store.save).toHaveBeenCalledTimes(5)
  })
})
