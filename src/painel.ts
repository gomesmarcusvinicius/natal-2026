import type { Categoria, Despesa, Situacao } from './dados.ts'
import type { Rateio } from './rateio.ts'

type Gasto = Pick<Despesa, 'autorId' | 'pagoPorId' | 'valorCentavos' | 'data' | 'categoria' | 'situacao'>

const DIAS_DA_CASA = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']

const somar = (lista: Gasto[]) => lista.reduce((soma, d) => soma + d.valorCentavos, 0)

function agrupar<C extends string>(lista: Gasto[], chave: (d: Gasto) => C): [C, number][] {
  const grupos = new Map<C, number>()
  for (const d of lista) grupos.set(chave(d), (grupos.get(chave(d)) ?? 0) + d.valorCentavos)
  return [...grupos]
}

// Gasto = aprovado + pendente. Os dias não incluem o aluguel, que esconderia todo o resto.
export function resumirGastos(despesas: Gasto[]) {
  const daSituacao = (situacao: Situacao) => {
    const lista = despesas.filter(d => d.situacao === situacao)
    return { qtd: lista.length, centavos: somar(lista) }
  }
  const validas = despesas.filter(d => d.situacao !== 'recusada')
  const dias = agrupar(validas.filter(d => d.categoria !== 'aluguel'), d => d.data)
    .sort(([a], [b]) => (a < b ? -1 : 1))
  const maiorValor = Math.max(...dias.map(([, centavos]) => centavos))
  return {
    situacoes: {
      aprovada: daSituacao('aprovada'),
      pendente: daSituacao('pendente'),
      recusada: daSituacao('recusada'),
    },
    gastoCentavos: somar(validas),
    categorias: agrupar<Categoria>(validas, d => d.categoria).sort((a, b) => b[1] - a[1]),
    dias,
    maiorDia: dias.find(([, centavos]) => centavos === maiorValor)?.[0] ?? null,
  }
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
  const pagoCentavos = somar(pagas.filter(d => d.situacao === 'aprovada'))
  return {
    lancadas: lancadas.length,
    lancadoCentavos: somar(lancadas),
    pagoCentavos,
    aguardandoCentavos: somar(pagas.filter(d => d.situacao === 'pendente')),
    participa: cota !== undefined,
    cotaCentavos,
    parcialCentavos: pagoCentavos - cotaCentavos,
  }
}
