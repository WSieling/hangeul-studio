import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestSpeechToken } from './speechToken'

describe('requestSpeechToken', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reports an unavailable endpoint when the server returns an empty response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 405 })))

    await expect(requestSpeechToken()).rejects.toThrow(
      'speech-token endpoint is unavailable (405)',
    )
  })

  it('reports malformed non-JSON responses without exposing a JSON parse error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response('<html>error</html>', { status: 500 })))

    await expect(requestSpeechToken()).rejects.toThrow(
      'speech-token endpoint returned an invalid response (500)',
    )
  })
})
