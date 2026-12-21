import { useState, useEffect } from 'react'
import { defaults, descriptions, differences, fields, keys, policySchema, type Policy } from '../domain/policy'
import type { User } from '../domain/security'
import { api, sendJson } from '../lib/api'
import { card, primary, secondary, inputClass } from './contabilidad/AccountingControls'

type State = {
  revision: number
  policy: Policy
  recipes: { id: number; name: string }[]
}
const entities = {
  products: 'Productos',
  materials: 'Materias primas',
  clients: 'Clientes',
}
const display = (value: unknown) =>
  value === null ? 'Sin umbral' : typeof value === 'boolean' ? (value ? 'Sí' : 'No') : String(value)
export default function Variables({ user }: { user: User }) {
  const [state, setState] = useState<State>()
  const [draft, setDraft] = useState<Policy>(defaults)
  const [action, setAction] = useState<'edit' | 'import' | 'reset'>('edit')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(true)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const request = new AbortController()
    setError('')
    api<State>('/api/policy', {signal:request.signal})
      .then((s) => {
        if (request.signal.aborted) return
        if (!policySchema.safeParse(s.policy).success || !Array.isArray(s.recipes)) throw new Error('Configuración incompleta.')
        setState(s)
        setDraft(s.policy)
      })
      .catch((e) => { if (!request.signal.aborted) setError(e.message) })
    return () => request.abort()
  }, [attempt])
  if (!state) return error
    ? <p role="alert">{error} <button className={secondary} onClick={()=>retry(v=>v+1)}>Reintentar</button></p>
    : <p role="status">Cargando variables…</p>
  const changes = differences(state.policy, draft)
  const validation = policySchema.safeParse(draft)
  const editable = action === 'edit' && user.hasPermission('VAR_EDITAR')
  function preview(policy: Policy, mode: typeof action) {
    setAction(mode)
    setDraft(policy)
    setError('')
  }
  async function apply() {
    const sensitive = changes.filter((c) => c.critical)
    if (
      sensitive.length &&
      !confirm(
        'Aplicar a nuevas operaciones\n' +
          sensitive
            .map(
              (c) =>
                descriptions[c.key as keyof typeof descriptions][2] +
                ' ' +
                display(c.before) +
                ' → ' +
                display(c.after),
            )
            .join('\n'),
      )
    )
      return
    setBusy(true)
    try {
      const result = await sendJson<Pick<State, 'revision' | 'policy'>>(
        '/api/policy',
        { revision: state!.revision, policy: draft, confirmed: true, action },
        'PUT',
      )
      setState({ ...state!, ...result })
      preview(result.policy, 'edit')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-black">Variables internas</h1>
      <div className="flex flex-wrap gap-3 items-center">
        <label>
          <input type="checkbox" checked={show} onChange={() => setShow(!show)} /> Mostrar descripciones
        </label>
        {user.hasPermission('VAR_EXPORTAR') && (
          <a className={secondary} href="/api/policy/export" download="variables.json">
            Exportar JSON
          </a>
        )}
        {user.hasPermission('VAR_IMPORTAR') && (
          <label className={secondary}>
            Importar JSON
            <input
              type="file"
              className="sr-only"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  preview(policySchema.parse(JSON.parse(await file.text())), 'import')
                } catch {
                  preview(state.policy, 'edit')
                  setError('Archivo inválido. Revisá versión, claves y valores.')
                }
              }}
            />
          </label>
        )}
        {user.hasPermission('VAR_RESTAURAR') && (
          <button className={secondary} onClick={() => preview(defaults, 'reset')}>
            Restaurar valores iniciales
          </button>
        )}
      </div>
      <fieldset disabled={!editable || busy} className="grid gap-4 lg:grid-cols-2">
        {Array.from(new Set(keys.map((key) => descriptions[key][0]))).map((group) => (
          <section key={group} className={card}>
            <h2 className="font-bold mb-3">{group} · Global</h2>
            {keys
              .filter((k) => descriptions[k][0] === group)
              .map((key) => (
                <div key={key} className="border-t border-slate-100 py-2">
                  <label className="text-sm flex justify-between items-center gap-2 font-semibold">
                    {descriptions[key][1]}
                    {typeof draft[key] === 'boolean' ? (
                      <input
                        type="checkbox"
                        checked={Boolean(draft[key])}
                        onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })}
                      />
                    ) : (
                      <input
                        className={inputClass + ' max-w-28'}
                        type="number"
                        min={key === 'limit' ? 1 : 0}
                        step={key === 'limit' ? 1 : 'any'}
                        max={key === 'limit' || key === 'deviation' ? undefined : 100}
                        value={String(draft[key] ?? '')}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            [key]: e.target.value === '' ? null : e.target.valueAsNumber,
                          })
                        }
                      />
                    )}
                  </label>
                  {show && (
                    <p className="text-xs text-slate-600 mt-1">
                      {descriptions[key][2]} Inicial · {display(defaults[key])}{' '}
                      {typeof defaults[key] !== 'boolean' &&
                        (key === 'limit'
                          ? ' · Entero positivo'
                          : key === 'deviation'
                            ? ' · Desde 0 %'
                            : ' · 0 a 100 %')}
                    </p>
                  )}
                </div>
              ))}
          </section>
        ))}
        <section className={card}>
          <label className="block font-semibold">
            Motivos de merma sugeridos
            <textarea
              className={inputClass}
              rows={3}
              value={draft.reasons.join('\n')}
              onChange={(event) =>
                setDraft({ ...draft, reasons: event.target.value ? event.target.value.split('\n') : [] })
              }
            />
          </label>
          <p className="text-sm mb-3">
            Uno por línea, hasta 80 caracteres por motivo. El operador puede escribir otro.
          </p>
          <h2 className="font-bold">Merma por receta</h2>
          <p className="text-sm">
            Global · {display(draft.waste)} {draft.waste !== null && '%'}
          </p>
          <div className="max-h-64 overflow-auto">
            {state.recipes.map(({ id, name }) => (
              <label className="flex gap-2 items-center py-2 text-sm" key={id}>
                <span className="flex-1">
                  {name}{' '}
                  <small className="block">
                    {draft.recipes[id] === undefined ? 'Heredado' : 'Específico'} ·{' '}
                    {display(draft.recipes[id] ?? draft.waste)}
                  </small>
                </span>
                <input
                  className={inputClass + ' max-w-20'}
                  placeholder="Global"
                  type="number"
                  value={draft.recipes[id] ?? ''}
                  min="0"
                  max="100"
                  onChange={(e) => {
                    const recipes = { ...draft.recipes }
                    if (e.target.value === '') delete recipes[id]
                    else recipes[id] = e.target.valueAsNumber
                    setDraft({ ...draft, recipes })
                  }}
                />
                <button
                  className={secondary}
                  onClick={() => {
                    const recipes = { ...draft.recipes }
                    delete recipes[id]
                    setDraft({ ...draft, recipes })
                  }}
                >
                  Heredar
                </button>
              </label>
            ))}
          </div>
        </section>
        <section className={card}>
          <h2 className="font-bold">Columnas de búsqueda</h2>
          {(Object.keys(entities) as (keyof typeof entities)[]).map((k) => (
            <div className="mt-3 text-sm" key={k}>
              <strong>{entities[k]}</strong>
              <div className="flex gap-3 flex-wrap">
                {(k === 'clients' ? (['name', 'code', 'email', 'phone', 'document'] as const) : defaults[k]).map(
                  (field) => (
                    <label key={field}>
                      <input
                        type="checkbox"
                        checked={draft[k].some((f) => f === field)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            [k]: e.target.checked ? [...draft[k], field] : draft[k].filter((f) => f !== field),
                          })
                        }
                      />{' '}
                      {fields[field]}
                    </label>
                  ),
                )}
              </div>
            </div>
          ))}
        </section>
      </fieldset>
      <div className={card + ' sticky bottom-0 shadow-sm'} aria-live="polite">
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        {!validation.success && <p>Revisá rangos, columnas y límites de descuento en orden ascendente.</p>}
        <div className="max-h-36 overflow-auto">
          {changes.map((c) => (
            <p className="text-sm" key={c.key}>
              {descriptions[c.key as keyof typeof descriptions]?.[1] ?? c.key} · {display(c.before)} →{' '}
              {display(c.after)} {c.critical && ' · Crítico'}
            </p>
          ))}
        </div>
        {changes.length > 0 || action !== 'edit' ? (
          <div className="mt-2 flex gap-2">
            <button className={primary} disabled={busy || !validation.success || !changes.length} onClick={apply}>
              Aplicar {changes.length} cambios
            </button>
            <button className={secondary} disabled={busy} onClick={() => preview(state.policy, 'edit')}>
              Descartar
            </button>
          </div>
        ) : (
          <span>Configuración vigente · revisión {state.revision}</span>
        )}
      </div>
    </div>
  )
}
