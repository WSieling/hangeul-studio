import { describe, expect, it, vi } from 'vitest'
import {
  createVoicePreferenceStore,
  createSpeechSettingsPreferenceStore,
  discoverVoices,
  koreanVoices,
  MAX_REPEAT_COUNT,
  SELECTED_VOICE_STORAGE_KEY,
  SPEECH_SETTINGS_STORAGE_KEY,
  segmentKoreanText,
  SpeechController,
  type SpeechSynthesisAdapter,
  type SpeechUtteranceLike,
  type VoicePreferenceStore,
} from './index'

function voice(name: string, lang: string): SpeechSynthesisVoice {
  return {
    default: false,
    lang,
    localService: true,
    name,
    voiceURI: name,
  }
}

class FakeAdapter implements SpeechSynthesisAdapter {
  voices: SpeechSynthesisVoice[] = []
  spoken: SpeechUtteranceLike[] = []
  listeners = new Set<() => void>()
  cancelCount = 0
  pauseCount = 0
  resumeCount = 0
  speakError: Error | null = null

  getVoices = () => this.voices
  createUtterance = (text: string): SpeechUtteranceLike => ({
    text,
    lang: '',
    voice: null,
    rate: 1,
    pitch: 1,
    volume: 1,
    onend: null,
    onerror: null,
  })
  speak = (utterance: SpeechUtteranceLike) => {
    if (this.speakError) throw this.speakError
    this.spoken.push(utterance)
  }
  cancel = () => {
    this.cancelCount += 1
  }
  pause = () => {
    this.pauseCount += 1
  }
  resume = () => {
    this.resumeCount += 1
  }
  addVoicesChangedListener = (listener: () => void) => {
    this.listeners.add(listener)
  }
  removeVoicesChangedListener = (listener: () => void) => {
    this.listeners.delete(listener)
  }
  loadVoices(voices: SpeechSynthesisVoice[]) {
    this.voices = voices
    this.listeners.forEach((listener) => listener())
  }
  finishCurrent() {
    this.spoken.at(-1)?.onend?.({} as SpeechSynthesisEvent)
  }
}

function preference(initial: string | null = null): VoicePreferenceStore & {
  saved: string[]
} {
  const saved: string[] = []
  return {
    saved,
    load: () => initial,
    save: (uri) => saved.push(uri),
  }
}

async function readyController(
  adapter = new FakeAdapter(),
  store = preference(),
) {
  adapter.voices = [voice('Korean A', 'ko-KR'), voice('English', 'en-US')]
  const controller = new SpeechController(adapter, { preferenceStore: store })
  await controller.initialize()
  return { adapter, controller, store }
}

describe('voice discovery and preferences', () => {
  it('waits for voiceschanged and filters Korean voices', async () => {
    const adapter = new FakeAdapter()
    const discovered = discoverVoices(adapter)
    adapter.loadVoices([voice('English', 'en-US'), voice('Korean', 'ko-KR')])

    expect(koreanVoices(await discovered).map((item) => item.name)).toEqual([
      'Korean',
    ])
    expect(adapter.listeners.size).toBe(0)
  })

  it('rejects malformed browser voices and prefers local Korean voices', () => {
    const malformed = voice(
      'Microsoft undefined Online (Natural) - undefined',
      'ko-KR',
    )
    const remote = {
      ...voice('Korean Remote', 'ko-KR'),
      localService: false,
    }
    const local = voice('Korean Local', 'ko-KR')

    expect(koreanVoices([malformed, remote, local])).toEqual([local, remote])
  })

  it('restores and persists the selected voice', async () => {
    const adapter = new FakeAdapter()
    adapter.voices = [voice('Korean A', 'ko-KR'), voice('Korean B', 'ko')]
    const store = preference('Korean B')
    const controller = new SpeechController(adapter, {
      preferenceStore: store,
    })

    await controller.initialize()
    expect(controller.getState().selectedVoiceUri).toBe('Korean B')
    expect(controller.selectVoice('Korean A')).toBe(true)
    expect(store.saved).toEqual(['Korean A'])
  })

  it('rejects an unknown voice without changing or persisting the selection', async () => {
    const { controller, store } = await readyController()

    expect(controller.selectVoice('Missing voice')).toBe(false)
    expect(controller.getState().selectedVoiceUri).toBe('Korean A')
    expect(store.saved).toEqual([])
  })

  it('stores the selected voice preference in localStorage', () => {
    localStorage.clear()
    const store = createVoicePreferenceStore(localStorage)
    store.save('Korean A')

    expect(localStorage.getItem(SELECTED_VOICE_STORAGE_KEY)).toBe('Korean A')
    expect(store.load()).toBe('Korean A')
  })

  it('stores speech settings in localStorage and tolerates malformed data', () => {
    localStorage.clear()
    const store = createSpeechSettingsPreferenceStore(localStorage)
    const settings = {
      rate: 0.9,
      pitch: 1.1,
      volume: 0.8,
      mode: 'per-word' as const,
      repeatCount: 2,
    }
    store.save(settings)

    expect(localStorage.getItem(SPEECH_SETTINGS_STORAGE_KEY)).toBe(
      JSON.stringify(settings),
    )
    expect(store.load()).toEqual(settings)

    localStorage.setItem(SPEECH_SETTINGS_STORAGE_KEY, '{bad json')
    expect(store.load()).toBeNull()
  })

  it('reports a missing Korean voice after discovery completes', async () => {
    vi.useFakeTimers()
    const adapter = new FakeAdapter()
    const controller = new SpeechController(adapter, {
      preferenceStore: preference(),
      voiceDiscoveryTimeoutMs: 50,
    })
    const initialized = controller.initialize()
    await vi.advanceTimersByTimeAsync(50)

    expect((await initialized).status).toBe('error')
    expect(controller.getState().error).toMatch(/No Korean speech voice/)
    vi.useRealTimers()
  })
})

