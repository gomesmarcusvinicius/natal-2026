const dominioInterno = 'natal.example.com'

export function normalizarUsuario(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[\p{M}\s]/gu, '')
}

export function emailDoUsuario(usuario: string): string {
  return normalizarUsuario(usuario) + '@' + dominioInterno
}

/** O código não diferencia maiúsculas nem espaços: a mesma limpeza vale para entrar e para trocar. */
export function normalizarCodigo(texto: string): string {
  return texto.replace(/\s+/g, '').toUpperCase()
}

export const REGRA_CODIGO = 'De 8 a 32 letras e números, sem acentos nem símbolos.'

export function erroCodigoNovo(texto: string, usuario: string): string | null {
  const codigo = normalizarCodigo(texto)
  if (!/^[A-Z0-9]{8,32}$/.test(codigo)) return REGRA_CODIGO
  if (!/[A-Z]/.test(codigo) || !/[0-9]/.test(codigo)) return 'Misture letras e números.'
  // O usuário é fácil de adivinhar, e o site é público.
  if (codigo.includes(normalizarUsuario(usuario).toUpperCase())) {
    return 'Não use o seu nome no código.'
  }
  return null
}
