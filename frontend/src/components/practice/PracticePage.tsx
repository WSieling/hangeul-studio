import { useCallback, useEffect, useRef, useState } from 'react'
import {
  vocabularyApi,
  type VocabularyEntry,
} from '../../api/vocabulary'
import {
  countUniqueMeanings,
  createPracticeQuestion,
  createQuestionDeck,
  getEligiblePracticeEntries,
  type PracticeChoice,
  type RandomSource,
} from '../../practice'
import { useSpeechPlayer } from '../../speech'
import { SpeechControlsContent } from '../speech/SpeechControls'
import {
  SpeakingPractice,
  type SpeechSessionFactory,
} from './SpeakingPractice'
import { AzureSpeechTranslationSession } from '../../speech'
import './PracticePage.css'

type QuestionOutcome = 'answering' | 'correct' | 'missed'

interface SessionStats {
  correct: number
  missed: number
  hintsUsed: number
}

export interface PracticePageProps {
  random?: RandomSource
  speechSessionFactory?: SpeechSessionFactory
}

const INITIAL_STATS: SessionStats = {
  correct: 0,
  missed: 0,
  hintsUsed: 0,
}

export function PracticePage({
  random = Math.random,
  speechSessionFactory = () => new AzureSpeechTranslationSession(),
}: PracticePageProps) {
  const [mode, setMode] = useState<'choice' | 'speaking'>('choice')

  return (
    <section className="practice-page" aria-labelledby="practice-title">
      <div className="page-intro practice-page__intro">
        <div>
          <p className="eyebrow">Recall · Listen · Speak</p>
          <h1 id="practice-title">Practice</h1>
          <p>Choose an exercise for your saved vocabulary.</p>
        </div>
        <div className="practice-mode" role="group" aria-label="Practice mode">
          <button
            type="button"
            className={mode === 'choice' ? 'active' : ''}
            aria-pressed={mode === 'choice'}
            onClick={() => setMode('choice')}
          >
            Multiple choice
          </button>
          <button
            type="button"
            className={mode === 'speaking' ? 'active' : ''}
            aria-pressed={mode === 'speaking'}
            onClick={() => setMode('speaking')}
          >
            Speaking
          </button>
        </div>
      </div>
      {mode === 'choice' ? (
        <MultipleChoicePractice random={random} />
      ) : (
        <SpeakingPractice
          random={random}
          sessionFactory={speechSessionFactory}
        />
      )}
    </section>
  )
}

