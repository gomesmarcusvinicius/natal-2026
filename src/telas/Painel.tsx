import { useState, type CSSProperties } from 'react'
import { calcularAluguel, ratearDespesas } from '../aluguel.ts'
import { type Pessoa } from '../dados.ts'
import { useDadosCasa } from '../dadosCasa.ts'
import { formatarData, formatarReais } from '../formato.ts'
import { GraficoCategorias, GraficoDias, GraficoSituacao } from '../Graficos.tsx'
import { Icone } from '../Icone.tsx'
import { preverTotal, resumirGastos, resumirPessoa } from '../painel.ts'
import { dataHojeIso } from './Lancar.tsx'
import { Avatar, primeiroNome } from './Perfil.tsx'

type Props = {
  eu: Pessoa
  sinalAtualizacao: number
  aoSincronizarPendentes: (qtd: number) => void
}

const VISOES = [
  { valor: 'casa', rotulo: 'Casa' },
  { valor: 'familia', rotulo: 'Família' },
  { valor: 'individual', rotulo: 'Individual' },
] as const

const despesasTexto = (qtd: number) => (qtd === 1 ? '1 despesa' : `${qtd} despesas`)
const diaCurto = (data: string) => formatarData(data).slice(0, 5)

function Saldo({ centavos }: { centavos: number }) {
  if (centavos === 0) return <strong className="valor-grande">Quite</strong>
  return (
    <>
      <strong className="valor-grande">{formatarReais(Math.abs(centavos))}</strong>{' '}
      {centavos > 0 ? 'a receber' : 'a pagar'}
    </>
  )
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="linha-detalhe">
      <span className="rotulo-detalhe">{rotulo}</span>
      <span className="valor-detalhe">{valor}</span>
    </div>
  )
}

