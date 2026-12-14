import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

interface AccountDialogProps {
  title: string
  busy: boolean
  onCancel: () => void
  children: ReactNode
  wide?: boolean
}

export default function AccountDialog({ title, busy, onCancel, children, wide }: AccountDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      className={`m-auto max-h-[90dvh] overflow-auto rounded-lg border border-slate-200 bg-white p-5 text-slate-900 shadow-lg backdrop:bg-slate-950/60 ${wide ? 'w-[min(55rem,calc(100vw-2rem))]' : 'w-[min(32rem,calc(100vw-2rem))]'}`}
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel() }}>
      <h2 className="mb-4 text-lg font-bold" id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
