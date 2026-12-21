import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const port = Number(env.PORT ?? 8443)
  const host = env.API_HOST && !['0.0.0.0', '::'].includes(env.API_HOST) ? env.API_HOST : '127.0.0.1'
  const proxy = { '/api': { target: `http://${host.includes(':') ? '[' + host + ']' : host}:${env.API_PORT ?? 3001}`, changeOrigin: false } }
  return {
    plugins: [react(), tailwindcss()],
    // Las integraciones modifican usuarios demo y políticas compartidas en la misma base.
    test: { fileParallelism: !env.SIG_TEST_DATABASE_URL },
    resolve: {
      alias: { '@': path.resolve(__dirname, './src') },
    },
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      allowedHosts: env.APP_URL ? [new URL(env.APP_URL).hostname] : [],
      proxy,
    },
    preview: {
      host: '0.0.0.0',
      port,
      proxy,
    },
  }
})
