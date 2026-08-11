import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ApiError,
  vocabularyApi,
  type VocabularyEntry,
  type VocabularyFilters,
} from '../../api/vocabulary'
import { useSpeechPlayer } from '../../speech'
import { SpeechControlsContent } from '../speech/SpeechControls'
import { SaveEntryModal } from './SaveEntryModal'
import './VocabularyPage.css'

interface VocabularyPageProps {
  onLoadIntoComposer(text: string): void
}

export function VocabularyPage({ onLoadIntoComposer }: VocabularyPageProps) {
  const navigate = useNavigate()
  const player = useSpeechPlayer()
  const [entries, setEntries] = useState<VocabularyEntry[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [draftSearch, setDraftSearch] = useState('')
  const [draftTag, setDraftTag] = useState('')
  const [filters, setFilters] = useState<VocabularyFilters>({})
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [tagsError, setTagsError] = useState('')
  const [actionError, setActionError] = useState('')
  const [editingEntry, setEditingEntry] = useState<VocabularyEntry | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [activeEntryId, setActiveEntryId] = useState<number | null>(null)
  const [activeText, setActiveText] = useState('')

  const loadTags = useCallback(async () => {
    setTagsError('')
    try {
      setTags(await vocabularyApi.listTags())
    } catch {
      setTagsError('Tags could not be loaded.')
    }
  }, [])

  useEffect(() => {
    void loadTags()
  }, [loadTags])

  useEffect(() => {
    let active = true
    setLoading(true)
    setListError('')
    void vocabularyApi.list(filters)
      .then((items) => {
        if (active) setEntries(items)
      })
      .catch(() => {
        if (active) setListError('Vocabulary entries could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [filters, refreshKey])

  const applyFilters = (event?: FormEvent) => {
    event?.preventDefault()
    setFilters({
      search: draftSearch.trim() || undefined,
      tag: draftTag || undefined,
    })
  }

  const applyTag = (tag: string) => {
    setDraftTag(tag)
    setFilters((current) => ({ ...current, tag }))
  }

  const resetFilters = () => {
    setDraftSearch('')
    setDraftTag('')
    setFilters({})
  }

  const playEntry = (entry: VocabularyEntry) => {
    setActionError('')
    if (player.play(entry.koreanText)) {
      setActiveEntryId(entry.id)
      setActiveText(entry.koreanText)
    }
  }

  const loadIntoComposer = (entry: VocabularyEntry) => {
    onLoadIntoComposer(entry.koreanText)
    navigate('/composer', { state: { focusCreate: true } })
  }

  const deleteEntry = async (entry: VocabularyEntry) => {
    if (!window.confirm(`Delete “${entry.koreanText}” from vocabulary?`)) return
    setActionError('')
    setDeletingId(entry.id)
    try {
      await vocabularyApi.delete(entry.id)
      setEntries((current) => current.filter((item) => item.id !== entry.id))
      if (activeEntryId === entry.id) {
        player.stop()
        setActiveEntryId(null)
        setActiveText('')
      }
    } catch (error) {
      setActionError(
        error instanceof ApiError
          ? error.message
          : `“${entry.koreanText}” could not be deleted.`,
      )
    } finally {
      setDeletingId(null)
    }
  }

  const savedEntry = (saved: VocabularyEntry) => {
    setEntries((current) =>
      current.map((entry) => entry.id === saved.id ? saved : entry),
    )
    if (activeEntryId === saved.id) setActiveText(saved.koreanText)
  }

  const hasFilters = Boolean(filters.search || filters.tag)
  const playbackActive =
    player.state.status === 'playing' || player.state.status === 'paused'

  return (
    <section className="vocabulary-page" aria-labelledby="vocabulary-title">
      <div className="page-intro vocabulary-page__intro">
        <div>
          <p className="eyebrow">Review · Listen</p>
          <h1 id="vocabulary-title">Vocabulary</h1>
          <p>Search saved Korean, filter by tag, and practice from one shared player.</p>
        </div>
        <div className="vocabulary-player" aria-label="Vocabulary speech player">
          <span className="vocabulary-player__text" lang="ko">
            {activeText || 'Choose an entry to listen'}
          </span>
          <SpeechControlsContent text={activeText} compact player={player} />
        </div>
      </div>

      <form className="vocabulary-filters" onSubmit={applyFilters}>
        <label>
          <span>Search vocabulary</span>
          <input
            type="search"
            value={draftSearch}
            placeholder="Korean, English, romanization, notes, or tags"
            onChange={(event) => setDraftSearch(event.target.value)}
          />
        </label>
        <label>
          <span>Tag</span>
          <select
            value={draftTag}
            disabled={Boolean(tagsError)}
            onChange={(event) => setDraftTag(event.target.value)}
          >
            <option value="">All tags</option>
            {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
          </select>
        </label>
        <div className="vocabulary-filters__actions">
          <button type="submit">Apply filters</button>
          <button type="button" onClick={resetFilters}>Reset</button>
          <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
            Refresh
          </button>
        </div>
      </form>

      {tagsError && (
        <p className="vocabulary-notice" role="alert">
          {tagsError}{' '}
          <button type="button" onClick={() => void loadTags()}>Retry tags</button>
        </p>
      )}
      {actionError && <p className="vocabulary-notice" role="alert">{actionError}</p>}

      {loading ? (
        <div className="vocabulary-state" role="status">Loading vocabulary…</div>
      ) : listError ? (
        <div className="vocabulary-state vocabulary-state--error" role="alert">
          <p>{listError}</p>
          <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="vocabulary-state">
          <h2>{hasFilters ? 'No matching entries' : 'Your vocabulary is empty'}</h2>
          <p>
            {hasFilters
              ? 'Adjust or reset the filters to see more entries.'
              : 'Save text from the Composer to start your collection.'}
          </p>
          {hasFilters && <button type="button" onClick={resetFilters}>Reset filters</button>}
        </div>
      ) : (
        <div className="vocabulary-grid" aria-label="Vocabulary entries">
          {entries.map((entry) => {
            const isActive = activeEntryId === entry.id && playbackActive
            return (
              <article
                key={entry.id}
                className={`vocabulary-card${isActive ? ' vocabulary-card--active' : ''}`}
                aria-label={`${entry.koreanText} vocabulary entry`}
              >
                <div className="vocabulary-card__heading">
                  <div>
                    <h2 lang="ko">{entry.koreanText}</h2>
                    <p className="vocabulary-card__romanization">{entry.romanization}</p>
                  </div>
                  {isActive && (
                    <span className="vocabulary-card__playing">
                      {player.state.status === 'paused' ? 'Paused' : 'Playing'}
                    </span>
                  )}
                </div>
                <p className="vocabulary-card__meaning">{entry.englishMeaning}</p>
                {entry.pronunciationNotes && (
                  <p className="vocabulary-card__notes">
                    <strong>Pronunciation:</strong> {entry.pronunciationNotes}
                  </p>
                )}
                {entry.tags.length > 0 && (
                  <div className="vocabulary-card__tags" aria-label={`Tags for ${entry.koreanText}`}>
                    {entry.tags.map((tag) => (
                      <button key={tag} type="button" onClick={() => applyTag(tag)}>
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
                <div className="vocabulary-card__actions">
                  <CardAction
                    icon="play"
                    label={`Play ${entry.koreanText}`}
                    disabled={!player.supported || player.state.voices.length === 0}
                    onClick={() => playEntry(entry)}
                  />
                  <CardAction
                    icon="load"
                    label={`Load ${entry.koreanText} into composer`}
                    onClick={() => loadIntoComposer(entry)}
                  />
                  <CardAction
                    icon="edit"
                    label={`Edit ${entry.koreanText}`}
                    onClick={() => setEditingEntry(entry)}
                  />
                  <CardAction
                    icon="delete"
                    label={`Delete ${entry.koreanText}`}
                    disabled={deletingId === entry.id}
                    onClick={() => void deleteEntry(entry)}
                  />
                </div>
              </article>
            )
          })}
        </div>
      )}

      {editingEntry && (
        <SaveEntryModal
          mode="edit"
          entry={editingEntry}
          onClose={() => setEditingEntry(null)}
          onSaved={savedEntry}
        />
      )}
    </section>
  )
}

type CardIcon = 'play' | 'load' | 'edit' | 'delete'

function CardAction({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: CardIcon
  label: string
  disabled?: boolean
  onClick(): void
}) {
  const paths = {
    play: <path d="m8 5 11 7-11 7Z" />,
    load: <><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 20h14" /></>,
    edit: <><path d="M4 20h4l11-11-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>,
    delete: <><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="m7 7 1 13h8l1-13" /></>,
  }
  return (
    <button
      type="button"
      className="vocabulary-card__action"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{paths[icon]}</svg>
    </button>
  )
}
