export interface TranslationResponse {
  configured: boolean
  success: boolean
  sourceLanguage?: string | null
  targetLanguage?: string | null
  sourceText?: string | null
  translatedText?: string | null
  error?: { code: string; message: string } | null
}

export const translationApi = {
  async translateKoreanToEnglish(text: string): Promise<TranslationResponse> {
    const response = await fetch('/api/translation', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    })
    const body = await response.json() as TranslationResponse

    if (!response.ok && !body.error) {
      return {
        ...body,
        success: false,
        error: {
          code: 'translation_request_failed',
          message: `Translation failed with status ${response.status}.`,
        },
      }
    }

    return body
  },
}
