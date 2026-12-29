import { expect, test } from 'vitest'
import type { Despesa, Pessoa } from '../../src/dados.ts'
import { montarRelatorio } from '../../src/relatorio.ts'

const pessoa = (id: string, familiaId: string, extra: Partial<Pessoa> = {}): Pessoa => ({
  id, authId: null, nome: id, familiaId, pagante: true, participaDasProprias: false, isentoAluguel: false, admin: false, ...extra,
})
const despesa = (id: string, pagoPorId: string, valorCentavos: number, data: string, extra: Partial<Despesa> = {}): Despesa => ({
  id, autorId: pagoPorId, pagoPorId, valorCentavos, data, descricao: id, categoria: 'alimentacao', itens: null,
  tipoDocumento: 'sem_comprovante', anexoPath: null, situacao: 'aprovada', motivoRecusa: null, decididaEm: null,
  criadaEm: `${data}T10:00:00Z`, atualizadaEm: '', ...extra,
})

const r = montarRelatorio({
  familias: [{ id: 'F', nome: 'F' }, { id: 'G', nome: 'G' }],
  pessoas: [pessoa('ana', 'F'), pessoa('bia', 'F'), pessoa('eva', 'G', { isentoAluguel: true }), pessoa('gil', 'G', { pagante: false })],
  aluguelTotalCentavos: 1000,
  despesas: [
    despesa('feira', 'eva', 700, '2026-12-28'),
    despesa('mercado', 'ana', 300, '2026-12-24', { tipoDocumento: 'nota', anexoPath: 'x' }),
    despesa('gelo', 'ana', 50, '2026-12-25', { situacao: 'pendente' }),
    despesa('erro', 'ana', 90, '2026-12-01', { situacao: 'recusada' }),
    despesa('parcela', 'ana', 600, '2026-11-10', { categoria: 'aluguel' }),
    despesa('parcela2', 'bia', 40, '2026-11-10', { categoria: 'aluguel', situacao: 'pendente' }),
  ],
})

test('separa pagantes do aluguel e das despesas e conta todos da casa', () => {
  expect(r).toMatchObject({ pessoas: 4, pagantesAluguel: 2, pagantesDespesas: 3, soDespesas: ['eva'] })
  expect(r.aluguel).toMatchObject({ totalCentavos: 1000, pagoCentavos: 600, pendenteCentavos: 40 })
})

test('só aprovadas entram no período, nos dias e nos totais', () => {
  expect(r.periodo).toEqual({ inicio: '2026-12-24', fim: '2026-12-28' })
  expect(r).toMatchObject({
    totalCentavos: 1000, naCasaCentavos: 300, comprasPendentes: { qtd: 1, centavos: 50 },
    comComprovante: { qtd: 1, centavos: 300 }, semComprovante: { qtd: 1, centavos: 700 },
  })
  expect(r.dias.map(d => [d.data, d.compras.map(c => c.id)])).toEqual([['2026-12-24', ['mercado']], ['2026-12-28', ['feira']]])
})

test('custo menos pago fecha em zero no individual e por família', () => {
  expect(r.cota).toEqual({ menor: 333, maior: 334 })
  expect(r.individual.map(l => [l.pessoa.id, l.cotaCentavos, l.rateavelPagoCentavos, l.parcialCentavos]))
    .toEqual([['ana', 334, 300, -34], ['bia', 333, 0, -333], ['eva', 333, 700, 367]])
  expect(r.individual.reduce((s, l) => s + l.parcialCentavos, 0)).toBe(0)
  expect(r.rateio!.familias.map(f => f.saldoCentavos)).toEqual([-367, 367])
})
