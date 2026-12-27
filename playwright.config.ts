import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const baseURL = 'http://127.0.0.1:4189'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 2,
  timeout: 45000,
  expect: { timeout: 6000 },
  use: {
    baseURL,
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm start',
    url: baseURL,
    env: {
      PORT: '4189',
      HOST: '127.0.0.1',
      RIOT_API_KEY: '',
      FIREBASE_ALLOWED_UID: '',
      FIREBASE_PROJECT_ID: '',
      FIREBASE_WEB_API_KEY: '',
    },
  },
})