export function Painel({ eu, sinalAtualizacao, aoSincronizarPendentes }: Props) {
  const { dados, erro, recarregar } = useDadosCasa(sinalAtualizacao, aoSincronizarPendentes)
  const [visao, setVisao] = useState<(typeof VISOES)[number]['valor']>('casa')
  const [visaoOrigem, setVisaoOrigem] = useState<'casa' | 'familia'>('casa')
  const [familiaId, setFamiliaId] = useState(eu.familiaId)
  const [pessoaId, setPessoaId] = useState(eu.id)
  const [incluirAluguelDias, setIncluirAluguelDias] = useState(false)

  if (!dados) {
    return erro ? (
      <div className="caixa-estado">
        <div role="alert" className="alerta-erro">
          {erro}
        </div>
        <button type="button" className="botao botao-primario" onClick={recarregar}>
          Tentar de novo
        </button>
      </div>
    ) : (
      <div className="caixa-estado" role="status">
        <p>Carregando painel...</p>
      </div>
    )
  }

  const { familias, despesas, aluguelTotalCentavos } = dados
  const ordemFamilia = new Map(familias.map((f, i) => [f.id, i]))
  const pessoas = [...dados.pessoas].sort(
    (a, b) => (ordemFamilia.get(a.familiaId) ?? 0) - (ordemFamilia.get(b.familiaId) ?? 0),
  )
  const familiaDe = new Map(pessoas.map(p => [p.id, p.familiaId]))
  const familia = familias.find(f => f.id === familiaId) ?? familias[0]
  const familiaEfetivaId = familia?.id ?? familiaId
  const pessoa = pessoas.find(p => p.id === pessoaId) ?? eu

  const rateio = ratearDespesas(familias, pessoas, despesas)
  const aluguel = calcularAluguel(aluguelTotalCentavos, familias, pessoas, despesas)
  const saldoFamilia = rateio?.familias.find(f => f.familiaId === familiaEfetivaId)
  const aluguelFamilia = aluguel
    ? (aluguel.familias.find(f => f.familiaId === familiaEfetivaId) ?? {
        familiaId: familiaEfetivaId,
        pagantes: 0,
        devidoCentavos: 0,
        pagoCentavos: 0,
        pendenteCentavos: 0,
        faltaCentavos: 0,
        excedenteCentavos: 0,
        quitou: true,
      })
    : null
  const aluguelPagoFamiliaSemTotal = despesas
    .filter(
      d =>
        d.categoria === 'aluguel' &&
        d.situacao === 'aprovada' &&
        familiaDe.get(d.pagoPorId) === familiaEfetivaId,
    )
    .reduce((soma, d) => soma + d.valorCentavos, 0)

  const resumo = resumirPessoa(pessoa.id, despesas, rateio)

  const daVisao = despesas.filter(
    d =>
      visao === 'casa' ||
      (visao === 'familia'
        ? familiaDe.get(d.pagoPorId) === familiaEfetivaId
        : d.pagoPorId === pessoa.id),
  )
  const gastos = resumirGastos(daVisao, incluirAluguelDias)
  const previsao = preverTotal(despesas, aluguelTotalCentavos, dataHojeIso())
  const alvo = visao === 'familia' ? familia?.nome : pessoa.nome
  const indiceVisao = Math.max(
    0,
    VISOES.findIndex(v => v.valor === visao),
  )

  const textoCotaAluguel = !aluguelTotalCentavos
    ? 'Total não informado'
    : !pessoa.pagante
      ? 'Não participa'
      : formatarReais(aluguel?.cotas.get(pessoa.id) ?? 0)

  function escolherPessoa(p: Pessoa) {
    setPessoaId(p.id)
    setFamiliaId(p.familiaId)
  }

  function mudarVisao(nova: (typeof VISOES)[number]['valor']) {
    if (nova === 'casa' || nova === 'familia') {
      setVisaoOrigem(nova)
    } else if (visao !== 'individual') {
      setVisaoOrigem(visao)
    }
    setVisao(nova)
  }

  function tocarAvatar(p: Pessoa) {
    escolherPessoa(p)
    if (visao === 'individual') {
      setVisao(visaoOrigem)
    } else {
      setVisaoOrigem(visao)
      setVisao('individual')
    }
  }

  return (
    <section className="pilha" aria-labelledby="titulo-painel">
      <h2 id="titulo-painel" className="titulo-tela">
        Painel
      </h2>

      <div
        className="seletor-visao"
        role="group"
        aria-label="Visão do painel"
        style={{ '--indice-visao': indiceVisao } as CSSProperties}
      >
        <span className="indicador-seletor" aria-hidden="true" />
        {VISOES.map(v => (
          <button
            key={v.valor}
            type="button"
            aria-pressed={visao === v.valor}
            onClick={() => mudarVisao(v.valor)}
          >
            {v.rotulo}
          </button>
        ))}
      </div>

      {visao === 'familia' && (
        <div className="campo">
          <label htmlFor="painel-familia">Escolher família</label>
          <select
            id="painel-familia"
            value={familiaEfetivaId}
            onChange={e => setFamiliaId(e.target.value)}
          >
            {familias.map(f => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      {visao === 'individual' && (
        <div className="campo">
          <label htmlFor="painel-pessoa">Escolher pessoa</label>
          <select
            id="painel-pessoa"
            value={pessoa.id}
            onChange={e => {
              const escolhida = pessoas.find(p => p.id === e.target.value)
              if (escolhida) escolherPessoa(escolhida)
            }}
          >
            {familias.map(f => (
              <optgroup key={f.id} label={f.nome}>
                {pessoas
                  .filter(p => p.familiaId === f.id)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}

      {/* Os mesmos avatares ficam na página em todas as visões: é isso que permite crescer e encolher. */}
      <ul className={`avatares avatares-${visao}`} aria-label="Pessoas">
        {pessoas.map(p => (
          <li
            key={p.id}
            hidden={
              visao === 'familia'
                ? p.familiaId !== familiaEfetivaId
                : visao === 'individual' && p.id !== pessoa.id
            }
            style={
              {
                '--matiz': Math.round(
                  (360 * (ordemFamilia.get(p.familiaId) ?? 0)) / Math.max(1, familias.length),
                ),
              } as CSSProperties
            }
          >
            <button
              type="button"
              aria-label={
                visao === 'individual'
                  ? visaoOrigem === 'casa'
                    ? `Voltar para a casa (${p.nome})`
                    : `Voltar para a família de ${p.nome}`
                  : `Ver perfil de ${p.nome}`
              }
              onClick={() => tocarAvatar(p)}
            >
              <Avatar nome={p.nome} />
              <span className="avatar-nome" aria-hidden="true">
                {visao === 'casa' ? primeiroNome(p.nome) : p.nome}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {visao === 'casa' && (
        <p className="nota-simples">Toque em uma pessoa para ver o perfil dela.</p>
      )}

      <div className="grade-cartoes">
        <div className="cartao-destaque" data-testid="painel-destaque">
          <Icone nome="arvore" />
          {visao === 'casa' && (
            <>
              <h3>Gasto da casa até agora</h3>
              <p>
                <strong className="valor-grande">{formatarReais(gastos.gastoCentavos)}</strong>
              </p>
              <p>Soma o que foi aprovado e o que está pendente.</p>
            </>
          )}
          {visao === 'familia' && (
            <>
              <h3>Parcial: {alvo}</h3>
              {saldoFamilia ? (
                <>
                  <p>
                    <Saldo centavos={saldoFamilia.saldoCentavos} />
                  </p>
                  <p>
                    Parte na divisão: {formatarReais(saldoFamilia.custoCentavos)}
                    <br />
                    Já pagou: {formatarReais(saldoFamilia.pagoCentavos)}
                  </p>
                </>
              ) : (
                <p>Não há pagantes cadastrados para calcular a divisão.</p>
              )}
            </>
          )}
          {visao === 'individual' && (
            <>
              <h3>Parcial: {alvo}</h3>
              {rateio ? (
                <p>
                  <Saldo centavos={resumo.parcialCentavos} />
                </p>
              ) : (
                <p>Não há pagantes cadastrados para calcular a divisão.</p>
              )}
              <p>
                {resumo.participa
                  ? `Parte na divisão: ${formatarReais(resumo.cotaCentavos)}`
                  : pessoa.participaDasProprias
                    ? 'Entra na divisão só das despesas que lançar.'
                    : 'Não entra na divisão das despesas.'}
                <br />
                Já pagou: {formatarReais(resumo.rateavelPagoCentavos)}
              </p>
            </>
          )}
          {visao !== 'casa' && <p>Conta só despesas aprovadas, sem o aluguel.</p>}
        </div>

        {visao === 'familia' && (
          <div className="cartao pilha" data-testid="painel-aluguel-familia">
            <h3 className="titulo-secao" style={{ marginBottom: 0 }}>
              Aluguel: {alvo}
            </h3>
            {aluguelFamilia ? (
              <div className="grade-detalhe" style={{ margin: 0 }}>
                <Linha rotulo="Devido" valor={formatarReais(aluguelFamilia.devidoCentavos)} />
                <Linha rotulo="Já pagou" valor={formatarReais(aluguelFamilia.pagoCentavos)} />
                <div className="linha-detalhe">
                  <span className="rotulo-detalhe">Situação</span>
                  <div className="celula-situacao-aluguel">
                    {aluguelFamilia.quitou ? (
                      <span className="selo-situacao selo-aprovada">
                        <Icone nome="aprovar" />
                        <span>Quitou</span>
                      </span>
                    ) : (
                      <span className="selo-situacao selo-pendente">
                        <Icone nome="pendente" />
                        <span>Falta {formatarReais(aluguelFamilia.faltaCentavos)}</span>
                      </span>
                    )}
                    {aluguelFamilia.excedenteCentavos > 0 && (
                      <span className="texto-aprovada">
                        Pagou {formatarReais(aluguelFamilia.excedenteCentavos)} a mais
                      </span>
                    )}
                    {aluguelFamilia.pendenteCentavos > 0 && (
                      <span className="texto-pendente">
                        {formatarReais(aluguelFamilia.pendenteCentavos)} aguardando aprovação
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grade-detalhe" style={{ margin: 0 }}>
                <Linha rotulo="Já pagou" valor={formatarReais(aluguelPagoFamiliaSemTotal)} />
                <p className="nota-simples">
                  O administrador ainda precisa informar o valor total do aluguel no Início.
                </p>
              </div>
            )}
          </div>
        )}

        {visao === 'individual' && (
          <div className="cartao" data-testid="painel-pessoa">
            <h3 className="titulo-secao">Participação</h3>
            <div className="grade-detalhe">
              <Linha
                rotulo="Família"
                valor={familias.find(f => f.id === pessoa.familiaId)?.nome ?? ''}
              />
              <Linha rotulo="Cota do aluguel" valor={textoCotaAluguel} />
              <Linha
                rotulo="Já lançou"
                valor={`${despesasTexto(resumo.lancadas)} · ${formatarReais(resumo.lancadoCentavos)}`}
              />
              <Linha rotulo="Já pagou no total" valor={formatarReais(resumo.pagoCentavos)} />
              <Linha
                rotulo="Aguardando aprovação"
                valor={formatarReais(resumo.aguardandoCentavos)}
              />
            </div>
            <p className="nota-simples nota-final">O acerto final é feito por família.</p>
          </div>
        )}

        {visao === 'casa' && (
          <div className="cartao" data-testid="painel-previsao">
            <h3 className="titulo-secao">Previsão até 27/12</h3>
            <p>
              <span className="valor-medio">{formatarReais(previsao.totalCentavos)}</span>
            </p>
            <div className="grade-detalhe">
              <Linha rotulo="Aluguel" valor={formatarReais(previsao.aluguelCentavos)} />
              <Linha
                rotulo="Outros gastos já lançados"
                valor={formatarReais(previsao.outrosCentavos)}
              />
              {previsao.mediaDiaCentavos !== null && previsao.diasRestantes > 0 && (
                <Linha
                  rotulo={`Próximos dias (${previsao.diasRestantes})`}
                  valor={formatarReais(previsao.mediaDiaCentavos * previsao.diasRestantes)}
                />
              )}
            </div>
            <p className="nota-simples nota-final">
              {previsao.mediaDiaCentavos === null
                ? 'Por enquanto, só o que já se conhece. A estimativa dos próximos dias começa em 24/12.'
                : previsao.diasRestantes > 0
                  ? `Estimativa: supõe que os próximos dias sigam a média de ${formatarReais(previsao.mediaDiaCentavos)} por dia desde 24/12.`
                  : 'A viagem terminou: este é o total lançado.'}
            </p>
          </div>
        )}

        <div className="cartao" data-testid="painel-situacao">
          <h3 className="titulo-secao">
            {visao === 'casa' ? 'Situação das despesas' : `Despesas pagas por ${alvo}`}
          </h3>
          <GraficoSituacao situacoes={gastos.situacoes} />
        </div>

        <div className="cartao" data-testid="painel-dias">
          <div className="linha-titulo" style={{ marginBottom: 14 }}>
            <h3 className="titulo-secao">
              Gastos por dia, {incluirAluguelDias ? 'com o aluguel' : 'sem o aluguel'}
            </h3>
            <button
              type="button"
              className="botao-alternar"
              aria-pressed={incluirAluguelDias}
              onClick={() => setIncluirAluguelDias(v => !v)}
            >
              Incluir aluguel
            </button>
          </div>
          {gastos.maiorDia ? (
            <>
              {visao === 'casa' && (
                <p className="resumo-grafico">
                  O dia em que mais gastamos foi {diaCurto(gastos.maiorDia)}.
                </p>
              )}
              <GraficoDias dias={gastos.dias} maiorDia={gastos.maiorDia} />
            </>
          ) : (
            <p className="nota-simples">
              {incluirAluguelDias
                ? 'Ainda não há gastos lançados.'
                : 'Ainda não há gastos além do aluguel.'}
            </p>
          )}
        </div>

        {gastos.categorias.length > 0 && (
          <div className="cartao" data-testid="painel-categorias">
            <h3 className="titulo-secao">Gastos por categoria</h3>
            <GraficoCategorias categorias={gastos.categorias} />
          </div>
        )}
      </div>
    </section>
  )
}
