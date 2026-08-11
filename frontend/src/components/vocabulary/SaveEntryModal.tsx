import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  ApiError,
  vocabularyApi,
  type SaveVocabularyEntry,
  type VocabularyEntry,
} from '../../api/vocabulary'
import { translationApi } from '../../api/translation'
import { romanizeRevised } from '../../romanization'
import { Modal } from '../common'
import { MAX_TAGS, MAX_TAG_LENGTH, TagInput } from './TagInput'
import './SaveEntryModal.css'

const MAX_LENGTHS = {
  koreanText: 500,
  englishMeaning: 1000,
  romanization: 500,
  pronunciationNotes: 1000,
} as const

type TranslationState = 'idle' | 'translating' | 'translated' | 'unavailable' | 'failed'
type FieldName = keyof SaveVocabularyEntry
type FieldErrors = Partial<Record<FieldName, string[]>>

interface CommonProps {
  onClose(): void
  onSaved(entry: VocabularyEntry): void
}

interface CreateProps extends CommonProps {
  mode?: 'create'
  initialKoreanText: string
  keepOpenAfterSave?: boolean
  entry?: never
}

interface EditProps extends CommonProps {
  mode: 'edit'
  entry: VocabularyEntry
  initialKoreanText?: never
  keepOpenAfterSave?: never
}

export type SaveEntryModalProps = CreateProps | EditProps

