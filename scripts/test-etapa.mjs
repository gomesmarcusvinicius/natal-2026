import { spawnSync } from 'node:child_process'

const etapa = process.argv[2]
if (!/^\d+$/.test(etapa ?? '')) {
  console.error('Uso: npm run test:etapa -- <número>')
  process.exit(1)
}
const { status } = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', `tests/etapa${etapa}/`], { stdio: 'inherit' })
process.exit(status ?? 1)
