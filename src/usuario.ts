const dominioInterno = 'natal.example.com'

export function normalizarUsuario(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[\p{M}\s]/gu, '')
}

export function emailDoUsuario(usuario: string): string {
  return normalizarUsuario(usuario) + '@' + dominioInterno
}