function MultipleChoicePractice({ random }: Required<Pick<PracticePageProps, 'random'>>) {
  const player = useSpeechPlayer()
  const playerRef = useRef(player)
  playerRef.current = player
  const [entries, setEntries] = useState<VocabularyEntry[]>([])
  const [deck, setDeck] = useState<VocabularyEntry[]>([])
  const [questionIndex, setQuestionIndex] = useState(0)
  const [choices, setChoices] = useState<PracticeChoice[]>([])
  const [cycleNumber, setCycleNumber] = useState(1)
  const [remainingAttempts, setRemainingAttempts] = useState(3)
  const [wrongChoiceKeys, setWrongChoiceKeys] = useState<Set<string>>(new Set())
  const [outcome, setOutcome] = useState<QuestionOutcome>('answering')
  const [hintVisible, setHintVisible] = useState(false)
  const [stats, setStats] = useState<SessionStats>(INITIAL_STATS)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const startQuestion = useCallback(
    (entry: VocabularyEntry, candidates: VocabularyEntry[]) => {
      setChoices(createPracticeQuestion(entry, candidates, random).choices)
      setRemainingAttempts(3)
      setWrongChoiceKeys(new Set())
      setOutcome('answering')
      setHintVisible(false)
    },
    [random],
  )

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')

    void vocabularyApi.list()
      .then((items) => {
        if (!active) return
        const eligible = getEligiblePracticeEntries(items)
        setEntries(eligible)
        setStats(INITIAL_STATS)
        setCycleNumber(1)
        setQuestionIndex(0)

        if (countUniqueMeanings(eligible) >= 2) {
          const nextDeck = createQuestionDeck(eligible, random)
          setDeck(nextDeck)
          startQuestion(nextDeck[0], eligible)
        } else {
          setDeck([])
          setChoices([])
        }
      })
      .catch(() => {
        if (active) setLoadError('Practice vocabulary could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [random, refreshKey, startQuestion])

  useEffect(() => () => playerRef.current.stop(), [])

  const currentEntry = deck[questionIndex]
  const correctKey = currentEntry
    ? currentEntry.englishMeaning.trim().toLocaleLowerCase()
    : ''

  const chooseAnswer = (choice: PracticeChoice) => {
    if (outcome !== 'answering' || wrongChoiceKeys.has(choice.key)) return

    if (choice.key === correctKey) {
      setOutcome('correct')
      setHintVisible(true)
      setStats((current) => ({ ...current, correct: current.correct + 1 }))
      return
    }

    const nextAttempts = remainingAttempts - 1
    setWrongChoiceKeys((current) => new Set(current).add(choice.key))
    setRemainingAttempts(nextAttempts)
    if (nextAttempts === 0) {
      setOutcome('missed')
      setStats((current) => ({ ...current, missed: current.missed + 1 }))
    }
  }

  const showHint = () => {
    if (!hintVisible) {
      setStats((current) => ({
        ...current,
        hintsUsed: current.hintsUsed + 1,
      }))
    }
    setHintVisible(true)
  }

  const nextQuestion = () => {
    if (!currentEntry || outcome === 'answering') return
    player.stop()

    const nextIndex = questionIndex + 1
    if (nextIndex < deck.length) {
      setQuestionIndex(nextIndex)
      startQuestion(deck[nextIndex], entries)
      return
    }

    const nextDeck = createQuestionDeck(entries, random, currentEntry.id)
    setDeck(nextDeck)
    setQuestionIndex(0)
    setCycleNumber((current) => current + 1)
    startQuestion(nextDeck[0], entries)
  }

  const uniqueMeaningCount = countUniqueMeanings(entries)

  return (
    <>
      {!loading && currentEntry && (
        <div className="practice-stats practice-stats--choice" aria-label="Practice session statistics">
          <span><strong>{stats.correct}</strong> Correct</span>
          <span><strong>{stats.missed}</strong> Missed</span>
          <span><strong>{stats.hintsUsed}</strong> Hints</span>
        </div>
      )}
      {loading ? (
        <div className="practice-state" role="status">Loading practice vocabulary…</div>
      ) : loadError ? (
        <div className="practice-state practice-state--error" role="alert">
          <p>{loadError}</p>
          <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="practice-state">
          <h2>Your vocabulary is empty</h2>
          <p>Save at least two entries before starting a practice session.</p>
        </div>
      ) : uniqueMeaningCount < 2 ? (
        <div className="practice-state">
          <h2>Add another distinct translation</h2>
          <p>Practice needs at least two different English meanings.</p>
        </div>
      ) : currentEntry ? (
        <div className="practice-layout">
          <article
            className="practice-question"
            aria-labelledby="practice-question-heading"
          >
            <div className="practice-question__meta">
              <span>Cycle {cycleNumber}</span>
              <span>Question {questionIndex + 1} of {deck.length}</span>
            </div>
            <p id="practice-question-heading" className="practice-question__label">
              Choose the English meaning
            </p>
            <div className="practice-question__prompt" lang="ko">
              {currentEntry.koreanText}
            </div>
            <div className="practice-question__tools">
              <button
                type="button"
                aria-expanded={hintVisible}
                aria-controls="practice-hint"
                onClick={showHint}
              >
                Hint
              </button>
              <SpeechControlsContent
                text={currentEntry.koreanText}
                compact
                player={player}
              />
            </div>

            {hintVisible && (
              <div id="practice-hint" className="practice-hint">
                <p><strong>Romanization:</strong> {currentEntry.romanization}</p>
                <p>
                  <strong>Tags:</strong>{' '}
                  {currentEntry.tags.length > 0
                    ? currentEntry.tags.join(', ')
                    : 'No tags'}
                </p>
              </div>
            )}

            <p className="practice-feedback" aria-live="polite">
              {outcome === 'answering' && `${remainingAttempts} attempts remaining`}
              {outcome === 'correct' && 'Correct! Continue when you are ready.'}
              {outcome === 'missed' &&
                `The correct answer is “${currentEntry.englishMeaning.trim()}”.`}
            </p>
          </article>

          <div className="practice-answers" aria-label="English answer choices">
            {choices.map((choice) => {
              const isWrong = wrongChoiceKeys.has(choice.key)
              const isCorrect = choice.key === correctKey
              const revealCorrect = outcome !== 'answering' && isCorrect
              const className = [
                'practice-answer',
                isWrong ? 'practice-answer--wrong' : '',
                revealCorrect ? 'practice-answer--correct' : '',
              ].filter(Boolean).join(' ')

              return (
                <button
                  key={choice.key}
                  type="button"
                  className={className}
                  disabled={outcome !== 'answering' || isWrong}
                  aria-label={
                    isWrong
                      ? `${choice.label}, incorrect`
                      : revealCorrect
                        ? `${choice.label}, correct`
                        : choice.label
                  }
                  onClick={() => chooseAnswer(choice)}
                >
                  <span>{choice.label}</span>
                  {isWrong && <small>Incorrect</small>}
                  {revealCorrect && <small>Correct</small>}
                </button>
              )
            })}
          </div>

          {outcome !== 'answering' && (
            <div className="practice-next">
              <button type="button" onClick={nextQuestion}>Next question</button>
            </div>
          )}
        </div>
      ) : null}
    </>
  )
}
