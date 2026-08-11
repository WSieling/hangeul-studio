export interface SpeechUtteranceLike {
  text: string
  lang: string
  voice: SpeechSynthesisVoice | null
  rate: number
  pitch: number
  volume: number
  onend: ((event: SpeechSynthesisEvent) => void) | null
  onerror: ((event: SpeechSynthesisErrorEvent) => void) | null
}

export interface SpeechSynthesisAdapter {
  getVoices(): SpeechSynthesisVoice[]
  createUtterance(text: string): SpeechUtteranceLike
  speak(utterance: SpeechUtteranceLike): void
  cancel(): void
  pause(): void
  resume(): void
  addVoicesChangedListener(listener: () => void): void
  removeVoicesChangedListener(listener: () => void): void
}

export function createBrowserSpeechAdapter(
  synthesis: SpeechSynthesis = window.speechSynthesis,
): SpeechSynthesisAdapter {
  return {
    getVoices: () => synthesis.getVoices(),
    createUtterance: (text) => new SpeechSynthesisUtterance(text),
    speak: (utterance) => synthesis.speak(utterance as SpeechSynthesisUtterance),
    cancel: () => synthesis.cancel(),
    pause: () => synthesis.pause(),
    resume: () => synthesis.resume(),
    addVoicesChangedListener: (listener) =>
      synthesis.addEventListener('voiceschanged', listener),
    removeVoicesChangedListener: (listener) =>
      synthesis.removeEventListener('voiceschanged', listener),
  }
}

export interface VoiceDiscoveryOptions {
  timeoutMs?: number
}

export function discoverVoices(
  adapter: SpeechSynthesisAdapter,
  options: VoiceDiscoveryOptions = {},
): Promise<SpeechSynthesisVoice[]> {
  const initialVoices = adapter.getVoices()
  if (initialVoices.length > 0) {
    return Promise.resolve(initialVoices)
  }

  return new Promise((resolve) => {
    let settled = false
    let timer: number | undefined
    const finish = (voices: SpeechSynthesisVoice[]) => {
      if (settled) return
      settled = true
      adapter.removeVoicesChangedListener(onVoicesChanged)
      if (timer !== undefined) window.clearTimeout(timer)
      resolve(voices)
    }
    const onVoicesChanged = () => {
      const voices = adapter.getVoices()
      if (voices.length > 0) finish(voices)
    }
    timer =
      options.timeoutMs === undefined
        ? undefined
        : window.setTimeout(() => finish(adapter.getVoices()), options.timeoutMs)

    adapter.addVoicesChangedListener(onVoicesChanged)

    const voicesAfterSubscription = adapter.getVoices()
    if (voicesAfterSubscription.length > 0) finish(voicesAfterSubscription)
  })
}

export function koreanVoices(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice[] {
  return voices
    .filter(
      (voice) =>
        voice.lang.toLowerCase().startsWith('ko') &&
        !voice.name.toLowerCase().includes('undefined') &&
        !voice.voiceURI.toLowerCase().includes('undefined'),
    )
    .sort((left, right) => Number(right.localService) - Number(left.localService))
}
