import {
  discoverVoices,
  koreanVoices,
  type SpeechSynthesisAdapter,
  type SpeechUtteranceLike,
} from './adapter'
import {
  createVoicePreferenceStore,
  type VoicePreferenceStore,
} from './preferences'
import { segmentKoreanText } from './segmentation'

export type PlaybackMode = 'full-text' | 'per-word'
export type SpeechStatus =
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'stopped'
  | 'completed'
  | 'error'

export const MAX_REPEAT_COUNT = 10

export interface SpeechSettings {
  rate?: number
  pitch?: number
  volume?: number
  mode?: PlaybackMode
  repeatCount?: number
}

export interface SpeechState {
  status: SpeechStatus
  voices: readonly SpeechSynthesisVoice[]
  selectedVoiceUri: string | null
  error: string | null
}

export type SpeechStateListener = (state: Readonly<SpeechState>) => void

interface PlaybackRequest {
  text: string
  settings: Required<SpeechSettings>
}

export interface SpeechControllerOptions {
  preferenceStore?: VoicePreferenceStore
  voiceDiscoveryTimeoutMs?: number
  onStateChange?: SpeechStateListener
}

const DEFAULT_SETTINGS: Required<SpeechSettings> = {
  rate: 1,
  pitch: 1,
  volume: 1,
  mode: 'full-text',
  repeatCount: 1,
}

export class SpeechController {
  private readonly adapter: SpeechSynthesisAdapter
  private readonly options: SpeechControllerOptions
  private state: SpeechState = {
    status: 'loading',
    voices: [],
    selectedVoiceUri: null,
    error: null,
  }
  private readonly listeners = new Set<SpeechStateListener>()
  private readonly preferenceStore: VoicePreferenceStore
  private playbackId = 0
  private lastRequest: PlaybackRequest | null = null
  private activeUtterance: SpeechUtteranceLike | null = null

  constructor(
    adapter: SpeechSynthesisAdapter,
    options: SpeechControllerOptions = {},
  ) {
    this.adapter = adapter
    this.options = options
    this.preferenceStore =
      options.preferenceStore ?? createVoicePreferenceStore()
    if (options.onStateChange) this.listeners.add(options.onStateChange)
  }

  getState(): Readonly<SpeechState> {
    return this.snapshot()
  }

  subscribe(listener: SpeechStateListener): () => void {
    this.listeners.add(listener)
    listener(this.snapshot())
    return () => this.listeners.delete(listener)
  }

  async initialize(): Promise<Readonly<SpeechState>> {
    this.update({ status: 'loading', error: null })
    const discoveredVoices = await discoverVoices(this.adapter, {
      timeoutMs: this.options.voiceDiscoveryTimeoutMs,
    })
    const reportedKoreanVoices = discoveredVoices.filter((voice) =>
      voice.lang.toLowerCase().startsWith('ko'),
    )
    const voices = koreanVoices(discoveredVoices)
    if (voices.length === 0) {
      this.update({
        status: 'error',
        voices,
        selectedVoiceUri: null,
        error:
          reportedKoreanVoices.length > 0
            ? 'The browser reported unusable Korean voices with incomplete metadata. Update the browser or install a Korean speech voice in Windows.'
            : 'No Korean speech voice is available. Install a Korean speech voice in Windows, then restart the browser.',
      })
      return this.snapshot()
    }

    const preferredUri = this.preferenceStore.load()
    const selectedVoice =
      voices.find((voice) => voice.voiceURI === preferredUri) ?? voices[0]
    this.update({
      status: 'ready',
      voices,
      selectedVoiceUri: selectedVoice.voiceURI,
      error: null,
    })
    return this.snapshot()
  }

  selectVoice(voiceUri: string): boolean {
    if (!this.state.voices.some((voice) => voice.voiceURI === voiceUri)) {
      return false
    }
    this.preferenceStore.save(voiceUri)
    this.update({ selectedVoiceUri: voiceUri, error: null })
    return true
  }

  play(text: string, settings: SpeechSettings = {}): boolean {
    const normalizedText = text.trim()
    const voice = this.selectedVoice()
    if (!voice) {
      this.update({
        status: 'error',
        error: 'No Korean speech voice is available in this browser.',
      })
      return false
    }
    if (!normalizedText) {
      this.update({ status: 'error', error: 'There is no text to play.' })
      return false
    }

    const request: PlaybackRequest = {
      text: normalizedText,
      settings: this.normalizeSettings(settings),
    }
    this.lastRequest = request
    this.start(request)
    return true
  }

