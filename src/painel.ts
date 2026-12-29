import type { Categoria, Despesa, ItemDespesa, Situacao } from './dados.ts'
import type { Rateio } from './rateio.ts'

type Gasto = Pick<Despesa, 'autorId' | 'pagoPorId' | 'valorCentavos' | 'data' | 'categoria' | 'situacao'> & {
  itens?: ItemDespesa[] | null
}

export const DIAS_DA_CASA = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']

const somar = (lista: Gasto[]) => lista.reduce((soma, d) => soma + d.valorCentavos, 0)

function agrupar<C extends string>(partes: [C, number][]): [C, number][] {
  const grupos = new Map<C, number>()
  for (const [chave, centavos] of partes) grupos.set(chave, (grupos.get(chave) ?? 0) + centavos)
  return [...grupos]
}

// Gasto = aprovado + pendente. Por padrão, os dias excluem o aluguel.
export function resumirGastos(despesas: Gasto[], comAluguelNosDias = false) {
  const daSituacao = (situacao: Situacao) => {
    const lista = despesas.filter(d => d.situacao === situacao)
    return { qtd: lista.length, centavos: somar(lista) }
  }
  const validas = despesas.filter(d => d.situacao !== 'recusada')
  const dias = agrupar(validas
    .filter(d => comAluguelNosDias || d.categoria !== 'aluguel')
    .map((d): [string, number] => [d.data, d.valorCentavos]))
    .sort(([a], [b]) => (a < b ? -1 : 1))
  const maiorValor = Math.max(...dias.map(([, centavos]) => centavos))
  return {
    situacoes: {
      aprovada: daSituacao('aprovada'),
      pendente: daSituacao('pendente'),
      recusada: daSituacao('recusada'),
    },
    gastoCentavos: somar(validas),
    categorias: agrupar(validas.flatMap((d): [Categoria, number][] =>
      d.itens?.map(i => [i.categoria, i.totalCentavos]) ?? [[d.categoria, d.valorCentavos]],
    )).sort((a, b) => b[1] - a[1]),
    dias,
    maiorDia: dias.find(([, centavos]) => centavos === maiorValor)?.[0] ?? null,
  }
}

export function preencherDias(dias: [string, number][]): [string, number][] {
  if (!dias.length) return []
  const valores = new Map(dias)
  const primeiro = new Date(dias[0]![0])
  const ultimo = new Date(dias[dias.length - 1]![0])
  const resultado: [string, number][] = []
  for (let dia = primeiro; dia <= ultimo; dia.setUTCDate(dia.getUTCDate() + 1)) {
    const data = dia.toISOString().slice(0, 10)
    resultado.push([data, valores.get(data) ?? 0])
  }
  return resultado
}

// Aluguel é fixo; o restante segue a média diária da própria viagem.
export function preverTotal(despesas: Gasto[], aluguelTotalCentavos: number | null, hoje: string) {
  const validas = despesas.filter(d => d.situacao !== 'recusada')
  const aluguelCentavos = Math.max(
    aluguelTotalCentavos ?? 0,
    somar(validas.filter(d => d.categoria === 'aluguel')),
  )
  const outros = validas.filter(d => d.categoria !== 'aluguel')
  const outrosCentavos = somar(outros)
  const contados = DIAS_DA_CASA.filter(dia => dia <= hoje)
  const diasRestantes = DIAS_DA_CASA.length - contados.length
  const mediaDiaCentavos = contados.length
    ? Math.round(somar(outros.filter(d => contados.includes(d.data))) / contados.length)
    : null
  return {
    aluguelCentavos,
    outrosCentavos,
    diasContados: contados.length,
    diasRestantes,
    mediaDiaCentavos,
    totalCentavos: aluguelCentavos + outrosCentavos + (mediaDiaCentavos ?? 0) * diasRestantes,
  }
}

export function resumirPessoa(pessoaId: string, despesas: Gasto[], rateio: Rateio | null) {
  const lancadas = despesas.filter(d => d.autorId === pessoaId && d.situacao !== 'recusada')
  const pagas = despesas.filter(d => d.pagoPorId === pessoaId)
  const cota = rateio?.cotas.find(c => c.pessoaId === pessoaId)
  const cotaCentavos = cota?.valorCentavos ?? 0
  const aprovadas = pagas.filter(d => d.situacao === 'aprovada')
  const rateavelPagoCentavos = somar(aprovadas.filter(d => d.categoria !== 'aluguel'))
  return {
    lancadas: lancadas.length,
    lancadoCentavos: somar(lancadas),
    pagoCentavos: somar(aprovadas),
    rateavelPagoCentavos,
    aguardandoCentavos: somar(pagas.filter(d => d.situacao === 'pendente')),
    participa: cota !== undefined,
    cotaCentavos,
    parcialCentavos: rateavelPagoCentavos - cotaCentavos,
  }
}
