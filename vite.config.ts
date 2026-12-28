import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { api } from './server/app.ts'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export default defineConfig(({ mode }) => ({
  base: './',
  build: { rollupOptions: { output: { manualChunks: { charts: ['recharts'], validation: ['zod'] } } } },
  plugins: [
    react(),
    {
      name: 'minary',
      configureServer(dev) {
        dev.middlewares.use(api(loadEnv(mode, process.cwd(), ['RIOT_', 'FIREBASE_'])))
      },
      generateBundle(_, bundle) {
        const publicFiles = [
          './rift.png',
          './logo.svg',
          './manifest.webmanifest',
          './apple-touch-icon.png',
          './app-192.png',
          './app-512.png',
          './app-maskable.png',
        ]
        const files = [
          './',
          './index.html',
          ...publicFiles,
          ...Object.keys(bundle)
            .filter((f) => f.startsWith('assets/') && !f.includes('/ocr-'))
            .map((f) => './' + f),
        ]
        const code = readFileSync('server/sw.js', 'utf8')
        const hash = createHash('sha256').update(code + JSON.stringify(files))
        for (const file of publicFiles) hash.update(readFileSync('public/' + file))
        const version = hash.digest('hex').slice(0, 12)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: 'const FILES=' + JSON.stringify(files) + ', VERSION="' + version + '";\n' + code,
        })
      },
    },
  ],
}))
