import type { Despesa, Familia, Pessoa } from './dados.ts'
import { calcularRateio, type Rateio } from './rateio.ts'

type Participante = Pick<Pessoa, 'id' | 'familiaId' | 'pagante' | 'participaDasProprias'> &
  Partial<Pick<Pessoa, 'isentoAluguel'>>
type Gasto = Pick<Despesa, 'autorId' | 'pagoPorId' | 'valorCentavos' | 'categoria' | 'situacao'>

export const pagaAluguel = (p: Pick<Participante, 'pagante' | 'isentoAluguel'>) =>
  p.pagante && !p.isentoAluguel

export function ratearDespesas(
  familias: Familia[], pessoas: Participante[], despesas: Gasto[],
): Rateio | null {
  const pagamentos = despesas
    .filter(d => d.situacao === 'aprovada' && d.categoria !== 'aluguel')
    .map(d => ({ autorId: d.autorId, pessoaId: d.pagoPorId, valorCentavos: d.valorCentavos }))
  return calcularRateio(familias, pessoas, pagamentos)
}

export type AluguelFamilia = {
  familiaId: string
  pagantes: number
  devidoCentavos: number
  pagoCentavos: number
  pendenteCentavos: number
  faltaCentavos: number
  excedenteCentavos: number
  quitou: boolean
}

export type Aluguel = {
  cotaCentavos: number
  cotas: Map<string, number>
  familias: AluguelFamilia[]
}

export function calcularAluguel(
  totalCentavos: number | null, familias: Familia[], pessoas: Participante[], despesas: Gasto[],
): Aluguel | null {
  if (totalCentavos === null || totalCentavos === 0) return null
  const pagantes = pessoas.filter(pagaAluguel)
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  if (!pagantes.length) return null
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos < 0) throw new RangeError('Total inválido')

  const resumo = familias.map(({ id }) => ({
    familiaId: id, pagantes: 0, devidoCentavos: 0, pagoCentavos: 0, pendenteCentavos: 0,
  }))
  const porFamilia = new Map(resumo.map(f => [f.familiaId, f]))
  const porPessoa = new Map(pessoas.map(p => {
    const familia = porFamilia.get(p.familiaId)
    if (!familia) throw new RangeError('Família inexistente')
    return [p.id, familia] as const
  }))

  const cotaCentavos = Math.floor(totalCentavos / pagantes.length)
  const sobra = totalCentavos % pagantes.length
  const cotas = new Map<string, number>()
  pagantes.forEach((p, i) => {
    const cota = cotaCentavos + (i < sobra ? 1 : 0)
    cotas.set(p.id, cota)
    const familia = porPessoa.get(p.id)!
    familia.pagantes++
    familia.devidoCentavos += cota
  })

  for (const d of despesas) {
    if (d.categoria !== 'aluguel' || d.situacao === 'recusada') continue
    const familia = porPessoa.get(d.pagoPorId)
    if (!familia) throw new RangeError('Pessoa inexistente')
    const campo = d.situacao === 'aprovada' ? 'pagoCentavos' : 'pendenteCentavos'
    if (!Number.isSafeInteger(d.valorCentavos) || d.valorCentavos <= 0) throw new RangeError('Valor inválido')
    familia[campo] += d.valorCentavos
    if (!Number.isSafeInteger(familia[campo])) throw new RangeError('Total excede o limite seguro')
  }

  const resultado = resumo
    .filter(f => f.pagantes || f.pagoCentavos || f.pendenteCentavos)
    .map(f => {
      const saldo = f.devidoCentavos - f.pagoCentavos
      return { ...f, faltaCentavos: Math.max(0, saldo), excedenteCentavos: Math.max(0, -saldo), quitou: saldo <= 0 }
    })
  return { cotaCentavos, cotas, familias: resultado }
}
