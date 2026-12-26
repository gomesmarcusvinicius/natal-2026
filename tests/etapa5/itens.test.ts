import { expect, test } from 'vitest'
import type { Despesa, ItemDespesa } from '../../src/dados.ts'
import {
  abrirGasto, agruparItens, erroTipoGasto, fecharGasto, gastoIntocado, gastoVazio, lerQuantidade,
  novoItem, primeiroErroItens, rotuloCategorias, totalDoItem, type ItemForm,
} from '../../src/itens.ts'
import { resumirGastos } from '../../src/painel.ts'

const item = (extra: Partial<ItemDespesa> = {}): ItemDespesa => ({
  nome: 'Leite 1 L', quantidade: 2, unidade: 'un', unitarioCentavos: 500, totalCentavos: 1000,
  categoria: 'alimentacao', ...extra,
})
const despesa = (itens: ItemDespesa[] | null, extra: Partial<Despesa> = {}): Despesa => ({
  id: crypto.randomUUID(), autorId: 'a', pagoPorId: 'a',
  valorCentavos: itens?.reduce((s, i) => s + i.totalCentavos, 0) ?? 700,
  data: '2026-12-24', descricao: 'Mercado', categoria: 'alimentacao', itens,
  tipoDocumento: 'nota', anexoPath: 'x', situacao: 'aprovada', motivoRecusa: null, decididaEm: null,
  criadaEm: '2026-12-24T10:00:00Z', atualizadaEm: '2026-12-24T10:00:00Z', ...extra,
})
const digitado = (extra: Partial<ItemForm>): ItemForm => ({
  ...novoItem(), nome: 'Gelo', valor: '5,00', categoria: 'utilidades', ...extra,
})

test('quantidade aceita vírgula ou ponto, até 3 casas, e recusa zero e texto', () => {
  expect(['3', '3,28', '0.5', '1,234'].map(lerQuantidade)).toEqual([3, 3.28, 0.5, 1.234])
  expect(['', '0', '0,000', '-1', 'a', '1,2345', '1.234,5'].map(lerQuantidade)).toEqual(Array(7).fill(null))
})

test('total do item arredonda no centavo, sem erro de vírgula', () => {
  expect(totalDoItem(digitado({ quantidade: '3,28', valor: '9,98' }))).toBe(3273)
  expect(totalDoItem(digitado({ quantidade: '1,005', valor: '1,00' }))).toBe(101)
  expect(totalDoItem(digitado({ quantidade: '0,001', valor: '0,01' }))).toBeNull()
})

test('abrir e fechar uma despesa não muda nada, nem o desconto', () => {
  const itens = [item({ totalCentavos: 850, impresso: 'LEITE INT' }), item({ nome: 'Sabão', categoria: 'limpeza', quantidade: 1.234, unidade: 'kg', totalCentavos: 617 })]
  expect(fecharGasto(abrirGasto('Mercado', 1467, 'alimentacao', itens)))
    .toEqual({ valorCentavos: 1467, categoria: 'alimentacao', itens })
  expect(fecharGasto(abrirGasto('Parcela', 90000, 'aluguel', null)))
    .toEqual({ valorCentavos: 90000, categoria: 'aluguel', itens: null })
  expect(fecharGasto(abrirGasto('Faxina', 5000, 'casa_limpeza', null)).itens)
    .toMatchObject([{ nome: 'Faxina', totalCentavos: 5000, categoria: 'limpeza' }])
})

test('categoria da despesa é a de maior valor, com a contagem das outras', () => {
  const itens = [item(), item({ categoria: 'higiene', totalCentavos: 1500 }), item({ totalCentavos: 700 })]
  expect(fecharGasto(abrirGasto('x', 3200, null, itens)).categoria).toBe('alimentacao')
  expect(rotuloCategorias(despesa(itens))).toBe('Alimentação e mais 1')
  expect(rotuloCategorias(despesa([item()]))).toBe('Alimentação')
  expect(rotuloCategorias(despesa(null, { categoria: 'aluguel' }))).toBe('Aluguel')
})

test('formulário novo exige produto, valor e categoria', () => {
  const g = gastoVazio()
  expect(gastoIntocado(g)).toBe(true)
  expect(erroTipoGasto(g)).toBeNull()
  expect(primeiroErroItens(g.itens)?.mensagem).toMatch(/produto/)
  expect(primeiroErroItens([digitado({ categoria: '' })])?.mensagem).toMatch(/categoria/)
  expect(primeiroErroItens([digitado({ quantidade: '0' })])?.mensagem).toMatch(/quantidade/)
  expect(primeiroErroItens([digitado({})])).toBeNull()
})

test('lista junta o mesmo item de notas diferentes e deixa de fora aluguel e recusadas', () => {
  const grupos = agruparItens([
    despesa([item({ quantidade: 1, unitarioCentavos: 700, totalCentavos: 600 })], { data: '2026-12-25' }),
    despesa([item({ nome: 'LEITE 1L' }), item({ nome: 'Leite 1 L', unidade: 'cx' })]),
    despesa(null, { descricao: 'Mates' }),
    despesa([item()], { situacao: 'recusada' }),
    despesa(null, { categoria: 'aluguel' }),
  ])
  expect(grupos.map(g => [g.nome, g.unidade, g.quantidade, g.totalCentavos, g.medioCentavos, g.menorCentavos, g.maiorCentavos, g.compras.length])).toEqual([
    ['LEITE 1L', 'un', 3, 1600, 533, 500, 700, 2],
    ['Leite 1 L', 'cx', 2, 1000, 500, 500, 500, 1],
    ['Mates', 'un', 1, 700, 700, 700, 700, 1],
  ])
})

test('Painel soma as categorias por item, sem mudar o total', () => {
  const r = resumirGastos([
    despesa([item(), item({ categoria: 'higiene', totalCentavos: 1500 })]),
    despesa(null, { categoria: 'aluguel', valorCentavos: 9000 }),
  ])
  expect(r.categorias).toEqual([['aluguel', 9000], ['higiene', 1500], ['alimentacao', 1000]])
})
