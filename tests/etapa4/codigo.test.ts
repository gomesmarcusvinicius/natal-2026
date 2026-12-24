import { expect, it } from 'vitest'
import { erroCodigoNovo, normalizarCodigo } from '../../src/usuario.ts'

it('limpa o código do mesmo jeito para entrar e para trocar', () => {
  expect(normalizarCodigo(' ab cd 2345 ')).toBe('ABCD2345')
})
it.each([
  ['praia2026', null],
  ['PRAIA 2026', null],
  ['praia26', 'De 8 a 32'],
  ['a1'.repeat(17), 'De 8 a 32'],
  ['férias2026', 'De 8 a 32'],
  ['praia-2026', 'De 8 a 32'],
  ['praiapraia', 'Misture'],
  ['12345678', 'Misture'],
  ['bia araujo1', 'seu nome'],
])('código novo %s', (codigo, erro) => {
  if (erro) expect(erroCodigoNovo(codigo, 'Bia Araújo')).toContain(erro)
  else expect(erroCodigoNovo(codigo, 'Bia Araújo')).toBeNull()
})
