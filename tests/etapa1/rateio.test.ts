import { expect, test } from 'vitest'
import { calcularRateio } from '../../src/rateio'

const familias = ['a', 'b', 'c'].map(id => ({ id, nome: id }))
const pessoas = familias.map(({ id }) => ({ id, familiaId: id, pagante: true, participaDasProprias: false }))
const compra = { pessoaId: 'a', autorId: 'a', valorCentavos: 100 }

test('exemplo do documento', () => {
  const grupo = [...'aaaabbbccc'].map((familiaId, i) => ({ id: String(i), familiaId, pagante: true, participaDasProprias: false }))
  const resultado = calcularRateio(familias, grupo, [
    { pessoaId: '0', autorId: '0', valorCentavos: 400000 },
    { pessoaId: '4', autorId: '4', valorCentavos: 200000 },
  ])!
  expect(resultado.totalCentavos).toBe(600000)
  expect(resultado.familias).toEqual([
    { familiaId: 'a', pagantes: 4, custoCentavos: 240000, pagoCentavos: 400000, saldoCentavos: 160000 },
    { familiaId: 'b', pagantes: 3, custoCentavos: 180000, pagoCentavos: 200000, saldoCentavos: 20000 },
    { familiaId: 'c', pagantes: 3, custoCentavos: 180000, pagoCentavos: 0, saldoCentavos: -180000 },
  ])
  expect(resultado.transferencias).toEqual([
    { deFamiliaId: 'c', paraFamiliaId: 'a', valorCentavos: 160000 },
    { deFamiliaId: 'c', paraFamiliaId: 'b', valorCentavos: 20000 },
  ])
})

test('distribui os centavos restantes por identificador da pessoa', () => {
  expect(calcularRateio(familias, pessoas, [compra])!.cotas).toEqual([
    { pessoaId: 'a', valorCentavos: 34 },
    { pessoaId: 'b', valorCentavos: 33 },
    { pessoaId: 'c', valorCentavos: 33 },
  ])
})

test('família sem pagante recebe a compra inteira e só os pagantes dividem o custo', () => {
  const grupo = pessoas.map(p => ({ ...p, pagante: p.id !== 'a' }))
  const resultado = calcularRateio(familias, grupo, [compra])!
  expect(resultado.familias[0]).toEqual({
    familiaId: 'a', pagantes: 0, custoCentavos: 0, pagoCentavos: 100, saldoCentavos: 100,
  })
  expect(resultado.cotas).toEqual([
    { pessoaId: 'b', valorCentavos: 50 },
    { pessoaId: 'c', valorCentavos: 50 },
  ])
  expect(resultado.transferencias.map(t => t.deFamiliaId)).toEqual(['b', 'c'])
})

test('retorna null sem pagantes', () => {
  expect(calcularRateio(familias, [{ id: 'a', familiaId: 'a', pagante: false, participaDasProprias: false }], [compra])).toBeNull()
})

test('sem despesas não há saldo nem transferência', () => {
  const resultado = calcularRateio(familias, pessoas, [])!
  expect(resultado.totalCentavos).toBe(0)
  expect(resultado.familias.map(f => f.saldoCentavos)).toEqual([0, 0, 0])
  expect(resultado.transferencias).toEqual([])
})

test('a ordem das entradas não muda o rateio e é preservada', () => {
  const pagamentos = [compra, { pessoaId: 'b', autorId: 'b', valorCentavos: 60 }]
  const esperado = calcularRateio(familias, pessoas, pagamentos)
  expect(esperado!.familias.map(f => f.familiaId)).toEqual(['a', 'b', 'c'])
  const entradas = [[...familias].reverse(), [...pessoas].reverse(), pagamentos.reverse()] as const
  const antes = structuredClone(entradas)
  expect(calcularRateio(...entradas)).toEqual(esperado)
  expect(entradas).toEqual(antes)
})

