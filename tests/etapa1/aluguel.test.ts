import { expect, test } from 'vitest'
import { calcularAluguel, ratearDespesas } from '../../src/aluguel'

const familias = ['B', 'A', 'C', 'D'].map(id => ({ id, nome: id }))
const pessoa = (id: string, familiaId: string, pagante = true) =>
  ({ id, familiaId, pagante, participaDasProprias: false })
const pessoas = [pessoa('c', 'B'), pessoa('a', 'A'), pessoa('b', 'A'), pessoa('x', 'C', false)]
const aluguel = { autorId: 'a', pagoPorId: 'c', categoria: 'aluguel', situacao: 'aprovada', valorCentavos: 100 } as const

test('divide 320.000 centavos entre 16 pagantes e soma as cotas por família', () => {
  const grupo = Array.from({ length: 16 }, (_, i) => pessoa(String(i), i < 2 ? 'B' : 'A'))
  const r = calcularAluguel(320_000, familias, grupo, [])!
  expect(r.cotaCentavos).toBe(20_000)
  expect(r.familias[0]).toMatchObject({ familiaId: 'B', pagantes: 2, devidoCentavos: 40_000 })
})

test('distribui a sobra por id e mantém a ordem das famílias', () => {
  const r = calcularAluguel(302, familias, pessoas, [])!
  expect(r.cotaCentavos).toBe(100)
  expect(r.cotas).toEqual(new Map([['a', 101], ['b', 101], ['c', 100]]))
  expect(r.familias.map(f => [f.familiaId, f.devidoCentavos])).toEqual([['B', 100], ['A', 202]])
  expect(r.familias.reduce((s, f) => s + f.devidoCentavos, 0)).toBe(302)
})

test('credita a família de quem pagou, separa pendências e ignora recusas e outras categorias', () => {
  const r = calcularAluguel(300, familias, pessoas, [
    aluguel, { ...aluguel, pagoPorId: 'a' }, { ...aluguel, pagoPorId: 'b', situacao: 'pendente' },
    { ...aluguel, pagoPorId: 'x' }, { ...aluguel, situacao: 'recusada' }, { ...aluguel, categoria: 'lazer' },
  ])!
  expect(r.familias).toMatchObject([
    { familiaId: 'B', pagoCentavos: 100, faltaCentavos: 0, excedenteCentavos: 0, quitou: true },
    { familiaId: 'A', pagoCentavos: 100, pendenteCentavos: 100, faltaCentavos: 100, excedenteCentavos: 0, quitou: false },
    { familiaId: 'C', pagantes: 0, devidoCentavos: 0, pagoCentavos: 100, excedenteCentavos: 100, faltaCentavos: 0, quitou: true },
  ])
  expect(calcularAluguel(300, familias, pessoas, [
    { ...aluguel, pagoPorId: 'x', situacao: 'pendente' },
  ])!.familias[2]).toMatchObject({ familiaId: 'C', pendenteCentavos: 100, pagoCentavos: 0 })
})

test('sem total ou sem pagantes devolve null', () => {
  expect(calcularAluguel(null, familias, pessoas, [])).toBeNull()
  expect(calcularAluguel(0, familias, pessoas, [])).toBeNull()
  expect(calcularAluguel(300, familias, [pessoa('x', 'C', false)], [])).toBeNull()
})

test('rateia somente despesas aprovadas fora do aluguel', () => {
  const compra = { ...aluguel, categoria: 'alimentacao' } as const
  const r = ratearDespesas(familias, pessoas, [
    aluguel, compra, { ...compra, situacao: 'pendente' }, { ...compra, situacao: 'recusada' },
  ])!
  expect(r.totalCentavos).toBe(100)
  expect(r.familias.find(f => f.familiaId === 'B')?.pagoCentavos).toBe(100)
})

test('quem é isento do aluguel fica fora dele, mas divide todas as despesas', () => {
  const grupo = pessoas.map(p => (p.id === 'a' ? { ...p, isentoAluguel: true } : p))
  const r = calcularAluguel(300, familias, grupo, [])!
  expect(r.cotas).toEqual(new Map([['b', 150], ['c', 150]]))
  const compra = { ...aluguel, categoria: 'alimentacao', valorCentavos: 300 } as const
  expect(ratearDespesas(familias, grupo, [compra])!.cotas).toHaveLength(3)
})
