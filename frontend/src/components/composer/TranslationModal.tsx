import { useEffect, useState } from 'react'
import { translationApi } from '../../api/translation'
import { Modal } from '../common'

interface TranslationModalProps {
  koreanText: string
  onClose(): void
}

type TranslationState = 'translating' | 'translated' | 'unavailable' | 'failed'

export function TranslationModal({
  koreanText,
  onClose,
}: TranslationModalProps) {
  const [state, setState] = useState<TranslationState>('translating')
  const [translatedText, setTranslatedText] = useState('')
  const [message, setMessage] = useState('')
  const [requestKey, setRequestKey] = useState(0)

  useEffect(() => {
    let active = true
    setState('translating')
    setMessage('')

    void translationApi.translateKoreanToEnglish(koreanText)
      .then((response) => {
        if (!active) return
        if (response.success && response.translatedText?.trim()) {
          setTranslatedText(response.translatedText.trim())
          setState('translated')
          return
        }

        const unavailable = response.configured === false
          || response.error?.code === 'translation_not_configured'
        setState(unavailable ? 'unavailable' : 'failed')
        setMessage(
          response.error?.message
          ?? (unavailable ? 'Translation is unavailable.' : 'Translation failed.'),
        )
      })
      .catch(() => {
        if (!active) return
        setState('failed')
        setMessage('Translation failed. Check the service and try again.')
      })

    return () => {
      active = false
    }
  }, [koreanText, requestKey])

  return (
    <Modal
      title="English translation"
      closeLabel="Close English translation"
      className="translation-result-modal"
      onClose={onClose}
    >
      <div className="translation-result">
        <div>
          <span>Korean</span>
          <p lang="ko">{koreanText}</p>
        </div>

        {state === 'translating' ? (
          <p role="status">Translating…</p>
        ) : state === 'translated' ? (
          <div>
            <span>English</span>
            <p className="translation-result__english">{translatedText}</p>
          </div>
        ) : (
          <div className="translation-result__error" role="alert">
            <p>{message}</p>
            <button type="button" onClick={() => setRequestKey((key) => key + 1)}>
              Retry
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
