import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AzureSpeechTranslationSession,
  type SpeechTranslationResult,
} from './translationRecognizer'

describe('AzureSpeechTranslationSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('recognizes Korean, translates to English, and releases the recognizer', async () => {
    let recognizer: FakeRecognizer | undefined
    const audioConfig = new FakeAudioConfig()
    const captureRecognizer = (value: FakeRecognizer) => {
      recognizer = value
    }
    const sdk = {
      SpeechTranslationConfig: {
        fromAuthorizationToken(token: string, region: string) {
          return {
            token,
            region,
            speechRecognitionLanguage: '',
            targetLanguage: '',
            addTargetLanguage(language: string) {
              this.targetLanguage = language
            },
          }
        },
      },
      AudioConfig: {
        fromDefaultMicrophoneInput() {
          return audioConfig
        },
      },
      TranslationRecognizer: class extends FakeRecognizer {
        constructor(config: unknown) {
          super(config)
          captureRecognizer(this)
        }
      },
      ResultReason: {
        TranslatedSpeech: 7,
        NoMatch: 0,
      },
    }
    vi.stubGlobal('SpeechSDK', sdk)
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        token: 'token',
        region: 'westus2',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })))
    const finalResults: SpeechTranslationResult[] = []
    const session = new AzureSpeechTranslationSession()

    await session.start({
      onFinal: (result) => finalResults.push(result),
    })

    expect(recognizer?.config).toMatchObject({
      speechRecognitionLanguage: 'ko-KR',
      targetLanguage: 'en',
    })
    recognizer?.recognized?.(null, {
      result: {
        reason: 7,
        text: '학교에 갑니다',
        translations: new Map([['en', 'I am going to school']]),
      },
    })
    expect(finalResults).toEqual([{
      koreanText: '학교에 갑니다',
      englishText: 'I am going to school',
    }])

    await session.stop()
    expect(recognizer?.closed).toBe(true)
    expect(audioConfig.closed).toBe(true)
  })
})

class FakeAudioConfig {
  closed = false

  close(): void {
    this.closed = true
  }
}

class FakeRecognizer {
  recognizing?: (_sender: unknown, event: FakeEvent) => void
  recognized?: (_sender: unknown, event: FakeEvent) => void
  canceled?: (_sender: unknown, event: { errorDetails?: string }) => void
  sessionStopped?: () => void
  closed = false
  readonly config: unknown

  constructor(config: unknown) {
    this.config = config
  }

  startContinuousRecognitionAsync(success: () => void): void {
    success()
  }

  stopContinuousRecognitionAsync(success: () => void): void {
    success()
  }

  close(): void {
    this.closed = true
  }
}

interface FakeEvent {
  result: {
    reason: number
    text?: string
    translations: { get(language: string): string | undefined }
  }
}