export function SaveEntryModal(props: SaveEntryModalProps) {
  const isEdit = props.mode === 'edit'
  const isBulkCreate = !isEdit && props.keepOpenAfterSave === true
  const existing = isEdit ? props.entry : undefined
  const [form, setForm] = useState<SaveVocabularyEntry>(() => {
    if (props.mode === 'edit') {
      return {
        koreanText: props.entry.koreanText,
        englishMeaning: props.entry.englishMeaning,
        romanization: props.entry.romanization,
        pronunciationNotes: props.entry.pronunciationNotes,
        tags: props.entry.tags,
      }
    }
    const koreanText = props.initialKoreanText.trim()
    return {
      koreanText,
      englishMeaning: '',
      romanization: romanizeRevised(koreanText),
      pronunciationNotes: '',
      tags: [],
    }
  })
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([])
  const [tagLoadFailed, setTagLoadFailed] = useState(false)
  const [translationState, setTranslationState] = useState<TranslationState>('idle')
  const [translationMessage, setTranslationMessage] = useState('')
  const [replacement, setReplacement] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [saveError, setSaveError] = useState('')
  const [saveConfirmation, setSaveConfirmation] = useState('')
  const [saving, setSaving] = useState(false)
  const englishEdited = useRef(false)
  const romanizationEdited = useRef(isEdit)

  useEffect(() => {
    let active = true
    void vocabularyApi.listTags()
      .then((tags) => {
        if (active) setTagSuggestions(tags)
      })
      .catch(() => {
        if (active) setTagLoadFailed(true)
      })
    return () => {
      active = false
    }
  }, [])

  const translate = async () => {
    const sourceText = form.koreanText.trim()
    if (!sourceText) return
    setTranslationState('translating')
    setTranslationMessage('')
    setReplacement('')
    try {
      const body = await translationApi.translateKoreanToEnglish(sourceText)
      if (!body.success || !body.translatedText) {
        const unavailable = body.configured === false
          || body.error?.code === 'translation_not_configured'
        setTranslationState(unavailable ? 'unavailable' : 'failed')
        setTranslationMessage(
          body.error?.message
          ?? (unavailable ? 'Translation is unavailable.' : 'Translation failed.'),
        )
        return
      }

      const translated = body.translatedText.trim()
      setTranslationState('translated')
      setTranslationMessage('Translation ready.')
      if (englishEdited.current || form.englishMeaning.trim()) {
        setReplacement(translated)
      } else {
        setForm((current) => ({ ...current, englishMeaning: translated }))
      }
    } catch {
      setTranslationState('failed')
      setTranslationMessage('Translation failed. Check the service and try again.')
    }
  }

  useEffect(() => {
    if (!isEdit) void translate()
    // The opening snapshot is intentionally translated only once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setField = (field: Exclude<FieldName, 'tags'>, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
    setSaveConfirmation('')
  }

  const setKoreanText = (value: string) => {
    setForm((current) => ({
      ...current,
      koreanText: value,
      romanization:
        !isEdit && !romanizationEdited.current
          ? romanizeRevised(value.trim())
          : current.romanization,
    }))
    setFieldErrors((current) => ({
      ...current,
      koreanText: undefined,
      romanization: undefined,
    }))
    setSaveConfirmation('')
  }

  const validate = () => {
    const errors: FieldErrors = {}
    const required: Array<Exclude<FieldName, 'tags' | 'pronunciationNotes'>> = [
      'koreanText',
      'romanization',
      'englishMeaning',
    ]
    for (const field of required) {
      if (!form[field].trim()) {
        errors[field] = [`${field === 'koreanText'
          ? 'Korean text'
          : field === 'englishMeaning'
            ? 'English meaning'
            : 'Romanization'} is required.`]
      }
    }
    for (const [field, maxLength] of Object.entries(MAX_LENGTHS) as Array<
      [keyof typeof MAX_LENGTHS, number]
    >) {
      if (form[field].trim().length > maxLength) {
        errors[field] = [`${field === 'pronunciationNotes'
          ? 'Pronunciation notes'
          : field === 'koreanText'
            ? 'Korean text'
            : field === 'englishMeaning'
              ? 'English meaning'
              : 'Romanization'} cannot exceed ${maxLength} characters.`]
      }
    }
    if (form.tags.length > MAX_TAGS || form.tags.some((tag) => tag.length > MAX_TAG_LENGTH)) {
      errors.tags = [`Tags must be at most ${MAX_TAG_LENGTH} characters, with no more than ${MAX_TAGS} tags.`]
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError('')
    setSaveConfirmation('')
    if (!validate()) return
    setSaving(true)
    const payload: SaveVocabularyEntry = {
      koreanText: form.koreanText.trim(),
      englishMeaning: form.englishMeaning.trim(),
      romanization: form.romanization.trim(),
      pronunciationNotes: form.pronunciationNotes.trim(),
      tags: form.tags,
    }
    try {
      const saved = existing
        ? await vocabularyApi.update(existing.id, payload)
        : await vocabularyApi.create(payload)
      props.onSaved(saved)
      if (isBulkCreate) {
        setTagSuggestions((current) =>
          [...new Set([...current, ...saved.tags])].sort((left, right) =>
            left.localeCompare(right),
          ),
        )
        setForm({
          koreanText: '',
          englishMeaning: '',
          romanization: '',
          pronunciationNotes: '',
          tags: [],
        })
        setFieldErrors({})
        setTranslationState('idle')
        setTranslationMessage('')
        setReplacement('')
        englishEdited.current = false
        romanizationEdited.current = false
        setSaveConfirmation(`Saved “${saved.koreanText}”. Enter another entry.`)
      } else {
        props.onClose()
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setSaveError(error.message)
        setFieldErrors(error.validationErrors)
      } else {
        setSaveError('The entry could not be saved. Please try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  const fieldError = (field: FieldName) => fieldErrors[field]?.join(' ')

  return (
    <Modal
      title={
        isEdit
          ? 'Edit vocabulary entry'
          : isBulkCreate
            ? 'Bulk save vocabulary'
            : 'Save to vocabulary'
      }
      closeLabel="Close vocabulary entry form"
      className="save-entry-modal"
      onClose={() => {
        if (!saving) props.onClose()
      }}
    >
      <form className="save-entry-form" onSubmit={submit} noValidate>
        <FormField
          label="Korean text"
          value={form.koreanText}
          maxLength={MAX_LENGTHS.koreanText}
          error={fieldError('koreanText')}
          lang="ko"
          disabled={saving}
          onChange={setKoreanText}
        />
        <FormField
          label="Romanization"
          value={form.romanization}
          maxLength={MAX_LENGTHS.romanization}
          error={fieldError('romanization')}
          disabled={saving}
          onChange={(value) => {
            romanizationEdited.current = true
            setField('romanization', value)
          }}
        />
        <div className="translation-panel" role="status" aria-live="polite">
          <div>
            <strong>English translation</strong>
            {translationState === 'translating' && <span>Translating…</span>}
            {translationState === 'translated' && <span>{translationMessage}</span>}
            {translationState === 'unavailable' && <span>{translationMessage} Enter a meaning manually.</span>}
            {translationState === 'failed' && <span>{translationMessage}</span>}
            {translationState === 'idle' && isEdit && <span>Existing meaning retained.</span>}
          </div>
          {translationState !== 'translating' && (
            <button type="button" disabled={saving} onClick={() => void translate()}>
              {translationState === 'idle' ? 'Translate' : 'Retry'}
            </button>
          )}
        </div>
        {replacement && (
          <div className="translation-replacement">
            <span>New translation: <strong>{replacement}</strong></span>
            <button
              type="button"
              onClick={() => {
                setForm((current) => ({ ...current, englishMeaning: replacement }))
                setReplacement('')
              }}
            >
              Replace English meaning
            </button>
          </div>
        )}
        <FormField
          label="English meaning"
          value={form.englishMeaning}
          maxLength={MAX_LENGTHS.englishMeaning}
          error={fieldError('englishMeaning')}
          disabled={saving}
          onChange={(value) => {
            englishEdited.current = true
            setReplacement('')
            setField('englishMeaning', value)
          }}
        />
        <FormField
          label="Pronunciation notes (optional)"
          value={form.pronunciationNotes}
          maxLength={MAX_LENGTHS.pronunciationNotes}
          error={fieldError('pronunciationNotes')}
          multiline
          disabled={saving}
          onChange={(value) => setField('pronunciationNotes', value)}
        />
        <TagInput
          tags={form.tags}
          suggestions={tagSuggestions}
          error={fieldError('tags')}
          disabled={saving}
          onChange={(tags) => {
            setForm((current) => ({ ...current, tags }))
            setFieldErrors((current) => ({ ...current, tags: undefined }))
            setSaveConfirmation('')
          }}
        />
        {tagLoadFailed && (
          <p className="nonblocking-note">Previous tags are unavailable. You can still add and save tags.</p>
        )}
        {saveError && <p className="save-entry-form__error" role="alert">{saveError}</p>}
        {saveConfirmation && (
          <p className="save-entry-form__confirmation" role="status">
            {saveConfirmation}
          </p>
        )}
        <div className="save-entry-form__actions">
          <button type="button" disabled={saving} onClick={props.onClose}>Cancel</button>
          <button type="submit" disabled={saving}>
            {saving
              ? 'Saving…'
              : isEdit
                ? 'Save changes'
                : isBulkCreate
                  ? 'Save and add another'
                  : 'Save entry'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

interface FormFieldProps {
  label: string
  value: string
  maxLength: number
  error?: string
  multiline?: boolean
  lang?: string
  disabled?: boolean
  onChange(value: string): void
}

function FormField({
  label,
  value,
  maxLength,
  error,
  multiline = false,
  lang,
  disabled,
  onChange,
}: FormFieldProps) {
  const id = useId()
  const Component = multiline ? 'textarea' : 'input'
  return (
    <div className="save-entry-form__field">
      <label htmlFor={id}>{label}</label>
      <Component
        id={id}
        value={value}
        maxLength={maxLength}
        aria-invalid={Boolean(error)}
        lang={lang}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <small>{value.length}/{maxLength}</small>
      {error && <span className="field-error">{error}</span>}
    </div>
  )
}
