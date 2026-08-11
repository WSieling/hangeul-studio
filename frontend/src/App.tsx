import { useEffect, useRef, useState } from 'react'
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import './App.css'
import type { VocabularyEntry } from './api/vocabulary'
import { HangulComposer } from './components/composer'
import { PracticePage } from './components/practice'
import { SpeechControls } from './components/speech/SpeechControls'
import { SaveEntryModal, VocabularyPage } from './components/vocabulary'
import { SpeechPlayerProvider } from './speech'

type BackendStatus = 'checking' | 'online' | 'offline'

interface ComposerPageProps {
  koreanText: string
  onKoreanTextChange: (value: string) => void
  onSaveRequested: () => void
  onBulkSaveRequested: () => void
  saveConfirmation: string
}

function ComposerPage({
  koreanText,
  onKoreanTextChange,
  onSaveRequested,
  onBulkSaveRequested,
  saveConfirmation,
}: ComposerPageProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const createSectionRef = useRef<HTMLElement>(null)
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking')
  const [backendCheck, setBackendCheck] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    const checkBackend = async () => {
      setBackendStatus('checking')
      try {
        const response = await fetch('/api/health', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        if (!response.ok) {
          throw new Error(`Health check returned ${response.status}.`)
        }
        setBackendStatus('online')
      } catch {
        if (!controller.signal.aborted) {
          setBackendStatus('offline')
        }
      }
    }

    void checkBackend()
    return () => controller.abort()
  }, [backendCheck])

  useEffect(() => {
    const state = location.state as { focusCreate?: boolean } | null
    if (!state?.focusCreate) return
    createSectionRef.current?.scrollIntoView?.({ block: 'start' })
    createSectionRef.current
      ?.querySelector<HTMLTextAreaElement>('textarea')
      ?.focus()
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  return (
    <>
      <div className="page-intro">
        <p className="eyebrow">Write · Listen</p>
        <h1>Compose and practice Korean</h1>
        <p>Build Hangul, then hear the same shared text without leaving your workspace.</p>
      </div>

      <div
        className={`backend-status backend-status--${backendStatus}`}
        role={backendStatus === 'offline' ? 'alert' : 'status'}
        aria-live="polite"
      >
        <span className="backend-status__dot" aria-hidden="true" />
        <div>
          <strong>
            {backendStatus === 'checking' && 'Checking vocabulary service…'}
            {backendStatus === 'online' && 'Vocabulary service connected'}
            {backendStatus === 'offline' && 'Vocabulary service is offline'}
          </strong>
          {backendStatus === 'offline' && (
            <p>Composition and browser speech remain available.</p>
          )}
        </div>
        {backendStatus === 'offline' && (
          <button type="button" onClick={() => setBackendCheck((value) => value + 1)}>
            Retry connection
          </button>
        )}
      </div>

      <div className="workspace-grid">
        <section ref={createSectionRef} className="workspace-card workspace-card--composer">
          <div className="section-heading">
            <span>01</span>
            <div>
              <p className="eyebrow">Create</p>
              <h2>Compose Hangul</h2>
              <p>Choose an initial, vowel, and optional final consonant.</p>
            </div>
          </div>
          <HangulComposer value={koreanText} onChange={onKoreanTextChange} />
          <div className="save-bar">
            <span>Ready to keep this text?</span>
            <div className="save-bar__actions">
              <button type="button" onClick={onBulkSaveRequested}>
                Bulk save
              </button>
              <button
                type="button"
                disabled={!koreanText.trim()}
                onClick={onSaveRequested}
              >
                Save
              </button>
            </div>
          </div>
          {saveConfirmation && (
            <p className="save-confirmation" role="status">{saveConfirmation}</p>
          )}
        </section>

        <section className="workspace-card workspace-card--speech">
          <div className="section-heading">
            <span>02</span>
            <div>
              <p className="eyebrow">Practice</p>
              <h2>Listen and repeat</h2>
              <p>The listening controls use your shared composed text.</p>
            </div>
          </div>
          <div className="shared-text-preview">
            <span>Now listening to</span>
            <strong lang="ko">{koreanText.trim() || '아직 작성된 텍스트가 없습니다'}</strong>
          </div>
          <SpeechControls text={koreanText} />
        </section>
      </div>
    </>
  )
}

function NotFoundPage() {
  return (
    <section className="route-placeholder" aria-labelledby="not-found-title">
      <p className="eyebrow">404</p>
      <h1 id="not-found-title">Page not found</h1>
      <p>The requested Hangeul Studio page does not exist.</p>
      <div className="not-found-links">
        <Link to="/composer">Open Composer</Link>
        <Link to="/practice">Open Practice</Link>
        <Link to="/vocabulary">Open Vocabulary</Link>
      </div>
    </section>
  )
}

function App() {
  const [koreanText, setKoreanText] = useState('')
  const [saveRequest, setSaveRequest] = useState<{
    initialKoreanText: string
    keepOpenAfterSave: boolean
  } | null>(null)
  const [saveConfirmation, setSaveConfirmation] = useState('')

  const savedEntry = (entry: VocabularyEntry) => {
    setSaveConfirmation(`Saved “${entry.koreanText}” to vocabulary.`)
  }

  return (
    <SpeechPlayerProvider>
      <div className="app-shell">
        <header className="app-header">
          <Link className="brand" to="/composer" aria-label="Hangeul Studio Composer">
            <span className="brand__mark" lang="ko" aria-hidden="true">한</span>
            <span>
              <strong>Hangeul Studio</strong>
              <small>Korean composition workspace</small>
            </span>
          </Link>
          <nav aria-label="Primary navigation">
            <NavLink to="/composer">Composer</NavLink>
            <NavLink to="/practice">Practice</NavLink>
            <NavLink to="/vocabulary">Vocabulary</NavLink>
          </nav>
        </header>

        <main id="main-content">
          <Routes>
            <Route path="/" element={<Navigate to="/composer" replace />} />
            <Route
              path="/composer"
              element={(
                <ComposerPage
                  koreanText={koreanText}
                  onKoreanTextChange={setKoreanText}
                  onSaveRequested={() => setSaveRequest({
                    initialKoreanText: koreanText.trim(),
                    keepOpenAfterSave: false,
                  })}
                  onBulkSaveRequested={() => setSaveRequest({
                    initialKoreanText: '',
                    keepOpenAfterSave: true,
                  })}
                  saveConfirmation={saveConfirmation}
                />
              )}
            />
            <Route
              path="/practice"
              element={<PracticePage />}
            />
            <Route
              path="/vocabulary"
              element={<VocabularyPage onLoadIntoComposer={setKoreanText} />}
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>

        {saveRequest !== null && (
          <SaveEntryModal
            initialKoreanText={saveRequest.initialKoreanText}
            keepOpenAfterSave={saveRequest.keepOpenAfterSave}
            onClose={() => setSaveRequest(null)}
            onSaved={savedEntry}
          />
        )}

        <footer>
          <span lang="ko">천천히, 꾸준히.</span>
          <span>Slowly and steadily.</span>
        </footer>
      </div>
    </SpeechPlayerProvider>
  )
}

export default App
