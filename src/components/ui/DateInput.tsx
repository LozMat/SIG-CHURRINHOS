import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef } from 'react'
import { operatingDate } from '../../domain/operatingCalendar'

type DateInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'placeholder'> & { wrapperClassName?: string }

export default function DateInput({ value, defaultValue, onInput, onBlur, wrapperClassName, 'aria-describedby': describedBy, ...props }: DateInputProps) {
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const controlled = value !== undefined
  const [hasNativeContent, setHasNativeContent] = useState(!controlled && Boolean(defaultValue))
  const empty = !value && !hasNativeContent
  const hint = operatingDate().split('-').reverse().join('/')

  function syncHint(field: HTMLInputElement) {
    setHasNativeContent(field.validity.badInput || (!controlled && Boolean(field.value)))
  }

  useEffect(() => {
    const field = input.current
    if (!field?.form) return
    const form = field.form
    let frame = 0
    const reset = () => {
      window.cancelAnimationFrame(frame)
      // El navegador restablece los valores después de emitir reset.
      frame = window.requestAnimationFrame(() => {
        setHasNativeContent(field.validity.badInput || (!controlled && Boolean(field.value)))
      })
    }
    form.addEventListener('reset', reset)
    return () => {
      form.removeEventListener('reset', reset)
      window.cancelAnimationFrame(frame)
    }
  }, [controlled])

  return (
    <span className={['date-field', wrapperClassName].filter(Boolean).join(' ')} data-empty={empty}>
      <input {...props} type="date" ref={input} placeholder={hint} value={value} defaultValue={defaultValue}
        aria-describedby={empty ? [describedBy, hintId].filter(Boolean).join(' ') : describedBy}
        onInput={(event) => {
          syncHint(event.currentTarget)
          onInput?.(event)
        }}
        onBlur={(event) => {
          syncHint(event.currentTarget)
          onBlur?.(event)
        }} />
      {empty && <>
        <span aria-hidden="true" className="date-field-placeholder text-slate-500">{hint}</span>
        <span hidden id={hintId}>Fecha de hoy {hint}</span>
      </>}
    </span>
  )
}
