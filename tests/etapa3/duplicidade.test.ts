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
