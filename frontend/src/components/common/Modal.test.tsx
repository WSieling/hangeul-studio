import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

function ModalHarness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open editor</button>
      {open && (
        <Modal title="Edit entry" closeLabel="Close editor" onClose={() => setOpen(false)}>
          <label>Name <input /></label>
          <button type="button">Save</button>
        </Modal>
      )}
    </>
  )
}

describe('Modal', () => {
  afterEach(cleanup)

  it('labels the dialog, focuses it, traps focus, and restores the opener', async () => {
    const user = userEvent.setup()
    render(<ModalHarness />)
    const opener = screen.getByRole('button', { name: 'Open editor' })
    await user.click(opener)

    const close = screen.getByRole('button', { name: 'Close editor' })
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument()
    expect(close).toHaveFocus()

    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
  })

  it('closes from the X and backdrop but ignores pointer events inside', async () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <Modal title="Editor" onClose={onClose}><input aria-label="Value" /></Modal>,
    )

    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
    expect(onClose).toHaveBeenCalledOnce()

    onClose.mockClear()
    rerender(
      <Modal title="Editor" onClose={onClose}><input aria-label="Value" /></Modal>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Close modal' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
