export type Familia = { id: string; nome: string }
export type Pessoa = {
  id: string
  familiaId: string
  pagante: boolean
  participaDasProprias: boolean
}
type Cota = { pessoaId: string; valorCentavos: number }
export type Pagamento = { autorId: string; pessoaId: string; valorCentavos: number }
export type Rateio = {
  totalCentavos: number
  cotas: Cota[]
  familias: {
    familiaId: string
    pagantes: number
    custoCentavos: number
    pagoCentavos: number
    saldoCentavos: number
  }[]
  transferencias: { deFamiliaId: string; paraFamiliaId: string; valorCentavos: number }[]
}

function porId(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : b.id < a.id ? 1 : 0
}

export function calcularRateio(
  familias: Familia[], pessoas: Pessoa[], pagamentos: Pagamento[],
): Rateio | null {
  const resumo = [...familias].sort(porId).map(({ id }) => ({
    familiaId: id, pagantes: 0, custoCentavos: 0, pagoCentavos: 0, saldoCentavos: 0,
  }))
  const porFamilia = new Map(resumo.map(f => [f.familiaId, f]))
  const ordenadas = [...pessoas].sort(porId).map(p => {
    const familia = porFamilia.get(p.familiaId)
    if (!familia) throw new RangeError('Família inexistente')
    if (p.pagante && p.participaDasProprias) throw new RangeError('Participação incompatível')
    if (p.pagante) familia.pagantes++
    return { ...p, familia, propriasCentavos: 0, cotaCentavos: 0 }
  })
  const porPessoa = new Map(ordenadas.map(p => [p.id, p]))

  let totalCentavos = 0
  let geralCentavos = 0
  for (const { pessoaId, autorId, valorCentavos } of pagamentos) {
    const pagador = porPessoa.get(pessoaId)
    if (!pagador) throw new RangeError('Pessoa inexistente')
    const autor = porPessoa.get(autorId)
    if (!autor) throw new RangeError('Autor inexistente')
    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0) {
      throw new RangeError('Valor inválido')
    }
    totalCentavos += valorCentavos
    if (!Number.isSafeInteger(totalCentavos)) throw new RangeError('Total excede o limite seguro')
    pagador.familia.pagoCentavos += valorCentavos
    if (autor.participaDasProprias) autor.propriasCentavos += valorCentavos
    else geralCentavos += valorCentavos
  }

  const pagantes = ordenadas.filter(p => p.pagante)
  if (!pagantes.length) return null

  function dividirBloco(valorCentavos: number, participantes: typeof ordenadas) {
    const baseCentavos = Math.floor(valorCentavos / participantes.length)
    const sobraCentavos = valorCentavos % participantes.length
    participantes.forEach((p, i) => {
      p.cotaCentavos += baseCentavos + (i < sobraCentavos ? 1 : 0)
    })
  }

  dividirBloco(geralCentavos, pagantes)
  const cotas: Cota[] = []
  for (const autor of ordenadas) {
    if (autor.propriasCentavos > 0) {
      dividirBloco(autor.propriasCentavos, ordenadas.filter(p => p.pagante || p === autor))
    }
  }
  for (const p of ordenadas) {
    if (!p.pagante && !p.propriasCentavos) continue
    p.familia.custoCentavos += p.cotaCentavos
    cotas.push({ pessoaId: p.id, valorCentavos: p.cotaCentavos })
  }

  const saldos = resumo.map(f => {
    f.saldoCentavos = f.pagoCentavos - f.custoCentavos
    return { familiaId: f.familiaId, saldoCentavos: f.saldoCentavos }
  })
  const transferencias: Rateio['transferencias'] = []
  while (true) {
    const devedor = saldos.reduce((a, b) => b.saldoCentavos < a.saldoCentavos ? b : a)
    if (devedor.saldoCentavos === 0) break
    const credor = saldos.reduce((a, b) => a.saldoCentavos < b.saldoCentavos ? b : a)
    const valorCentavos = Math.min(-devedor.saldoCentavos, credor.saldoCentavos)
    transferencias.push({ deFamiliaId: devedor.familiaId, paraFamiliaId: credor.familiaId, valorCentavos })
    devedor.saldoCentavos += valorCentavos
    credor.saldoCentavos -= valorCentavos
  }

  return { totalCentavos, cotas, familias: resumo, transferencias }
}
