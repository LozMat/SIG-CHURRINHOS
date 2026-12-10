import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const disposablePaths = [
  'dist',
  'node_modules/.vite',
  '.vite',
  '.sig-churrinhos-runtime.json',
]

for (const entry of disposablePaths) {
  const target = resolve(entry)
  if (existsSync(target)) {
    rmSync(target, { recursive: true, force: true })
    console.log(`Eliminado: ${entry}`)
  }
}

console.log('Datos por defecto listos.')
console.log('El PMV usa seed en memoria desde src/data/seed.ts.')
console.log("Para borrar permisos especiales persistidos, ejecuta en el navegador: localStorage.removeItem('sig-churrinhos-security-state-v1')")
console.log('Si el servidor dev esta abierto, reinicialo y refresca el navegador.')