test('em empate recebe primeiro o credor de menor identificador', () => {
  const resultado = calcularRateio(familias, pessoas, [
    { pessoaId: 'b', autorId: 'b', valorCentavos: 60 }, { pessoaId: 'a', autorId: 'a', valorCentavos: 60 },
  ])!
  expect(resultado.transferencias.map(t => t.paraFamiliaId)).toEqual(['a', 'b'])
})

test.each([0, -1, 1.5, NaN, 2 ** 53])('rejeita valor inválido %s', valorCentavos => {
  expect(() => calcularRateio(familias, pessoas, [{ ...compra, valorCentavos }])).toThrow(RangeError)
})

test('rejeita pagamento de pessoa inexistente', () => {
  expect(() => calcularRateio(familias, pessoas.slice(1), [{ ...compra, autorId: 'b' }])).toThrow(RangeError)
})

test('rejeita pessoa de família inexistente', () => {
  expect(() => calcularRateio(familias.slice(1), pessoas, [])).toThrow(RangeError)
})

const propria = { id: 'a', familiaId: 'a', pagante: false, participaDasProprias: true }

test('exemplo de 16 pagantes e uma pessoa que participa só das próprias', () => {
  const grupo = Array.from({ length: 16 }, (_, i) => ({ ...pessoas[1]!, id: 'p' + i }))
  const resultado = calcularRateio(familias, [...grupo, propria], [
    { autorId: 'p0', pessoaId: 'p0', valorCentavos: 160000 },
    { ...compra, valorCentavos: 17000 },
  ])!
  expect(resultado.cotas[0]).toEqual({ pessoaId: 'a', valorCentavos: 1000 })
  expect(resultado.cotas.slice(1).map(c => c.valorCentavos)).toEqual(Array(16).fill(11000))
  expect(resultado.familias[0]).toMatchObject({ pagantes: 0, saldoCentavos: 16000 })
  expect(resultado.transferencias).toEqual([
    { deFamiliaId: 'b', paraFamiliaId: 'a', valorCentavos: 16000 },
  ])
})

test('quem só paga a despesa de outro recebe o crédito sem entrar na divisão', () => {
  const resultado = calcularRateio(familias, [propria, pessoas[1]!], [{ ...compra, autorId: 'b' }])!
  expect(resultado.cotas).toEqual([{ pessoaId: 'b', valorCentavos: 100 }])
  expect(resultado.familias[0]!.saldoCentavos).toBe(100)
})

test('agrupa por autor mesmo quando outro paga e distribui cada sobra por id', () => {
  const grupo = [pessoas[2]!, { ...propria, id: 'd' }, pessoas[1]!, propria]
  const resultado = calcularRateio(familias, grupo, [
    { autorId: 'c', pessoaId: 'b', valorCentavos: 3 },
    { autorId: 'a', pessoaId: 'b', valorCentavos: 2 },
    { autorId: 'a', pessoaId: 'b', valorCentavos: 2 },
    { autorId: 'd', pessoaId: 'b', valorCentavos: 4 },
  ])!
  expect(resultado.cotas).toEqual([
    { pessoaId: 'a', valorCentavos: 2 },
    { pessoaId: 'b', valorCentavos: 5 },
    { pessoaId: 'c', valorCentavos: 3 },
    { pessoaId: 'd', valorCentavos: 1 },
  ])
  expect(resultado.familias[1]!.pagoCentavos).toBe(11)
})

test('só despesas próprias sem pagantes ainda retorna null', () => {
  expect(calcularRateio(familias, [propria], [compra])).toBeNull()
})

test('rejeita autor inexistente', () => {
  expect(() => calcularRateio(familias, pessoas, [{ ...compra, autorId: 'x' }])).toThrow(RangeError)
})

test('rejeita as duas formas de participação juntas', () => {
  expect(() => calcularRateio(familias, [{ ...propria, pagante: true }], [])).toThrow(RangeError)
})
