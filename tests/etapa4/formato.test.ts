import { describe, expect, it } from 'vitest'
import { formatarData, formatarReais, lerReais } from '../../src/formato.ts'

describe('formatarReais', () => {
  it('formata valores em centavos como reais sem ponto flutuante', () => {
    expect(formatarReais(0)).toBe('R$ 0,00')
    expect(formatarReais(5)).toBe('R$ 0,05')
    expect(formatarReais(50)).toBe('R$ 0,50')
    expect(formatarReais(4590)).toBe('R$ 45,90')
    expect(formatarReais(5000)).toBe('R$ 50,00')
    expect(formatarReais(123456)).toBe('R$ 1.234,56')
    expect(formatarReais(100000000)).toBe('R$ 1.000.000,00')
  })

  it('recusa valores que não sejam inteiros seguros', () => {
    expect(() => formatarReais(1.5)).toThrow(RangeError)
    expect(() => formatarReais(Number.NaN)).toThrow(RangeError)
    expect(() => formatarReais(Number.POSITIVE_INFINITY)).toThrow(RangeError)
  })
})

describe('lerReais', () => {
  it('aceita os formatos pedidos e converte exatamente para centavos inteiros', () => {
    expect(lerReais('1.234,56')).toBe(123456)
    expect(lerReais('1234,56')).toBe(123456)
    expect(lerReais('1234.56')).toBe(123456)
    expect(lerReais('R$ 45,90')).toBe(4590)
    expect(lerReais('R$45,90')).toBe(4590)
    expect(lerReais('R$\u00a045,90')).toBe(4590)
    expect(lerReais('  R$ 45,90  ')).toBe(4590)
    expect(lerReais('50')).toBe(5000)
    expect(lerReais('45,9')).toBe(4590)
    expect(lerReais('45.9')).toBe(4590)
    expect(lerReais('0,01')).toBe(1)
    expect(lerReais('0.01')).toBe(1)
    expect(lerReais('19,99')).toBe(1999)
    expect(lerReais('19.99')).toBe(1999)
    expect(lerReais('1.000.000,00')).toBe(100000000)
  })

  it('recusa zero, negativo, mais de duas casas e texto', () => {
    expect(lerReais('0')).toBeNull()
    expect(lerReais('0,00')).toBeNull()
    expect(lerReais('0.00')).toBeNull()
    expect(lerReais('R$ 0,00')).toBeNull()
    expect(lerReais('-10')).toBeNull()
    expect(lerReais('-10,00')).toBeNull()
    expect(lerReais('-10.00')).toBeNull()
    expect(lerReais('-R$ 10,00')).toBeNull()
    expect(lerReais('R$ -10,00')).toBeNull()
    expect(lerReais('10,123')).toBeNull()
    expect(lerReais('10.123')).toBeNull()
    expect(lerReais('1.234,567')).toBeNull()
    expect(lerReais('0,001')).toBeNull()
    expect(lerReais('1.234')).toBeNull()
    expect(lerReais('1,234.56')).toBeNull()
    expect(lerReais('1.23,45')).toBeNull()
    expect(lerReais('')).toBeNull()
    expect(lerReais('   ')).toBeNull()
    expect(lerReais('abc')).toBeNull()
    expect(lerReais('R$')).toBeNull()
    expect(lerReais('50 reais')).toBeNull()
    expect(lerReais('10,')).toBeNull()
    expect(lerReais(',50')).toBeNull()
    expect(lerReais('999999999999999')).toBeNull()
  })
})

describe('formatarData', () => {
  it('converte aaaa-mm-dd para dd/mm/aaaa sem deslocamento de fuso', () => {
    expect(formatarData('2026-12-24')).toBe('24/12/2026')
    expect(formatarData('2026-01-05')).toBe('05/01/2026')
    expect(formatarData('2026-11-01')).toBe('01/11/2026')
  })

  it('recusa datas inválidas', () => {
    expect(() => formatarData('2026-02-30')).toThrow(RangeError)
    expect(() => formatarData('24/12/2026')).toThrow(RangeError)
    expect(() => formatarData('')).toThrow(RangeError)
  })
})
