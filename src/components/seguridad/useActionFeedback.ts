import { useState } from 'react'

// Los formularios comparten el estado de envío y los mensajes de cada operación.
export function useActionFeedback() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)

  function clear() {
    setError(false)
    setMessage('')
  }

  async function perform(work: () => Promise<void | string>, success: string) {
    setBusy(true)
    clear()
    try {
      const outcome = await work()
      setMessage(outcome ?? success)
    } catch (caught) {
      setError(true)
      setMessage(caught instanceof Error ? caught.message : 'No se pudo completar la operación.')
    } finally {
      setBusy(false)
    }
  }

  return { busy, message, error, perform, clear }
}
