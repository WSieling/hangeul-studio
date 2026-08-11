import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HangulComposer } from './HangulComposer'

async function chooseGa(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Initial ㄱ (기역)' }))
  await user.click(screen.getByRole('button', { name: 'Vowel ㅏ (아)' }))
}

describe('HangulComposer', () => {
  afterEach(cleanup)

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('composes through the three stages, appends a final, and resets the slots', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)

    expect(screen.getAllByRole('button', { name: /^Initial / })).toHaveLength(19)
    expect(screen.queryByRole('button', { name: /^Vowel / })).not.toBeInTheDocument()
    await chooseGa(user)
    await user.click(screen.getByRole('button', { name: 'Final ㄱ' }))

    expect(screen.getByRole('textbox')).toHaveValue('각')
    expect(screen.getByLabelText('Syllable preview')).toHaveTextContent('Initial—')
    expect(screen.getByLabelText('Syllable preview')).toHaveTextContent('Vowel—')
    expect(screen.getAllByRole('button', { name: /^Initial / })).toHaveLength(19)
    expect(screen.queryByRole('button', { name: 'Vowel ㅏ (아)' })).not.toBeInTheDocument()
  })

  it('uses the dedicated blank batchim button', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)

    await chooseGa(user)
    await user.click(screen.getByRole('button', { name: 'No final consonant (blank batchim)' }))

    expect(screen.getByRole('textbox')).toHaveValue('가')
  })

  it('shows pending and valid continuations before composing a valid Shift-click cluster', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)
    await chooseGa(user)

    fireEvent.click(screen.getByRole('button', { name: 'Final ㄱ' }), { shiftKey: true })

    expect(screen.getByRole('button', { name: 'Final ㄱ' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', {
      name: 'Final ㅅ, valid double batchim continuation',
    })).toHaveClass('hangul-composer__key--continuation')
    expect(screen.getByRole('status')).toHaveTextContent('Valid continuations: ㅅ')

    fireEvent.click(screen.getByRole('button', {
      name: 'Final ㅅ, valid double batchim continuation',
    }), { shiftKey: true })

    expect(screen.getByRole('textbox')).toHaveValue('갃')
    expect(screen.getAllByRole('button', { name: /^Initial / })).toHaveLength(19)
    expect(screen.queryByRole('button', { name: 'Vowel ㅏ (아)' })).not.toBeInTheDocument()
  })

  it('gives recoverable guidance for an invalid Shift-click pair', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)
    await chooseGa(user)

    fireEvent.click(screen.getByRole('button', { name: 'Final ㄱ' }), { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Final ㄴ' }), { shiftKey: true })

    expect(screen.getByRole('alert')).toHaveTextContent('ㄱ + ㄴ is not a valid double batchim')
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Final ㄱ' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', {
      name: 'Final ㅅ, valid double batchim continuation',
    }), { shiftKey: true })
    expect(screen.getByRole('textbox')).toHaveValue('갃')
  })

  it('uses Back to revisit earlier choices and clears a pending double batchim', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)
    await chooseGa(user)

    fireEvent.click(screen.getByRole('button', { name: 'Final ㄱ' }), { shiftKey: true })
    await user.click(screen.getByRole('button', { name: '← Back to vowels' }))

    expect(screen.queryByRole('button', { name: 'Final ㄱ' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vowel ㅏ (아)' })).toBeInTheDocument()
    expect(screen.getByLabelText('Syllable preview')).toHaveTextContent('Vowel—')

    await user.click(screen.getByRole('button', { name: '← Back to initial consonants' }))
    await user.click(screen.getByRole('button', { name: 'Initial ㄴ (니은)' }))

    expect(screen.queryByRole('button', { name: 'Final ㄱ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Initial ㄴ (니은)' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vowel ㅏ (아)' })).toBeInTheDocument()
    expect(screen.getByLabelText('Syllable preview')).toHaveTextContent('Initialㄴ')
    expect(screen.getByLabelText('Syllable preview')).toHaveTextContent('Vowel—')
  })

  it('recovers from a pending non-cluster final by accepting a normal single final', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)
    await chooseGa(user)

    fireEvent.click(screen.getByRole('button', { name: 'Final ㅅ' }), { shiftKey: true })
    expect(screen.getByRole('alert')).toHaveTextContent('ㅅ cannot begin a double batchim')

    await user.click(screen.getByRole('button', { name: 'Final ㄴ' }))

    expect(screen.getByRole('textbox')).toHaveValue('간')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Added 간')
  })

  it('replaces a pending non-cluster final with a new Shift-clicked first final', async () => {
    const user = userEvent.setup()
    render(<HangulComposer />)
    await chooseGa(user)

    fireEvent.click(screen.getByRole('button', { name: 'Final ㅅ' }), { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Final ㄱ' }), { shiftKey: true })

    expect(screen.getByRole('status')).toHaveTextContent('ㄱ replaced the pending final')
    expect(screen.getByRole('button', { name: 'Final ㄱ' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', {
      name: 'Final ㅅ, valid double batchim continuation',
    }), { shiftKey: true })
    expect(screen.getByRole('textbox')).toHaveValue('갃')
  })

  it('supports direct editing and controlled value callbacks', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<HangulComposer value="한" onChange={onChange} />)

    await user.type(screen.getByRole('textbox'), '글')

    expect(onChange).toHaveBeenCalledWith('한글')
    expect(screen.getByRole('textbox')).toHaveValue('한')
  })

  it('adds space and punctuation, deletes one Unicode character, and confirms clear', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
    render(<HangulComposer defaultValue="한😀" />)

    await user.click(screen.getByRole('button', { name: 'Space' }))
    await user.click(screen.getByRole('button', { name: 'Add !' }))
    expect(screen.getByRole('textbox')).toHaveValue('한😀 !')

    await user.click(screen.getByRole('button', { name: 'Delete last character' }))
    expect(screen.getByRole('textbox')).toHaveValue('한😀 ')

    await user.click(screen.getByRole('button', { name: 'Delete last character' }))
    await user.click(screen.getByRole('button', { name: 'Delete last character' }))
    expect(screen.getByRole('textbox')).toHaveValue('한')

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('textbox')).toHaveValue('한')
    expect(screen.getByRole('status')).toHaveTextContent('Clear canceled')

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('translates the current composed text in a dialog', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        configured: true,
        success: true,
        sourceLanguage: 'ko',
        targetLanguage: 'en',
        sourceText: '야옹',
        translatedText: 'meow',
        error: null,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<HangulComposer defaultValue="야옹" />)

    await user.click(screen.getByRole('button', { name: 'Translate' }))

    expect(screen.getByRole('dialog', { name: 'English translation' }))
      .toBeInTheDocument()
    expect(screen.getByText('야옹', { selector: '.translation-result p' }))
      .toBeInTheDocument()
    expect(await screen.findByText('meow')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/translation', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: '야옹' }),
    })

    await user.click(screen.getByRole('button', {
      name: 'Close English translation',
    }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  })

  it('disables blank translation and allows failed translations to retry', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({
          configured: false,
          success: false,
          error: {
            code: 'translation_not_configured',
            message: 'Translation is not configured.',
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({
          configured: true,
          success: true,
          translatedText: 'hello',
        }),
      })
    vi.stubGlobal('fetch', fetchMock)
    const { rerender } = render(<HangulComposer value="   " />)

    expect(screen.getByRole('button', { name: 'Translate' })).toBeDisabled()

    rerender(<HangulComposer value="안녕" />)
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('Translation is not configured.')

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('hello')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
