export interface SpeechToken {
  token: string
  region: string
  expiresAt: string
}

export async function requestSpeechToken(): Promise<SpeechToken> {
  const response = await fetch('/api/speech-token', { method: 'POST' })
  const responseText = await response.text()
  let body: Partial<SpeechToken> & { error?: string } = {}
  if (responseText) {
    try {
      body = JSON.parse(responseText) as typeof body
    } catch {
      throw new Error(
        `The speech-token endpoint returned an invalid response (${response.status}). Restart the Hangeul Studio backend and try again.`,
      )
    }
  }
  if (
    !response.ok ||
    !body.token ||
    !body.region ||
    !body.expiresAt
  ) {
    throw new Error(
      body.error ||
      `The speech-token endpoint is unavailable (${response.status}). Restart the Hangeul Studio backend and try again.`,
    )
  }
  return body as SpeechToken
}
