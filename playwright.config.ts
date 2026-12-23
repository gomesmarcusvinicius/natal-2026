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
    // Testa o app já montado: o servidor de desenvolvimento recarrega a página quando o OneDrive toca nos arquivos.
    command: 'node node_modules/vite/bin/vite.js build --outDir node_modules/.app-teste && node node_modules/vite/bin/vite.js preview --outDir node_modules/.app-teste --port 5199 --strictPort',
    url: 'http://localhost:5199',
    env: { VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_ANON_KEY: 'chave-publica-ficticia' },
  },
})
