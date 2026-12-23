import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  workers: 4,
  use: {
    baseURL: 'http://localhost:5199',
    channel: 'msedge',
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --port 5199 --strictPort',
    url: 'http://localhost:5199',
    env: { VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_ANON_KEY: 'chave-publica-ficticia' },
  },
})
