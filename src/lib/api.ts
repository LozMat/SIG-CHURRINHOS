export const invalidResponse = 'La respuesta del servidor es inválida o está incompleta.'

/** Las consultas comparten origen y sesión. Nunca se repiten escrituras automáticamente. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  const view = document.documentElement.dataset.auditView
  if (view) headers.set('X-SIG-View', view)
  if (init?.body) headers.set('Content-Type', 'application/json')
  const reading = !init?.method || init.method === 'GET'
  // React puede desmontar el efecto antes de enviar la lectura (StrictMode).
  // Cancelar en ese intervalo evita registrar accesos que nunca se usaron.
  if (reading && init?.signal) {
    await Promise.resolve()
    init.signal.throwIfAborted()
  }
  const timeout = AbortSignal.timeout(reading ? 30000 : 90000)
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  let response: Response
  let body: string
  try {
    response = await fetch(path, { ...init, headers, signal, credentials: 'same-origin' })
    body = await response.text()
  } catch (error) {
    if (init?.signal?.aborted) throw error
    const cause = timeout.aborted ? 'El servidor tardó demasiado.' : 'Se perdió la conexión con el servidor.'
    throw new Error(reading ? cause : cause + ' Verificá el resultado antes de repetir la operación.')
  }
  if (response.status === 204 && !reading) return undefined as T
  if (response.status === 401 && path !== '/api/auth/login') {
    window.dispatchEvent(new Event('sig:session-expired'))
    throw new Error('La sesión venció. Volvé a iniciar sesión.')
  }
  if (response.status >= 500) {
    const id = response.headers.get('X-Correlation-ID')
    throw new Error(`Error del servidor (HTTP ${response.status}).${id ? ' Referencia ' + id : ''}`)
  }
  let data
  try {
    data = JSON.parse(body)
  } catch {
    if (response.ok) throw new Error(invalidResponse)
  }
  if (!response.ok) {
    const fallback =
      response.status === 403 ? 'No tenés permiso para esta consulta.' : 'La operación no pudo completarse.'
    const message = data?.details?.[0]?.message ?? data?.message
    throw new Error(typeof message === 'string' ? message : fallback)
  }
  if (!data || typeof data !== 'object' || response.redirected) throw new Error(invalidResponse)
  return data as T
}

export function sendJson<T>(path: string, body: unknown, method = 'POST') {
  return api<T>(path, { method, body: JSON.stringify(body) })
}
