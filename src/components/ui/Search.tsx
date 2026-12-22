import { auditActivity } from '../../application/activity'
import { useEffect, useState, useId, useRef } from 'react'
import { numberFormatter } from '../../lib/format'
import { accountingMoney } from '../../application/accountingApi'
import { normalizeSearch } from '../../lib/search'
import { api } from '../../lib/api'
import { inputClass, secondary } from '../contabilidad/AccountingControls'
import type { fields } from '../../domain/policy'

export type Option = {
  id: number
  kind?: string
  description?: string
  name: string
  code: string
  price?: number | null
  stock?: number
  minimum?: number
  unit?: string
  fractional?: boolean
  supplier?: string | null
  email?: string
  phone?: string
  document?: string
}
type Page = { rows: Option[]; more: boolean; columns: (keyof typeof fields)[] }
type Props = {
  entity:
    | 'clients'
    | 'products'
    | 'materials'
    | 'local'
    | 'panelItems'
    | 'panelProducts'
    | 'panelMaterials'
    | 'panelCustomers'
    | 'panelPresentations'
  options?: Option[]
  consume?: boolean
  label: string
  value?: Option
  onChange: (value?: Option) => void
  inactive?: boolean
  placeholder?: string
  allowNegative?: boolean
  required?: boolean
  inline?: boolean
  clearOnTyping?: boolean
}
export default function Search({
  entity,
  options,
  consume,
  label,
  value,
  onChange,
  inactive,
  placeholder,
  allowNegative,
  required,
  inline,
  clearOnTyping,
}: Props) {
  const [q, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [result, setData] = useState<Page>()
  const [active, setActive] = useState(-1)
  const [open, setOpen] = useState(false)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open || entity === 'local') return
    const controller = new AbortController()
    setData(undefined)
    setError('')
    setActive(-1)
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ entity, q, page: String(page) })
      if (inactive) params.set('inactive', '1')
      api<Page>('/api/search?' + params, { signal: controller.signal })
        .then((result) => {
          if (!controller.signal.aborted) setData(result)
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message)
        })
    }, 140)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [entity, q, page, open, inactive, retry])
  useEffect(() => {
    if (active >= 0) document.getElementById(id + '-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active, id])
  const data = options && open ? localPage(options, q, page) : result
  const empty = (o: Option) => (entity === 'products' || consume) && Number(o.stock) <= 0
  function finishSearch() {
    if (open && q.trim()) void auditActivity({ action: 'search', entity })
  }
  function choose(row: Option) {
    void auditActivity({ action: 'search', entity, id: row.id })
    onChange(row)
    setOpen(false)
    setQuery('')
    setActive(-1)
    setPage(0)
    setData(undefined)
  }
  function go(p: number) {
    setPage(p)
    setActive(-1)
    setData(undefined)
    input.current?.focus()
  }
  return (
    <div
      className="relative min-w-0 text-sm"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          finishSearch()
          setOpen(false)
          setActive(-1)
          setQuery('')
          setPage(0)
        }
      }}
    >
      <label htmlFor={id} className="font-semibold text-slate-700">
        {label}
      </label>
      <div className="flex gap-1">
        <input
          ref={input}
          id={id}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={id + '-list'}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? id + '-' + active : undefined}
          className={inputClass + ' min-w-0'}
          placeholder={value ? value.name + ' · ' + value.code : (placeholder ?? 'Buscar por nombre o código')}
          value={open ? q : value ? value.name + ' · ' + value.code : ''}
          required={required && !value}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            if (clearOnTyping && value) onChange()
            setQuery(e.target.value)
            setPage(0)
            setOpen(true)
            setData(undefined)
            setActive(-1)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Tab') {
              finishSearch()
              setQuery('')
              setActive(-1)
              setPage(0)
              setOpen(false)
              return
            }
            const rows = data?.rows ?? []
            if (e.key === 'Enter' && open) {
              e.preventDefault()
              const row = rows[active]
              if (row && !empty(row)) choose(row)
              return
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setOpen(true)
              const step = e.key === 'ArrowDown' ? 1 : -1
              let next = active < 0 && step === -1 ? rows.length : active
              do {
                next += step
              } while (rows[next] && empty(rows[next]))
              if (rows[next]) setActive(next)
              else if (step === 1 && data?.more) go(page + 1)
              else if (step === -1 && page) go(page - 1)
            }
          }}
        />
        {(q || value) && (
          <button
            type="button"
            aria-label={'Limpiar ' + label}
            className="px-2 text-lg"
            onClick={() => {
              onChange()
              setQuery('')
              go(0)
              setOpen(true)
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && (
        <div
          className={`mt-1 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg ${inline ? 'w-full' : 'absolute left-0 z-30 w-96 max-w-[80vw]'}`}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div role="status" className="px-2 text-xs">
            {error ? (
              <button type="button" className={secondary} onClick={() => setRetry(retry + 1)}>
                {error} Reintentar
              </button>
            ) : !data ? (
              'Buscando…'
            ) : !data.rows.length ? (
              'Sin coincidencias'
            ) : q ? (
              ''
            ) : (
              'Todas las opciones'
            )}
          </div>
          <ul id={id + '-list'} role="listbox">
            {data?.rows.map((row, index) => {
              const out = empty(row)
              const low = (entity === 'products' || consume) && Number(row.stock) <= Number(row.minimum)
              return (
                <li key={row.id}>
                  <button
                    id={id + '-' + index}
                    type="button"
                    role="option"
                    aria-selected={row.id === value?.id && !out}
                    disabled={out}
                    tabIndex={-1}
                    onClick={() => choose(row)}
                    className={
                      'w-full text-left rounded-md p-2 ' +
                      (out ? 'cursor-not-allowed ' : 'hover:bg-slate-50 ') +
                      (index === active ? 'ring-2 ring-inset ring-cyan-600 ' : '') +
                      (out ? 'bg-rose-50 text-rose-700' : low ? 'bg-amber-50 text-amber-700' : '')
                    }
                  >
                    {entity === 'products' ? (
                      <span className="grid gap-1">
                        <span className="font-semibold">
                          {data.columns.includes('name') && row.name}
                          {data.columns.includes('code') && <span className="ml-2 text-xs">{row.code}</span>}
                        </span>
                        <span className="flex flex-wrap gap-x-3 text-xs tabular-nums">
                          {data.columns.includes('price') && (
                            <span>
                              {row.price == null ? 'Sin precio' : accountingMoney.format(row.price) + '/kg'}
                            </span>
                          )}
                          {data.columns.includes('stock') && (
                            <span>
                              Stock {numberFormatter.format(row.stock ?? 0)}
                              {data.columns.includes('unit') && ' ' + row.unit}
                            </span>
                          )}
                          {!data.columns.includes('stock') && data.columns.includes('unit') && (
                            <span>{row.unit}</span>
                          )}
                          {(out || low) && <strong>{out ? 'Agotado' : 'Stock bajo'}</strong>}
                        </span>
                      </span>
                    ) : (
                      <>
                        {data.columns
                          .map((field) =>
                            field === 'price'
                              ? row.price == null
                                ? 'Sin precio'
                                : '$' + row.price
                              : field === 'stock'
                                ? 'Stock ' + row.stock
                                : row[field],
                          )
                          .filter((v) => v != null)
                          .join(' · ')}{' '}
                        {out ? ' · Agotado' : low ? ' · Stock bajo' : ''}
                      </>
                    )}
                  </button>
                  {out && allowNegative && (
                    <button type="button" className={secondary} onClick={() => choose(row)}>
                      Usar con saldo negativo
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="flex justify-between">
            {page > 0 && (
              <button type="button" className={secondary} onClick={() => go(page - 1)}>
                Anterior
              </button>
            )}
            {data?.more && (
              <button type="button" className={secondary} onClick={() => go(page + 1)}>
                Siguiente
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function localPage(options: Option[], query: string, page: number): Page {
  const term = normalizeSearch(query)
  const matches = options
    .map((option) => {
      const parts = [
        option.name,
        option.code,
        option.description ?? '',
        String(option.id),
        option.unit ?? '',
        String(option.stock ?? ''),
      ].map(normalizeSearch)
      return { option, exact: parts.includes(term), hit: parts.some((p) => p.includes(term)) }
    })
    .filter((row) => row.hit)
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        a.option.name.localeCompare(b.option.name, 'es-AR') ||
        a.option.id - b.option.id,
    )
  return {
    rows: matches.slice(page * 20, page * 20 + 20).map((row) => row.option),
    columns: options.some((o) => o.stock !== undefined) ? ['name', 'code', 'stock', 'unit'] : ['name', 'code'],
    more: matches.length > (page + 1) * 20,
  }
}
