export type Familia = { id: string; nome: string }
export type Pessoa = { id: string; familiaId: string; pagante: boolean }
export type Pagamento = { pessoaId: string; valorCentavos: number }
export type Rateio = {
  totalCentavos: number
  cotas: Pagamento[]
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
  const porPessoa = new Map(pessoas.map(p => {
    const familia = porFamilia.get(p.familiaId)
    if (!familia) throw new RangeError('Família inexistente')
    return [p.id, familia] as const
  }))

  let totalCentavos = 0
  for (const { pessoaId, valorCentavos } of pagamentos) {
    const familia = porPessoa.get(pessoaId)
    if (!familia) throw new RangeError('Pessoa inexistente')
    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0) {
      throw new RangeError('Valor inválido')
    }
    totalCentavos += valorCentavos
    if (!Number.isSafeInteger(totalCentavos)) throw new RangeError('Total excede o limite seguro')
    familia.pagoCentavos += valorCentavos
  }

  const pagantes = pessoas.filter(p => p.pagante).sort(porId)
  if (!pagantes.length) return null

  const baseCentavos = Math.floor(totalCentavos / pagantes.length)
  const sobraCentavos = totalCentavos % pagantes.length
  const cotas = pagantes.map(({ id }, i) => {
    const familia = porPessoa.get(id)!
    const valorCentavos = baseCentavos + (i < sobraCentavos ? 1 : 0)
    familia.pagantes++
    familia.custoCentavos += valorCentavos
    return { pessoaId: id, valorCentavos }
  })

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
