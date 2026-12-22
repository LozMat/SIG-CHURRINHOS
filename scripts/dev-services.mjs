import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { database, ports, managed, report } from './dev-config.mjs'

function run(command, args, env = process.env, quiet = false) {
  return spawnSync(command, args, { stdio: quiet ? 'pipe' : 'inherit', env, encoding: 'utf8' })
}
function podman(service, mappings, args, env) {
  const name = 'sig-churrinhos-' + service
  const exists = run('podman', ['container', 'exists', name], process.env, true)
  if (exists.status === 0) {
    const expected = mappings.every(([host, container]) => {
      const result = run(
        'podman',
        ['inspect', '--format', '{{json .HostConfig.PortBindings}}', name],
        process.env,
        true,
      )
      const bindings = JSON.parse(result.stdout)[container + '/tcp']
      return bindings?.length === 1 && bindings[0].HostIp === '127.0.0.1' && Number(bindings[0].HostPort) === host
    })
    if (!expected)
      throw new Error(
        'Los puertos de ' +
          name +
          ' difieren de la configuración. Revisá podman port ' +
          name +
          ' y .env. No se reemplazó el contenedor.',
      )
    const current = run('podman', ['inspect', '--format', '{{.State.Running}}', name], process.env, true)
    if (current.stdout.trim() === 'true') return
    if (run('podman', ['start', name]).status === 0) return
  } else if (exists.status === 1) {
    const publish = mappings.flatMap(([host, container]) => ['-p', '127.0.0.1:' + host + ':' + container])
    if (run('podman', ['run', '-d', '--name', name, ...publish, ...args], env).status === 0) return
  }
  throw new Error('No se pudo iniciar ' + name + '. Revisá Podman y los puertos configurados.')
}

// Actualiza también un contenedor Podman creado antes de la corrección.
function configureAdminerTransport() {
  const name = 'sig-churrinhos-adminer'
  let changed = false
  for (const [file, target] of [
    ['respuesta.php', '/usr/local/etc/php/sig-adminer-respuesta.php'],
    ['transporte.ini', '/usr/local/etc/php/conf.d/zz-sig-transporte.ini'],
  ]) {
    const source = fileURLToPath(new URL('../infra/adminer/' + file, import.meta.url))
    const hash = createHash('sha256').update(readFileSync(source)).digest('hex')
    const existing = run('podman', ['exec', name, 'sha256sum', target], process.env, true)
    if (existing.status === 0 && existing.stdout.split(/\s/)[0] === hash) continue
    if (run('podman', ['cp', source, name + ':' + target]).status !== 0)
      throw new Error('No se pudo configurar el transporte de Adminer.')
    changed = true
  }
  if (changed && run('podman', ['restart', name]).status !== 0)
    throw new Error('No se pudo reiniciar Adminer con la configuración del túnel.')
}

export async function startServices() {
  if (!managed) return
  if (new Set(Object.values(ports)).size !== Object.keys(ports).length)
    throw new Error('Hay puertos de desarrollo repetidos. Revisá .env.')
  const env = {
    ...process.env,
    POSTGRES_USER: decodeURIComponent(database.username),
    POSTGRES_PASSWORD: decodeURIComponent(database.password),
    POSTGRES_DB: decodeURIComponent(database.pathname.slice(1)),
    SIG_DB_PORT: String(ports.postgres),
    SIG_SMTP_PORT: String(ports.smtp),
  }
  if (run('docker', ['compose', 'version'], env, true).status === 0) {
    if (run('docker', ['compose', 'up', '-d', '--wait', '--wait-timeout', '60'], env).status !== 0)
      throw new Error('Docker Compose no pudo iniciar los servicios.')
  } else {
    podman(
      'postgres',
      [[ports.postgres, 5432]],
      [
        '--env',
        'POSTGRES_USER',
        '--env',
        'POSTGRES_PASSWORD',
        '--env',
        'POSTGRES_DB',
        '--volume',
        'sig-churrinhos-data:/var/lib/postgresql/data',
        'docker.io/library/postgres:17-alpine',
      ],
      env,
    )
    podman(
      'mailpit',
      [
        [ports.smtp, 1025],
        [ports.mailpit, 8025],
      ],
      ['docker.io/axllent/mailpit:v1.27'],
    )
    // Pasta traduce esta dirección interna al loopback del host sin publicar PostgreSQL en la LAN.
    podman(
      'adminer',
      [[ports.adminer, 8080]],
      [
        '--network=pasta:--map-host-loopback,10.0.2.2',
        '--env',
        'ADMINER_DEFAULT_SERVER=10.0.2.2:' + ports.postgres,
        'docker.io/library/adminer:5-standalone',
      ],
    )
    configureAdminerTransport()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await startServices()
    if (!(await report(false, managed ? 30000 : 0)) && managed)
      throw new Error('Revisá contenedores, puertos y credenciales en .env.')
  } catch (error) {
    console.error(error.message)
    await report(false)
    process.exitCode = 1
  }
}