describe('segmentation and playback', () => {
  it('splits text on whitespace and punctuation without empty words', () => {
    expect(segmentKoreanText(' 안녕, 세상!  오늘은 (좋아요). ')).toEqual([
      '안녕',
      '세상',
      '오늘은',
      '좋아요',
    ])
  })

  it('configures full-text utterances and emits deterministic states', async () => {
    const { adapter, controller } = await readyController()
    const statuses: string[] = []
    controller.subscribe((state) => statuses.push(state.status))

    controller.play('안녕하세요', {
      rate: 1.25,
      pitch: 0.8,
      volume: 0.6,
    })
    expect(adapter.spoken[0]).toMatchObject({
      text: '안녕하세요',
      lang: 'ko-KR',
      rate: 1.25,
      pitch: 0.8,
      volume: 0.6,
      voice: expect.objectContaining({ lang: 'ko-KR' }),
    })

    adapter.finishCurrent()
    expect(statuses).toEqual(['ready', 'playing', 'completed'])
  })

  it('reports malformed Korean voices instead of silently enabling playback', async () => {
    const adapter = new FakeAdapter()
    adapter.voices = [
      voice('Microsoft undefined Online (Natural) - undefined', 'ko-KR'),
    ]
    const controller = new SpeechController(adapter, {
      preferenceStore: preference(),
    })

    await controller.initialize()

    expect(controller.getState()).toMatchObject({
      status: 'error',
      voices: [],
      error: expect.stringMatching(/unusable Korean voices/i),
    })
  })

  it('plays per-word mode and bounds repeat count', async () => {
    const { adapter, controller } = await readyController()
    controller.play('하나, 둘', {
      mode: 'per-word',
      repeatCount: MAX_REPEAT_COUNT + 50,
    })

    for (let index = 0; index < MAX_REPEAT_COUNT * 2; index += 1) {
      adapter.finishCurrent()
    }

    expect(adapter.spoken.map((item) => item.text)).toEqual(
      Array.from({ length: MAX_REPEAT_COUNT }, () => ['하나', '둘']).flat(),
    )
    expect(controller.getState().status).toBe('completed')
  })

  it('supports pause, resume, stop, and replay', async () => {
    const { adapter, controller } = await readyController()
    controller.play('재생')
    controller.pause()
    controller.resume()
    controller.stop()
    expect(controller.replay()).toBe(true)

    expect(adapter.pauseCount).toBe(1)
    expect(adapter.resumeCount).toBe(1)
    expect(adapter.cancelCount).toBe(3)
    expect(adapter.spoken.map((item) => item.text)).toEqual(['재생', '재생'])
  })

  it('rejects empty playback and ignores controls that do not match the current state', async () => {
    const { adapter, controller } = await readyController()

    controller.pause()
    controller.resume()
    expect(controller.replay()).toBe(false)
    expect(controller.play(' \n ')).toBe(false)

    expect(adapter.pauseCount).toBe(0)
    expect(adapter.resumeCount).toBe(0)
    expect(adapter.spoken).toEqual([])
    expect(controller.getState()).toMatchObject({
      status: 'error',
      error: 'There is no text to play.',
    })
  })

  it('normalizes fractional, non-finite, and too-small repeat counts', async () => {
    const { adapter, controller } = await readyController()

    controller.play('반복', { repeatCount: 2.9 })
    adapter.finishCurrent()
    adapter.finishCurrent()
    expect(adapter.spoken).toHaveLength(2)

    controller.play('최소', { repeatCount: 0 })
    adapter.finishCurrent()
    controller.play('기본', { repeatCount: Number.NaN })
    adapter.finishCurrent()

    expect(adapter.spoken.map(({ text }) => text)).toEqual(['반복', '반복', '최소', '기본'])
  })

  it('cancels old playback and ignores its repeat callback', async () => {
    const { adapter, controller } = await readyController()
    controller.play('이전', { repeatCount: 3 })
    const oldUtterance = adapter.spoken[0]
    controller.play('새로운')
    oldUtterance.onend?.({} as SpeechSynthesisEvent)

    expect(adapter.spoken.map((item) => item.text)).toEqual(['이전', '새로운'])
    expect(adapter.cancelCount).toBe(2)
  })

  it('ignores stale error callbacks after playback is stopped', async () => {
    const { adapter, controller } = await readyController()
    controller.play('중지')
    const stoppedUtterance = adapter.spoken[0]

    controller.stop()
    stoppedUtterance.onerror?.({ error: 'late' } as unknown as SpeechSynthesisErrorEvent)

    expect(controller.getState()).toMatchObject({ status: 'stopped', error: null })
  })

  it('reports synthesis event and thrown playback errors', async () => {
    const { adapter, controller } = await readyController()
    controller.play('오류')
    adapter.spoken[0].onerror?.({ error: 'network' } as SpeechSynthesisErrorEvent)
    expect(controller.getState()).toMatchObject({
      status: 'error',
      error: 'Speech playback failed: network.',
    })

    adapter.speakError = new Error('blocked')
    controller.play('다시')
    expect(controller.getState()).toMatchObject({
      status: 'error',
      error: 'Speech playback failed: blocked.',
    })
  })
})
