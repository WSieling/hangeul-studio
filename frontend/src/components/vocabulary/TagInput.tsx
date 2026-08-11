import { useId, useMemo, useState, type KeyboardEvent } from 'react'

export const MAX_TAGS = 20
export const MAX_TAG_LENGTH = 50

interface TagInputProps {
  tags: string[]
  suggestions: string[]
  disabled?: boolean
  error?: string
  onChange(tags: string[]): void
}

function normalizeTag(value: string) {
  return value.trim().toLowerCase()
}

export function TagInput({
  tags,
  suggestions,
  disabled = false,
  error,
  onChange,
}: TagInputProps) {
  const [input, setInput] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const listboxId = useId()
  const errorId = useId()
  const normalizedTags = useMemo(
    () => new Set(tags.map((tag) => tag.toLowerCase())),
    [tags],
  )
  const filteredSuggestions = useMemo(() => {
    const query = input.trim().toLowerCase()
    return suggestions
      .filter((tag) => !normalizedTags.has(tag.toLowerCase()))
      .filter((tag) => !query || tag.toLowerCase().includes(query))
  }, [input, normalizedTags, suggestions])

  const addTag = (value: string) => {
    const normalized = normalizeTag(value)
    if (
      !normalized ||
      normalized.length > MAX_TAG_LENGTH ||
      tags.length >= MAX_TAGS ||
      normalizedTags.has(normalized)
    ) {
      setInput('')
      return
    }
    onChange([...tags, normalized])
    setInput('')
    setOpen(false)
    setActiveIndex(-1)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && filteredSuggestions.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) => (current + 1) % filteredSuggestions.length)
    } else if (event.key === 'ArrowUp' && filteredSuggestions.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((current) =>
        current <= 0 ? filteredSuggestions.length - 1 : current - 1,
      )
    } else if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addTag(
        event.key === 'Enter' && activeIndex >= 0
          ? filteredSuggestions[activeIndex]
          : input,
      )
    } else if (event.key === 'Escape') {
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div className="tag-input">
      <label htmlFor={`${listboxId}-input`}>Tags</label>
      <div className="tag-input__chips">
        {tags.map((tag) => (
          <span className="tag-input__chip" key={tag.toLowerCase()}>
            {tag}
            <button
              type="button"
              aria-label={`Remove ${tag} tag`}
              disabled={disabled}
              onClick={() =>
                onChange(tags.filter((item) => item.toLowerCase() !== tag.toLowerCase()))
              }
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        id={`${listboxId}-input`}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && filteredSuggestions.length > 0}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
        }
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        value={input}
        maxLength={MAX_TAG_LENGTH}
        disabled={disabled || tags.length >= MAX_TAGS}
        placeholder={tags.length >= MAX_TAGS ? 'Tag limit reached' : 'Add or find a tag'}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setInput(event.target.value)
          setOpen(true)
          setActiveIndex(-1)
        }}
        onKeyDown={handleKeyDown}
      />
      {open && filteredSuggestions.length > 0 && (
        <ul id={listboxId} className="tag-input__suggestions" role="listbox">
          {filteredSuggestions.map((suggestion, index) => (
            <li
              id={`${listboxId}-option-${index}`}
              key={suggestion}
              role="option"
              aria-selected={activeIndex === index}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addTag(suggestion)}
            >
              {suggestion}
            </li>
          ))}
        </ul>
      )}
      <p className="field-help">
        Press Enter or comma to add a tag. {tags.length}/{MAX_TAGS}
      </p>
      {error && <p id={errorId} className="field-error">{error}</p>}
    </div>
  )
}
