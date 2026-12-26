// Bundle TS imports into a self-contained ESM server module for Vercel's JS runtime.
// Third-party packages remain external and are traced by Vercel.
import { buildSync } from 'esbuild'
buildSync({
  entryPoints: ['server/app.ts'],
  outfile: 'server/vercel-app.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  legalComments: 'none',
})