  pause(): void {
    if (this.state.status !== 'playing') return
    this.adapter.pause()
    this.update({ status: 'paused' })
  }

  resume(): void {
    if (this.state.status !== 'paused') return
    this.adapter.resume()
    this.update({ status: 'playing' })
  }

  stop(): void {
    this.playbackId += 1
    this.adapter.cancel()
    this.activeUtterance = null
    this.update({ status: 'stopped', error: null })
  }

  replay(): boolean {
    if (!this.lastRequest) return false
    this.start(this.lastRequest)
    return true
  }

  private start(request: PlaybackRequest): void {
    const id = ++this.playbackId
    this.adapter.cancel()
    this.activeUtterance = null
    this.update({ status: 'playing', error: null })

    const parts =
      request.settings.mode === 'per-word'
        ? segmentKoreanText(request.text)
        : [request.text]
    const queue = Array.from(
      { length: request.settings.repeatCount },
      () => parts,
    ).flat()
    this.speakNext(queue, 0, request, id)
  }

  private speakNext(
    queue: readonly string[],
    index: number,
    request: PlaybackRequest,
    id: number,
  ): void {
    if (id !== this.playbackId) return
    if (index >= queue.length) {
      this.activeUtterance = null
      this.update({ status: 'completed', error: null })
      return
    }

    const utterance = this.adapter.createUtterance(queue[index])
    this.activeUtterance = utterance
    this.configureUtterance(utterance, request)
    utterance.onend = () => {
      if (this.activeUtterance === utterance) {
        this.activeUtterance = null
      }
      this.speakNext(queue, index + 1, request, id)
    }
    utterance.onerror = (event) => {
      if (id !== this.playbackId) return
      this.playbackId += 1
      this.adapter.cancel()
      if (this.activeUtterance === utterance) {
        this.activeUtterance = null
      }
      this.update({
        status: 'error',
        error: `Speech playback failed: ${event.error || 'unknown error'}.`,
      })
    }

    try {
      this.adapter.speak(utterance)
    } catch (error) {
      if (id !== this.playbackId) return
      this.playbackId += 1
      this.adapter.cancel()
      this.activeUtterance = null
      const message = error instanceof Error ? error.message : String(error)
      this.update({
        status: 'error',
        error: `Speech playback failed: ${message}.`,
      })
    }
  }

  private configureUtterance(
    utterance: SpeechUtteranceLike,
    request: PlaybackRequest,
  ): void {
    const voice = this.selectedVoice()
    utterance.voice = voice
    utterance.lang = voice?.lang ?? 'ko-KR'
    utterance.rate = request.settings.rate
    utterance.pitch = request.settings.pitch
    utterance.volume = request.settings.volume
  }

  private selectedVoice(): SpeechSynthesisVoice | null {
    return (
      this.state.voices.find(
        (voice) => voice.voiceURI === this.state.selectedVoiceUri,
      ) ?? null
    )
  }

  private normalizeSettings(settings: SpeechSettings): Required<SpeechSettings> {
    const requestedRepeatCount = settings.repeatCount ?? 1
    const repeatCount = Number.isFinite(requestedRepeatCount)
      ? Math.floor(requestedRepeatCount)
      : 1
    return {
      rate: settings.rate ?? DEFAULT_SETTINGS.rate,
      pitch: settings.pitch ?? DEFAULT_SETTINGS.pitch,
      volume: settings.volume ?? DEFAULT_SETTINGS.volume,
      mode: settings.mode ?? DEFAULT_SETTINGS.mode,
      repeatCount: Math.min(
        MAX_REPEAT_COUNT,
        Math.max(1, repeatCount),
      ),
    }
  }

  private update(patch: Partial<SpeechState>): void {
    this.state = { ...this.state, ...patch }
    const snapshot = this.snapshot()
    this.listeners.forEach((listener) => listener(snapshot))
  }

  private snapshot(): Readonly<SpeechState> {
    return {
      ...this.state,
      voices: [...this.state.voices],
    }
  }
}
