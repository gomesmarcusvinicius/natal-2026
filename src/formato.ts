export function formatarReais(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError('Valor em centavos inválido')
  }
  const sinal = centavos < 0 ? '-' : ''
  const digitos = String(Math.abs(centavos)).padStart(3, '0')
  const reais = digitos.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const cent = digitos.slice(-2)
  return `${sinal}R$ ${reais},${cent}`
}

export function lerReais(texto: string): number | null {
  const limpo = texto.trim().replace(/^R\$[\s\u00a0]*/, '')
  let reais = ''
  let cent = '00'
  const comMilhar = /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(limpo)
  const simples = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(limpo)
  if (comMilhar) {
    reais = comMilhar[1]!.replace(/\./g, '')
    cent = comMilhar[2]!.padEnd(2, '0')
  } else if (simples) {
    reais = simples[1]!
    cent = (simples[2] ?? '').padEnd(2, '0')
  } else {
    return null
  }
  const total = BigInt(reais) * 100n + BigInt(cent)
  if (total < 1n || total > 2147483647n) return null
  return Number(total)
}

export function formatarData(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) throw new RangeError('Data inválida')
  const ano = Number(m[1])
  const mes = Number(m[2])
  const dia = Number(m[3])
  const d = new Date(0)
  d.setUTCFullYear(ano, mes - 1, dia)
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    throw new RangeError('Data inválida')
  }
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** Instante do banco no horário de Brasília: 29/12/2026 às 20:45. */
export function formatarDataHora(iso: string): string {
  const data = new Date(iso)
  const fuso = { timeZone: 'America/Sao_Paulo' }
  const hora = data.toLocaleTimeString('pt-BR', { ...fuso, hour: '2-digit', minute: '2-digit' })
  return `${data.toLocaleDateString('pt-BR', { ...fuso, day: '2-digit', month: '2-digit', year: 'numeric' })} às ${hora}`
}
