import concurrently from 'concurrently'
import { startServices } from './dev-services.mjs'
import { checkAppPorts, managed, report } from './dev-config.mjs'
try {
  if (!process.env.DATABASE_URL) throw new Error('Prepará .env según el README antes de iniciar la aplicación.')
  await checkAppPorts()
  await startServices()
  const { result } = concurrently(
    [
      { name: 'API', command: 'npm run dev:api' },
      { name: 'VITE', command: 'npm run dev:web' },
    ],
    { killOthers: ['failure', 'success'] },
  )
  const running = result.catch(() => {
    process.exitCode = 1
  })
  if (!(await report(true, managed ? 12000 : 2000)))
    console.warn('Hay servicios sin verificar. Revisá los puertos y la configuración local.')
  await running
} catch (error) {
  console.error(error.message)
  await report(true)
  process.exitCode = 1
}
