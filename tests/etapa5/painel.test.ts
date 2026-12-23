import { expect, test } from 'vitest'
import { preverTotal, resumirGastos, resumirPessoa } from '../../src/painel'
import { calcularRateio } from '../../src/rateio'

const d = (valorCentavos: number, data: string, extra: object = {}) => ({
  autorId: 'a', pagoPorId: 'a', valorCentavos, data, categoria: 'alimentacao' as const, situacao: 'aprovada' as const, ...extra,
})

test('resume situações, categorias e dias; recusadas não são gasto e aluguel fica fora dos dias', () => {
  const r = resumirGastos([
    d(1000, '2026-12-24'), d(500, '2026-12-24', { situacao: 'pendente' }), d(9000, '2026-12-25', { situacao: 'recusada' }),
    d(1200, '2026-12-22', { categoria: 'lazer' }), d(100_000, '2026-12-05', { categoria: 'aluguel' }),
  ])
  expect(r.situacoes).toEqual({
    aprovada: { qtd: 3, centavos: 102_200 }, pendente: { qtd: 1, centavos: 500 }, recusada: { qtd: 1, centavos: 9000 },
  })
  expect(r.gastoCentavos).toBe(102_700)
  expect(r.categorias).toEqual([['aluguel', 100_000], ['alimentacao', 1500], ['lazer', 1200]])
  expect(r.dias).toEqual([['2026-12-22', 1200], ['2026-12-24', 1500]])
  expect(r.maiorDia).toBe('2026-12-24')
  expect(resumirGastos([]).maiorDia).toBeNull()
  expect(resumirGastos([d(5, '2026-12-25'), d(5, '2026-12-24')]).maiorDia).toBe('2026-12-24')
})

const gastos = [
  d(100_000, '2026-11-10', { categoria: 'aluguel' }), d(10_000, '2026-12-20'),
  d(20_000, '2026-12-24'), d(40_000, '2026-12-25', { situacao: 'pendente' }), d(99_999, '2026-12-25', { situacao: 'recusada' }),
]
test.each([
  // antes da viagem não há ritmo diário: só o que já se conhece
  ['2026-12-23', { diasContados: 0, diasRestantes: 4, mediaDiaCentavos: null, totalCentavos: 470_000 }],
  // 60.000 em dois dias = 30.000 por dia, por mais dois dias
  ['2026-12-25', { diasContados: 2, diasRestantes: 2, mediaDiaCentavos: 30_000, totalCentavos: 530_000 }],
  ['2026-12-27', { diasContados: 4, diasRestantes: 0, mediaDiaCentavos: 15_000, totalCentavos: 470_000 }],
  ['2027-01-05', { diasContados: 4, diasRestantes: 0, mediaDiaCentavos: 15_000, totalCentavos: 470_000 }],
])('previsão em %s', (hoje, esperado) => {
  expect(preverTotal(gastos, 400_000, hoje)).toEqual({ aluguelCentavos: 400_000, outrosCentavos: 70_000, ...esperado })
})

test('previsão usa o aluguel lançado quando não há total ou quando já passou dele', () => {
  expect(preverTotal(gastos, null, '2026-12-23').aluguelCentavos).toBe(100_000)
  expect(preverTotal(gastos, 90_000, '2026-12-23').aluguelCentavos).toBe(100_000)
})

test('parcial de cada pessoa: soma zero na casa e igual ao saldo de cada família', () => {
  const familias = [{ id: 'F', nome: 'F' }, { id: 'G', nome: 'G' }]
  const p = (id: string, familiaId: string, pagante: boolean, participaDasProprias = false) => ({ id, familiaId, pagante, participaDasProprias })
  const pessoas = [p('a', 'F', true), p('b', 'F', false), p('c', 'G', true), p('e', 'G', false, true)]
  const despesas = [
    d(1001, '2026-12-24'), d(700, '2026-12-24', { autorId: 'e', pagoPorId: 'b' }),
    d(300, '2026-12-25', { autorId: 'a', pagoPorId: 'c', situacao: 'pendente' }), d(80, '2026-12-25', { situacao: 'recusada' }),
  ]
  const rateio = calcularRateio(familias, pessoas, despesas.filter(x => x.situacao === 'aprovada')
    .map(x => ({ autorId: x.autorId, pessoaId: x.pagoPorId, valorCentavos: x.valorCentavos })))!
  const r = new Map(pessoas.map(x => [x.id, resumirPessoa(x.id, despesas, rateio)]))
  expect(r.get('a')).toMatchObject({ lancadas: 2, lancadoCentavos: 1301, pagoCentavos: 1001, participa: true })
  expect(r.get('b')).toMatchObject({ lancadas: 0, pagoCentavos: 700, cotaCentavos: 0, parcialCentavos: 700, participa: false })
  expect(r.get('c')).toMatchObject({ pagoCentavos: 0, aguardandoCentavos: 300 })
  expect([...r.values()].reduce((s, x) => s + x.parcialCentavos, 0)).toBe(0)
  for (const f of rateio.familias) {
    expect(pessoas.filter(x => x.familiaId === f.familiaId).reduce((s, x) => s + r.get(x.id)!.parcialCentavos, 0)).toBe(f.saldoCentavos)
  }
})
