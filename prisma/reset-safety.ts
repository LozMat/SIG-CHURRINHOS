const safeDatabaseName = /^(?:sig_churrinhos|[a-z0-9][a-z0-9_-]*[_-](?:dev|test|testing|qa))$/
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])

export function resolveResetTarget(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
    throw new Error('La reinicialización requiere NODE_ENV=development o NODE_ENV=test.')
  }
  if (!env.DATABASE_URL) throw new Error('Configurá DATABASE_URL para la base que querés reinicializar.')
  let url: URL
  try {
    url = new URL(env.DATABASE_URL)
  } catch {
    throw new Error('DATABASE_URL no identifica una base PostgreSQL local válida.')
  }

  const database = url.pathname.slice(1)
  const schema = url.searchParams.getAll('schema')
  const destination = `${url.hostname}:${url.port || '5432'}/${database}`
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !localHosts.has(url.hostname) || !url.username || url.hash
      || !safeDatabaseName.test(database) || [...url.searchParams.keys()].some((key) => key !== 'schema')
      || schema.length > 1 || (schema.length === 1 && schema[0] !== 'public')) {
    throw new Error('El destino debe ser una base PostgreSQL local de desarrollo o pruebas en el esquema public.')
  }
  if (env.DB_RESET_TARGET !== destination) {
    throw new Error(`Autorizá el destino con DB_RESET_TARGET=${destination}.`)
  }
  return { url: url.toString(), database, destination }
}
