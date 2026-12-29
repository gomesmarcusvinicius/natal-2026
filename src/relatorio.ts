import { calcularAluguel, pagaAluguel, ratearDespesas } from './aluguel.ts'
import type { Despesa } from './dados.ts'
import type { DadosCasa } from './dadosCasa.ts'
import { DIAS_DA_CASA, resumirPessoa } from './painel.ts'

const somar = (lista: Despesa[]) => lista.reduce((soma, d) => soma + d.valorCentavos, 0)
const resumir = (lista: Despesa[]) => ({ qtd: lista.length, centavos: somar(lista) })

/** Só entram despesas aprovadas; as pendentes aparecem à parte, como aviso. */
export function montarRelatorio({ familias, pessoas, despesas, aluguelTotalCentavos }: DadosCasa) {
  const aprovadas = despesas.filter(d => d.situacao === 'aprovada')
  const pendentes = despesas.filter(d => d.situacao === 'pendente')
  const compras = aprovadas
    .filter(d => d.categoria !== 'aluguel')
    .sort((a, b) => (a.data + a.criadaEm < b.data + b.criadaEm ? -1 : 1))
  const datas = [...new Set(compras.map(d => d.data))]
  const naCasa = compras.filter(d => DIAS_DA_CASA.includes(d.data))
  const rateio = ratearDespesas(familias, pessoas, despesas)
  const cotas = rateio?.cotas.map(c => c.valorCentavos) ?? []

  return {
    aluguel: {
      totalCentavos: aluguelTotalCentavos,
      pagoCentavos: somar(aprovadas.filter(d => d.categoria === 'aluguel')),
      pendenteCentavos: somar(pendentes.filter(d => d.categoria === 'aluguel')),
      divisao: calcularAluguel(aluguelTotalCentavos, familias, pessoas, despesas),
    },
    pessoas: pessoas.length,
    pagantesAluguel: pessoas.filter(pagaAluguel).length,
    pagantesDespesas: cotas.length,
    soDespesas: pessoas.filter(p => p.pagante && p.isentoAluguel).map(p => p.nome),
    periodo: datas.length ? { inicio: datas[0]!, fim: datas.at(-1)! } : null,
    totalCentavos: somar(compras),
    naCasaCentavos: somar(naCasa),
    comComprovante: resumir(compras.filter(d => d.anexoPath)),
    semComprovante: resumir(compras.filter(d => !d.anexoPath)),
    comprasPendentes: resumir(pendentes.filter(d => d.categoria !== 'aluguel')),
    dias: datas.map(data => {
      const doDia = compras.filter(d => d.data === data)
      return { data, compras: doDia, totalCentavos: somar(doDia) }
    }),
    cota: cotas.length ? { menor: Math.min(...cotas), maior: Math.max(...cotas) } : null,
    individual: familias.flatMap(f =>
      pessoas
        .filter(p => p.familiaId === f.id)
        .map(p => ({ pessoa: p, familia: f.nome, ...resumirPessoa(p.id, despesas, rateio) }))
        .filter(l => l.participa || l.rateavelPagoCentavos > 0),
    ),
    rateio,
  }
}
