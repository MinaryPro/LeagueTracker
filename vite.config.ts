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
        const files = [
          './',
          './index.html',
          './rift.png',
          './logo.svg',
          ...Object.keys(bundle)
            .filter((f) => f.startsWith('assets/') && !f.includes('/ocr-'))
            .map((f) => './' + f),
        ]
        const code = readFileSync('server/sw.js', 'utf8')
        const version = createHash('sha256')
          .update(code + JSON.stringify(files))
          .update(readFileSync('public/rift.png'))
          .digest('hex')
          .slice(0, 12)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: 'const FILES=' + JSON.stringify(files) + ', VERSION="' + version + '";\n' + code,
        })
      },
    },
  ],
}))
