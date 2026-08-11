import { useId, useState, type ChangeEvent, type MouseEvent } from 'react'
import {
  BATCHIM_CLICKS,
  CHOSEONG_BUTTONS,
  JUNGSEONG_BUTTONS,
  combineBatchim,
  composeSyllable,
  jongseongIndexOf,
  validBatchimContinuations,
  type BatchimClick,
} from '../../composer'
import { TranslationModal } from './TranslationModal'
import './HangulComposer.css'

export interface HangulComposerProps {
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  textareaLabel?: string
  className?: string
}

const PUNCTUATION = ['.', ',', '?', '!'] as const

export function HangulComposer({
  value,
  defaultValue = '',
  onChange,
  textareaLabel = 'Composed Korean text',
  className = '',
}: HangulComposerProps) {
  const [internalValue, setInternalValue] = useState(defaultValue)
  const [choseong, setChoseong] = useState<number | null>(null)
  const [jungseong, setJungseong] = useState<number | null>(null)
  const [pendingBatchim, setPendingBatchim] = useState<BatchimClick | null>(null)
  const [message, setMessage] = useState('Choose an initial consonant.')
  const [isError, setIsError] = useState(false)
  const [translationText, setTranslationText] = useState<string | null>(null)
  const textareaId = useId()
  const output = value ?? internalValue
  const stage = choseong === null ? 1 : jungseong === null ? 2 : 3
  const continuations = pendingBatchim === null
    ? []
    : validBatchimContinuations(pendingBatchim)

  const updateOutput = (nextValue: string) => {
    if (value === undefined) {
      setInternalValue(nextValue)
    }
    onChange?.(nextValue)
  }

  const announce = (nextMessage: string, error = false) => {
    setMessage(nextMessage)
    setIsError(error)
  }

  const resetSlots = () => {
    setChoseong(null)
    setJungseong(null)
    setPendingBatchim(null)
  }

  const appendSyllable = (jongseongIndex: number) => {
    if (choseong === null || jungseong === null) {
      announce('Choose an initial and a vowel before choosing a final.', true)
      return
    }

    const result = composeSyllable(choseong, jungseong, jongseongIndex)
    if (!result.ok) {
      announce('The selected syllable could not be composed. Choose the slots again.', true)
      return
    }

    updateOutput(output + result.value)
    resetSlots()
    announce(`Added ${result.value}. Choose an initial consonant.`)
  }

  const chooseInitial = (index: number, jamo: string) => {
    setChoseong(index)
    setJungseong(null)
    setPendingBatchim(null)
    announce(`Initial ${jamo} selected. Choose a vowel.`)
  }

  const chooseVowel = (index: number, jamo: string) => {
    if (choseong === null) {
      announce('Choose an initial consonant before choosing a vowel.', true)
      return
    }
    setJungseong(index)
    setPendingBatchim(null)
    announce(`Vowel ${jamo} selected. Choose a final consonant or no batchim.`)
  }

  const returnToInitials = () => {
    setChoseong(null)
    setJungseong(null)
    setPendingBatchim(null)
    announce('Choose a different initial consonant.')
  }

  const returnToVowels = () => {
    setJungseong(null)
    setPendingBatchim(null)
    announce('Choose a different vowel.')
  }

  const chooseBatchim = (
    event: MouseEvent<HTMLButtonElement>,
    batchim: BatchimClick,
  ) => {
    if (choseong === null || jungseong === null) {
      announce('Choose an initial and a vowel before choosing a final.', true)
      return
    }

    if (!event.shiftKey) {
      setPendingBatchim(null)
      appendSyllable(jongseongIndexOf(batchim))
      return
    }

    if (pendingBatchim === null) {
      setPendingBatchim(batchim)
      const valid = validBatchimContinuations(batchim)
      announce(
        valid.length === 0
          ? `${batchim} cannot begin a double batchim. Shift-click another first final or click a single final.`
          : `${batchim} is pending. Valid continuations: ${valid.join(', ')}.`,
        valid.length === 0,
      )
      return
    }

    if (continuations.length === 0) {
      setPendingBatchim(batchim)
      const valid = validBatchimContinuations(batchim)
      announce(
        valid.length === 0
          ? `${batchim} cannot begin a double batchim. Shift-click another first final or click a single final.`
          : `${batchim} replaced the pending final. Valid continuations: ${valid.join(', ')}.`,
        valid.length === 0,
      )
      return
    }

    const result = combineBatchim(pendingBatchim, batchim)
    if (!result.ok) {
      announce(
        `${pendingBatchim} + ${batchim} is not a valid double batchim. Try one of: ${
          continuations.length === 0 ? 'none; choose a different first final' : continuations.join(', ')
        }.`,
        true,
      )
      return
    }

    appendSyllable(jongseongIndexOf(result.value))
  }

  const appendText = (text: string) => {
    updateOutput(output + text)
    announce(text === ' ' ? 'Added a space.' : `Added ${text}.`)
  }

  const deleteLastCharacter = () => {
    updateOutput(Array.from(output).slice(0, -1).join(''))
    announce('Deleted the last character.')
  }

  const clear = () => {
    if (window.confirm('Clear all composed text?')) {
      updateOutput('')
      announce('Cleared all composed text.')
    } else {
      announce('Clear canceled. Your text was kept.')
    }
  }

  const handleTextChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    updateOutput(event.target.value)
    announce('Text updated.')
  }

  return (
    <>
      <section className={`hangul-composer ${className}`.trim()} aria-label="Hangul composer">
      <div className="hangul-composer__preview" aria-label="Syllable preview" aria-live="polite">
        <span>
          <b>Initial</b>
          <span className="hangul-composer__slot">
            {choseong === null ? '—' : CHOSEONG_BUTTONS[choseong].jamo}
          </span>
        </span>
        <span>
          <b>Vowel</b>
          <span className="hangul-composer__slot">
            {jungseong === null ? '—' : JUNGSEONG_BUTTONS[jungseong].jamo}
          </span>
        </span>
        <span>
          <b>Final</b>
          <span className="hangul-composer__slot">
            {pendingBatchim ?? (stage === 3 ? 'none' : '—')}
          </span>
        </span>
      </div>

      <p
        className={`hangul-composer__message${isError ? ' hangul-composer__message--error' : ''}`}
        role={isError ? 'alert' : 'status'}
        aria-live={isError ? 'assertive' : 'polite'}
      >
        {message}
      </p>

      <div className="hangul-composer__stage" aria-live="polite">
        {stage === 1 && (
          <fieldset className="hangul-composer__stage--active">
            <legend>1. Choose an initial consonant</legend>
            <div className="hangul-composer__key-grid">
              {CHOSEONG_BUTTONS.map((button) => (
                <button
                  key={button.jamo}
                  type="button"
                  aria-label={`Initial ${button.jamo} (${button.label})`}
                  onClick={() => chooseInitial(button.index, button.jamo)}
                >
                  <span aria-hidden="true">{button.jamo}</span>
                  <small aria-hidden="true">{button.label}</small>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {stage === 2 && (
          <fieldset className="hangul-composer__stage--active">
            <legend>2. Choose a vowel</legend>
            <button
              type="button"
              className="hangul-composer__back"
              onClick={returnToInitials}
            >
              ← Back to initial consonants
            </button>
            <div className="hangul-composer__key-grid">
              {JUNGSEONG_BUTTONS.map((button) => (
                <button
                  key={button.jamo}
                  type="button"
                  aria-label={`Vowel ${button.jamo} (${button.label})`}
                  onClick={() => chooseVowel(button.index, button.jamo)}
                >
                  <span aria-hidden="true">{button.jamo}</span>
                  <small aria-hidden="true">{button.label}</small>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {stage === 3 && (
          <fieldset className="hangul-composer__stage--active">
            <legend>3. Choose a final consonant</legend>
            <button
              type="button"
              className="hangul-composer__back"
              onClick={returnToVowels}
            >
              ← Back to vowels
            </button>
            <p className="hangul-composer__hint">
              Click for a single final. Shift-click two final consonants for a double batchim.
            </p>
            <div className="hangul-composer__key-grid hangul-composer__key-grid--finals">
              <button
                type="button"
                aria-label="No final consonant (blank batchim)"
                onClick={() => appendSyllable(0)}
              >
                <span aria-hidden="true">∅</span>
                <small aria-hidden="true">no batchim</small>
              </button>
              {BATCHIM_CLICKS.map((batchim) => {
                const isContinuation = pendingBatchim !== null
                  && continuations.includes(batchim)
                return (
                  <button
                    key={batchim}
                    type="button"
                    className={isContinuation ? 'hangul-composer__key--continuation' : ''}
                    aria-label={`Final ${batchim}${
                      isContinuation ? ', valid double batchim continuation' : ''
                    }`}
                    aria-pressed={pendingBatchim === batchim}
                    onClick={(event) => chooseBatchim(event, batchim)}
                  >
                    <span aria-hidden="true">{batchim}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}
      </div>

      <div className="hangul-composer__editor">
        <label htmlFor={textareaId}>{textareaLabel}</label>
        <textarea
          id={textareaId}
          value={output}
          onChange={handleTextChange}
          rows={5}
        />
        <div className="hangul-composer__editing-controls" aria-label="Text editing controls">
          <button
            type="button"
            disabled={!output.trim()}
            onClick={() => setTranslationText(output.trim())}
          >
            Translate
          </button>
          <button type="button" onClick={() => appendText(' ')}>Space</button>
          {PUNCTUATION.map((mark) => (
            <button
              key={mark}
              type="button"
              aria-label={`Add ${mark}`}
              onClick={() => appendText(mark)}
            >
              {mark}
            </button>
          ))}
          <button type="button" disabled={output.length === 0} onClick={deleteLastCharacter}>
            Delete last character
          </button>
          <button type="button" disabled={output.length === 0} onClick={clear}>
            Clear
          </button>
        </div>
      </div>

      </section>

      {translationText !== null && (
        <TranslationModal
          koreanText={translationText}
          onClose={() => setTranslationText(null)}
        />
      )}
    </>
  )
}
