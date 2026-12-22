import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run = promisify(execFile)

// La CLI informa el estado del agente. El puerto tiene su propia dirección y autenticación.
export async function reportAdminerTunnel(port) {
  try {
    const { stdout } = await run('code', ['tunnel', 'status'], {timeout: 2500})
    const state = JSON.parse(stdout).tunnel?.tunnel
    console.log('VS Code Remote Tunnels · agente', state === 'Connected' ? 'conectado' : 'sin conexión confirmada')
  } catch {
    console.log('VS Code Remote Tunnels · estado del agente no verificable')
  }
  if (!process.env.ADMINER_TUNNEL_URL) {
    console.log('Adminer remoto · comprobación pendiente. Configurá ADMINER_TUNNEL_URL con la dirección HTTPS privada de Puertos para', port)
    return
  }
  try {
    const url = new URL(process.env.ADMINER_TUNNEL_URL)
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.devtunnels.ms') ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
        !url.hostname.split('.')[0].endsWith('-' + port)) throw new Error()
    const response = await fetch(url, {redirect:'manual', signal:AbortSignal.timeout(4500)})
    const status = response.status
    const location = response.headers.get('location')
    const target = location && new URL(location, url)
    const privateLogin = target?.origin === 'https://global.rel.tunnels.api.visualstudio.com' &&
      target.pathname.startsWith('/auth/')
    const login = status === 200 && (await response.text()).includes('auth[driver]')
    await response.body?.cancel().catch(() => {})
    console.log('Adminer remoto · HTTPS', status, login ? '· formulario accesible sin autenticar el túnel. Revisá su visibilidad.' :
      privateLogin ? '· el túnel solicita autenticación antes de contactar Adminer' :
      status === 401 || status === 403 ? '· acceso restringido' : status >= 300 && status < 400 ? '· redirección del servicio remoto' :
      '· llegada a Adminer no confirmada', '· sesión remota y SQL sin verificar')
  } catch {
    console.warn('Adminer remoto · dirección inválida o HTTPS inaccesible. Verificá la dirección privada efectiva en Puertos.')
  }
}
