import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
import { parseEnv } from 'node:util'

function startPodmanContainer(name, args, env = process.env) {
  const exists = spawnSync('podman', ['container', 'exists', name], { stdio: 'inherit' })
  if (exists.error?.code === 'ENOENT') {
    throw new Error('Instalá Podman o Docker con Compose para iniciar los servicios locales.')
  }
  if (exists.status !== 0 && exists.status !== 1) {
    throw new Error(`No se pudo consultar el contenedor ${name} en Podman.`)
  }

  const command = exists.status === 0 ? ['start', name] : ['run', '-d', '--name', name, ...args]
  if (spawnSync('podman', command, { stdio: 'inherit', env }).status !== 0) {
    throw new Error(`No se pudo iniciar ${name} con Podman.`)
  }
}

async function startPodmanServices() {
  const defaults = parseEnv(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'))
  const database = new URL(defaults.DATABASE_URL)
  const smtp = new URL(defaults.SMTP_URL)
  const postgres = 'sig-churrinhos-postgres'
  const user = decodeURIComponent(database.username)
  const name = decodeURIComponent(database.pathname.slice(1))

  startPodmanContainer(postgres, [
    '--env', 'POSTGRES_USER', '--env', 'POSTGRES_PASSWORD', '--env', 'POSTGRES_DB',
    '--publish', `127.0.0.1:${database.port}:5432`,
    '--volume', 'sig-churrinhos-data:/var/lib/postgresql/data',
    'docker.io/library/postgres:17-alpine',
  ], { ...process.env, POSTGRES_USER: user, POSTGRES_PASSWORD: decodeURIComponent(database.password), POSTGRES_DB: name })
  startPodmanContainer('sig-churrinhos-mailpit', [
    '--publish', `127.0.0.1:${smtp.port}:1025`,
    '--publish', '127.0.0.1:58025:8025',
    'docker.io/axllent/mailpit:v1.27',
  ])

  console.log('Esperando a PostgreSQL…')
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const ready = spawnSync('podman', [
      'exec', postgres, 'pg_isready', '-q', '-h', '127.0.0.1', '-U', user, '-d', name,
    ], { stdio: 'ignore', timeout: 5_000 })
    if (ready.status === 0) {
      console.log('PostgreSQL acepta conexiones.')
      return
    }
    await setTimeout(1000)
  }
  throw new Error(`PostgreSQL no respondió. Consultá podman logs ${postgres}.`)
}

if (spawnSync('docker', ['compose', 'version'], { stdio: 'ignore' }).status === 0) {
  const compose = spawnSync('docker', ['compose', 'up', '-d', '--wait', '--wait-timeout', '60'], { stdio: 'inherit' })
  process.exitCode = compose.status ?? 1
} else {
  try {
    await startPodmanServices()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
