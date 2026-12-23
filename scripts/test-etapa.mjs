import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'

// Sem número, roda todas as etapas.
const etapa = process.argv[2]
const pasta = etapa ? `tests/etapa${etapa}` : 'tests'
if ((etapa && !/^\d+$/.test(etapa)) || !existsSync(pasta)) {
  console.error('Uso: npm run test:etapa -- <número de uma etapa existente>')
  process.exit(1)
}
const arquivos = readdirSync(pasta, { recursive: true }).map(String)
const rodar = (...args) => spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 1
let falhou = 0
if (arquivos.some(a => a.endsWith('.test.ts'))) falhou |= rodar('node_modules/vitest/vitest.mjs', 'run', pasta + '/')
if (arquivos.some(a => a.endsWith('.spec.ts'))) falhou |= rodar('node_modules/@playwright/test/cli.js', 'test', pasta + '/', '--reporter=line')
process.exit(falhou ? 1 : 0)
