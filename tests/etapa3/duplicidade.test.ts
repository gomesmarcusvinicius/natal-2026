import { expect, test } from 'vitest'
import { saoParecidas } from '../../src/duplicidade'

test.each([
  ['2026-12-31', '2027-01-01', 100, true],
  ['2024-03-01', '2024-02-29', 100, true],
  ['2024-02-28', '2024-03-01', 100, false],
  ['2026-12-24', '2026-12-24', 101, false],
  ['2026-12-24', '2026-12-24', 100, true],
] as const)('%s e %s com %i centavos', (a, b, valorCentavos, esperado) => {
  expect(saoParecidas({ data: a, valorCentavos: 100 }, { data: b, valorCentavos })).toBe(esperado)
})

test('só distingue pagadores conhecidos e diferentes em dois aluguéis', () => {
  const aluguel = { data: '2026-12-24', valorCentavos: 100, categoria: 'aluguel' }
  const a = { ...aluguel, pagoPorId: 'sol' }
  const b = { ...aluguel, pagoPorId: 'lua' }
  expect(saoParecidas(a, b)).toBe(false)
  expect(saoParecidas(a, a)).toBe(true)
  expect(saoParecidas(a, aluguel)).toBe(true)
  expect(saoParecidas(aluguel, b)).toBe(true)
  expect(saoParecidas(a, { ...b, categoria: 'outros' })).toBe(true)
  expect(saoParecidas({ ...a, categoria: 'outros' }, b)).toBe(true)
})
