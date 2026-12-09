import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFile, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const adminRoot = dirname(fileURLToPath(import.meta.url))
const buildId = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`

const versionarServiceWorker = {
  name: 'studio13-admin-service-worker-version',
  apply: 'build',
  async writeBundle(outputOptions) {
    const serviceWorkerPath = resolve(adminRoot, outputOptions.dir || 'dist', 'sw.js')
    const serviceWorker = await readFile(serviceWorkerPath, 'utf8')

    if (!serviceWorker.includes('__ADMIN_BUILD_ID__')) {
      throw new Error('No se encontró el marcador de versión en dist/sw.js')
    }

    await writeFile(serviceWorkerPath, serviceWorker.replaceAll('__ADMIN_BUILD_ID__', buildId))
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionarServiceWorker],

  base: '/',

  server: {
    host: true,
    port: 3002
  }
})
