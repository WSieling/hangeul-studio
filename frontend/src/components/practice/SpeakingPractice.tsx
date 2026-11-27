import { useCallback, useEffect, useRef, useState } from 'react'
import {
  vocabularyApi,
  type VocabularyEntry,
} from '../../api/vocabulary'
import {
  createQuestionDeck,
  getEligiblePracticeEntries,
  scoreBackTranslation,
  type AccuracyResult,
  type RandomSource,
} from '../../practice'
import {
  type SpeechTranslationResult,
  type SpeechTranslationSession,
} from '../../speech'
import { useSpeechPlayer } from '../../speech'

type SpeakingStatus =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'evaluating'
  | 'result'

export type SpeechSessionFactory = () => SpeechTranslationSession

interface SpeakingPracticeProps {
  random: RandomSource
  sessionFactory: SpeechSessionFactory
}

interface SpeakingStats {
  completed: number
  scoreTotal: number
}

export function SpeakingPractice({
  random,
  sessionFactory,
}: SpeakingPracticeProps) {
  const player = useSpeechPlayer()
  const [entries, setEntries] = useState<VocabularyEntry[]>([])
  const [deck, setDeck] = useState<VocabularyEntry[]>([])
  const [questionIndex, setQuestionIndex] = useState(0)
  const [cycleNumber, setCycleNumber] = useState(1)
  const [status, setStatus] = useState<SpeakingStatus>('idle')
  const [interimKorean, setInterimKorean] = useState('')
  const [result, setResult] = useState<SpeechTranslationResult | null>(null)
  const [accuracy, setAccuracy] = useState<AccuracyResult | null>(null)
  const [stats, setStats] = useState<SpeakingStats>({
    completed: 0,
    scoreTotal: 0,
  })
  const [excludedTags, setExcludedTags] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [recognitionError, setRecognitionError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const sessionRef = useRef<SpeechTranslationSession | null>(null)
  const finalReceivedRef = useRef(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')
    void vocabularyApi.list()
      .then((items) => {
        if (!active) return
        const eligible = getEligiblePracticeEntries(items)
        setEntries(eligible)
        setDeck(createQuestionDeck(eligible, random))
        setQuestionIndex(0)
        setCycleNumber(1)
        setStats({ completed: 0, scoreTotal: 0 })
        setExcludedTags(new Set())
      })
      .catch(() => {
        if (active) setLoadError('Speaking vocabulary could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      sessionRef.current?.dispose()
      sessionRef.current = null
    }
  }, [random, refreshKey])

  const currentEntry = deck[questionIndex]
  const availableTags = [...new Set(entries.flatMap((entry) => entry.tags))]
    .sort((left, right) => left.localeCompare(right))

  const toggleExcludedTag = (tag: string) => {
    const next = new Set(excludedTags)
    if (next.has(tag)) {
      next.delete(tag)
    } else {
      next.add(tag)
    }
    sessionRef.current?.dispose()
    sessionRef.current = null
    const filtered = entries.filter(
      (entry) => !entry.tags.some((entryTag) => next.has(entryTag)),
    )
    setExcludedTags(next)
    setDeck(createQuestionDeck(filtered, random))
    setQuestionIndex(0)
    setCycleNumber(1)
    setStats({ completed: 0, scoreTotal: 0 })
    setResult(null)
    setAccuracy(null)
    setRecognitionError('')
    setInterimKorean('')
    setStatus('idle')
  }

  const finishResult = useCallback((
    translation: SpeechTranslationResult,
    expectedEnglish: string,
  ) => {
    setStatus('evaluating')
    const completedSession = sessionRef.current
    sessionRef.current = null
    globalThis.queueMicrotask(() => completedSession?.dispose())
    setResult(translation)
    setAccuracy(scoreBackTranslation(expectedEnglish, translation.englishText))
    setInterimKorean('')
    setStatus('result')
  }, [])

  const start = async () => {
    if (!currentEntry || status === 'starting' || status === 'listening') return
    player.stop()
    sessionRef.current?.dispose()
    const session = sessionFactory()
    sessionRef.current = session
    setRecognitionError('')
    setResult(null)
    setAccuracy(null)
    setInterimKorean('')
    finalReceivedRef.current = false
    setStatus('starting')

    try {
      await session.start({
        onInterim: (koreanText) => setInterimKorean(koreanText),
        onFinal: (translation) => {
          finalReceivedRef.current = true
          finishResult(translation, currentEntry.englishMeaning)
        },
        onNoMatch: () => {
          setRecognitionError('No Korean speech was recognized. Try again.')
        },
        onError: (message) => {
          setRecognitionError(message)
          setStatus('idle')
        },
      })
      setStatus('listening')
    } catch (error) {
      session.dispose()
      sessionRef.current = null
      setRecognitionError(
        error instanceof Error ? error.message : 'Speech recognition could not start.',
      )
      setStatus('idle')
    }
  }

  const stop = async () => {
    if (status !== 'listening') return
    await sessionRef.current?.stop().catch((error: unknown) => {
      console.warn('Azure Speech stop failed during cleanup.', error)
    })
    sessionRef.current = null
    if (!finalReceivedRef.current) {
      setRecognitionError(
        'No final translation was received. Try speaking a little longer before stopping.',
      )
    }
    setStatus((current) => current === 'result' ? current : 'idle')
  }

  const next = () => {
    if (!currentEntry || !accuracy) return
    setStats((current) => ({
      completed: current.completed + 1,
      scoreTotal: current.scoreTotal + accuracy.score,
    }))
    setResult(null)
    setAccuracy(null)
    setInterimKorean('')
    setRecognitionError('')
    setStatus('idle')

    const nextIndex = questionIndex + 1
    if (nextIndex < deck.length) {
      setQuestionIndex(nextIndex)
      return
    }

    setDeck(createQuestionDeck(entries, random, currentEntry.id))
    setQuestionIndex(0)
    setCycleNumber((current) => current + 1)
  }

  const averageScore = stats.completed
    ? Math.round(stats.scoreTotal / stats.completed)
    : 0

  if (loading) {
    return <div className="practice-state" role="status">Loading speaking vocabulary…</div>
  }
  if (loadError) {
    return (
      <div className="practice-state practice-state--error" role="alert">
        <p>{loadError}</p>
        <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
          Retry
        </button>
      </div>
    )
  }
  if (entries.length === 0) {
    return (
      <div className="practice-state">
        <h2>Your vocabulary is empty</h2>
        <p>Save an entry with Korean and English text before speaking practice.</p>
      </div>
    )
  }

  return (
    <div className="speaking-practice">
      {availableTags.length > 0 && (
        <fieldset className="speaking-filters">
          <legend>Exclude tags</legend>
          <div>
            {availableTags.map((tag) => (
              <label key={tag}>
                <input
                  type="checkbox"
                  checked={excludedTags.has(tag)}
                  onChange={() => toggleExcludedTag(tag)}
                />
                {tag}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="practice-stats" aria-label="Speaking session statistics">
        <span><strong>{stats.completed}</strong> Completed</span>
        <span><strong>{averageScore}%</strong> Average</span>
      </div>

      {!currentEntry ? (
        <div className="practice-state">
          <h2>No prompts match these filters</h2>
          <p>Include at least one tag to continue speaking practice.</p>
        </div>
      ) : <article className="speaking-card" aria-labelledby="speaking-prompt">
        <div className="practice-question__meta">
          <span>Cycle {cycleNumber}</span>
          <span>Prompt {questionIndex + 1} of {deck.length}</span>
        </div>
        <p className="practice-question__label">Say this in Korean</p>
        <h2 id="speaking-prompt" className="speaking-prompt">
          {currentEntry.englishMeaning.trim()}
        </h2>

        <div className="speaking-actions">
          <button
            type="button"
            className="speaking-primary"
            onClick={() => void (
              status === 'listening'
                ? stop()
                : start()
            )}
            disabled={status === 'starting' || status === 'evaluating'}
          >
            {status === 'starting'
              ? 'Starting…'
              : status === 'listening'
                ? 'Stop speaking'
              : status === 'result'
                ? 'Try again'
                : 'Start speaking'}
          </button>
        </div>

        <p className="speaking-status" aria-live="polite">
          {status === 'starting' && 'Requesting microphone access…'}
          {status === 'listening' && 'Listening for Korean…'}
          {status === 'evaluating' && 'Evaluating the translation…'}
          {status === 'idle' && 'Select Start speaking when you are ready.'}
          {status === 'result' && 'Attempt complete.'}
        </p>
        {interimKorean && (
          <p className="speaking-interim" lang="ko">{interimKorean}</p>
        )}
        {recognitionError && (
          <p className="practice-state--error speaking-error" role="alert">
            {recognitionError}
          </p>
        )}

        {result && accuracy && (
          <section className="speaking-result" aria-label="Speaking result">
            <div className={`speaking-score speaking-score--${accuracy.band.toLowerCase().replace(' ', '-')}`}>
              <strong>{accuracy.score}%</strong>
              <span>{accuracy.band}</span>
            </div>
            <dl>
              <div>
                <dt>Recognized Korean</dt>
                <dd lang="ko">{result.koreanText}</dd>
              </div>
              <div>
                <dt>Back-translation</dt>
                <dd>{result.englishText}</dd>
              </div>
              <div>
                <dt>Saved Korean reference</dt>
                <dd className="speaking-reference">
                  <span lang="ko">{currentEntry.koreanText}</span>
                  <button
                    type="button"
                    className="speaking-reference__play"
                    aria-label="Play saved Korean reference"
                    title="Play saved Korean reference"
                    onClick={() => player.play(currentEntry.koreanText)}
                    disabled={!player.supported || player.state.voices.length === 0}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path d="m8 5 11 7-11 7Z" />
                    </svg>
                  </button>
                </dd>
              </div>
              <div>
                <dt>Romanization</dt>
                <dd>{currentEntry.romanization}</dd>
              </div>
            </dl>
            <button type="button" className="speaking-primary" onClick={next}>
              Next prompt
            </button>
          </section>
        )}
      </article>}
    </div>
  )
}
