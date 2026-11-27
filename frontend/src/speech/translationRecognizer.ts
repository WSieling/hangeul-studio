import { requestSpeechToken } from '../api/speechToken'

interface TranslationResultLike {
  reason: number
  text?: string
  translations: { get(language: string): string | undefined }
}

interface TranslationRecognizerLike {
  recognizing?: (_sender: unknown, event: { result: TranslationResultLike }) => void
  recognized?: (_sender: unknown, event: { result: TranslationResultLike }) => void
  canceled?: (_sender: unknown, event: { errorDetails?: string }) => void
  sessionStopped?: () => void
  startContinuousRecognitionAsync(
    success: () => void,
    failure: (error: unknown) => void,
  ): void
  stopContinuousRecognitionAsync(
    success: () => void,
    failure: (error: unknown) => void,
  ): void
  close(): void
}

interface AudioConfigLike {
  close?(): void
}

interface SpeechSdkLike {
  SpeechTranslationConfig: {
    fromAuthorizationToken(token: string, region: string): {
      speechRecognitionLanguage: string
      addTargetLanguage(language: string): void
    }
  }
  AudioConfig: {
    fromDefaultMicrophoneInput(): AudioConfigLike
  }
  TranslationRecognizer: new (
    config: unknown,
    audioConfig: unknown,
  ) => TranslationRecognizerLike
  ResultReason: {
    TranslatedSpeech: number
    NoMatch: number
  }
}

export interface SpeechTranslationResult {
  koreanText: string
  englishText: string
}

export interface SpeechTranslationListeners {
  onInterim?(koreanText: string, englishText: string): void
  onFinal?(result: SpeechTranslationResult): void
  onNoMatch?(): void
  onError?(message: string): void
}

export interface SpeechTranslationSession {
  start(listeners: SpeechTranslationListeners): Promise<void>
  stop(): Promise<void>
  dispose(): void
}

export class AzureSpeechTranslationSession implements SpeechTranslationSession {
  private recognizer: TranslationRecognizerLike | null = null
  private audioConfig: AudioConfigLike | null = null
  private stopping = false
  private finalDelivered = false
  private readonly sdk: SpeechSdkLike | undefined

  constructor(
    sdk: SpeechSdkLike | undefined =
      (globalThis as typeof globalThis & { SpeechSDK?: SpeechSdkLike }).SpeechSDK,
  ) {
    this.sdk = sdk
  }

  async start(listeners: SpeechTranslationListeners): Promise<void> {
    if (this.recognizer) {
      throw new Error('A speech translation session is already active.')
    }
    if (!this.sdk) {
      throw new Error('The Azure Speech SDK did not load.')
    }

    const token = await requestSpeechToken()
    const config = this.sdk.SpeechTranslationConfig.fromAuthorizationToken(
      token.token,
      token.region,
    )
    config.speechRecognitionLanguage = 'ko-KR'
    config.addTargetLanguage('en')
    this.audioConfig = this.sdk.AudioConfig.fromDefaultMicrophoneInput()
    const recognizer = new this.sdk.TranslationRecognizer(config, this.audioConfig)
    this.recognizer = recognizer
    this.stopping = false
    this.finalDelivered = false

    recognizer.recognizing = (_sender, event) => {
      listeners.onInterim?.(
        event.result.text?.trim() ?? '',
        event.result.translations.get('en')?.trim() ?? '',
      )
    }
    recognizer.recognized = (_sender, event) => {
      if (event.result.reason === this.sdk?.ResultReason.TranslatedSpeech) {
        const koreanText = event.result.text?.trim() ?? ''
        const englishText = event.result.translations.get('en')?.trim() ?? ''
        if (koreanText && englishText && !this.finalDelivered) {
          this.finalDelivered = true
          listeners.onFinal?.({ koreanText, englishText })
        }
      } else if (event.result.reason === this.sdk?.ResultReason.NoMatch) {
        listeners.onNoMatch?.()
      }
    }
    recognizer.canceled = (_sender, event) => {
      if (!this.stopping) {
        listeners.onError?.(normalizeCancellationError(event.errorDetails))
        this.dispose()
      }
    }
    recognizer.sessionStopped = () => {
      if (!this.stopping) this.dispose()
    }

    try {
      await callbackToPromise((resolve, reject) =>
        recognizer.startContinuousRecognitionAsync(resolve, reject),
      )
    } catch (error) {
      this.dispose()
      throw normalizeMicrophoneError(error)
    }
  }

  async stop(): Promise<void> {
    if (!this.recognizer || this.stopping) return
    this.stopping = true
    const recognizer = this.recognizer
    try {
      await withTimeout(
        callbackToPromise((resolve, reject) =>
          recognizer.stopContinuousRecognitionAsync(resolve, reject),
        ),
        2_000,
        'Azure Speech stop timed out.',
      )
    } finally {
      this.dispose()
    }
  }

  dispose(): void {
    if (this.recognizer) {
      this.recognizer.recognizing = undefined
      this.recognizer.recognized = undefined
      this.recognizer.canceled = undefined
      this.recognizer.sessionStopped = undefined
      this.recognizer.close()
    }
    this.audioConfig?.close?.()
    this.recognizer = null
    this.audioConfig = null
    this.stopping = false
    this.finalDelivered = false
  }
}

function callbackToPromise(
  register: (resolve: () => void, reject: (error: unknown) => void) => void,
): Promise<void> {
  return new Promise((resolve, reject) => register(resolve, reject))
}

function withTimeout<T>(
  promise: Promise<T>,
  milliseconds: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = globalThis.setTimeout(() => reject(new Error(message)), milliseconds)
  })
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) globalThis.clearTimeout(timer)
  })
}

function normalizeMicrophoneError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error)
  if (/permission|notallowed|denied/iu.test(message)) {
    return new Error('Microphone permission was denied. Allow access and try again.')
  }
  if (/notfound|device|microphone/iu.test(message)) {
    return new Error('No usable microphone was found.')
  }
  return new Error(`Could not start speech recognition: ${message}`)
}

function normalizeCancellationError(details?: string): string {
  if (/Unable to contact server|StatusCode:\s*1006/iu.test(details ?? '')) {
    return 'Azure Speech could not connect. Check AZURE_SPEECH_KEY, AZURE_SPEECH_REGION, and network access.'
  }
  return `Speech recognition stopped.${details ? ` ${details}` : ''}`
}
