import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const port = Number(env.PORT ?? 8443)
  const proxy = { '/api': { target: `http://127.0.0.1:${env.API_PORT ?? 3001}`, changeOrigin: false } }
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(__dirname, './src') },
    },
    server: {
      host: '0.0.0.0',
      port,
      strictPort: true,
      proxy,
    },
    preview: {
      host: '0.0.0.0',
      port,
      proxy,
    },
  }
})
