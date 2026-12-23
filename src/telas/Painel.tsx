import { useState, type CSSProperties } from 'react'
import { ROTULO_CATEGORIA, ROTULO_SITUACAO, type Pessoa, type Situacao } from '../dados.ts'
import { useDadosCasa } from '../dadosCasa.ts'
import { formatarData, formatarReais } from '../formato.ts'
import { Icone } from '../Icone.tsx'
import { preverTotal, resumirGastos, resumirPessoa } from '../painel.ts'
import { calcularRateio } from '../rateio.ts'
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
const SITUACOES: Situacao[] = ['aprovada', 'pendente', 'recusada']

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

function Barras({ itens }: { itens: { rotulo: string; centavos: number; nota?: string }[] }) {
  const maior = Math.max(...itens.map(i => i.centavos))
  return (
    <ul className="lista-limpa">
      {itens.map(({ rotulo, centavos, nota }) => (
        <li key={rotulo} className="gasto-categoria">
          <span>
            {rotulo}
            {nota && <span className="texto-aprovada"> · {nota}</span>}
          </span>{' '}
          <strong>{formatarReais(centavos)}</strong>
          <span className="barra-gasto" aria-hidden="true">
            <span style={{ width: `${(100 * centavos) / maior}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Painel({ eu, sinalAtualizacao, aoSincronizarPendentes }: Props) {
  const { dados, erro, recarregar } = useDadosCasa(sinalAtualizacao, aoSincronizarPendentes)
  const [visao, setVisao] = useState<(typeof VISOES)[number]['valor']>('casa')
  const [visaoOrigem, setVisaoOrigem] = useState<'casa' | 'familia'>('casa')
  const [familiaId, setFamiliaId] = useState(eu.familiaId)
  const [pessoaId, setPessoaId] = useState(eu.id)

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
  const familia = familias.find(f => f.id === familiaId)
  const pessoa = pessoas.find(p => p.id === pessoaId) ?? eu

  const rateio = calcularRateio(
    familias,
    pessoas,
    despesas
      .filter(d => d.situacao === 'aprovada')
      .map(d => ({ autorId: d.autorId, pessoaId: d.pagoPorId, valorCentavos: d.valorCentavos })),
  )
  const saldoFamilia = rateio?.familias.find(f => f.familiaId === familiaId)
  const resumo = resumirPessoa(pessoa.id, despesas, rateio)

  const daVisao = despesas.filter(
    d =>
      visao === 'casa' ||
      (visao === 'familia' ? familiaDe.get(d.pagoPorId) === familiaId : d.pagoPorId === pessoa.id),
  )
  const gastos = resumirGastos(daVisao)
  const previsao = preverTotal(despesas, aluguelTotalCentavos, dataHojeIso())
  const alvo = visao === 'familia' ? familia?.nome : pessoa.nome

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

      <div className="seletor-visao" role="group" aria-label="Visão do painel">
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
          <select id="painel-familia" value={familiaId} onChange={e => setFamiliaId(e.target.value)}>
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
              visao === 'familia' ? p.familiaId !== familiaId : visao === 'individual' && p.id !== pessoa.id
            }
            style={
              {
                '--matiz': Math.round((360 * (ordemFamilia.get(p.familiaId) ?? 0)) / familias.length),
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
      {visao === 'casa' && <p className="nota-simples">Toque em uma pessoa para ver o perfil dela.</p>}

      <div className="grade-cartoes">
        <div className="cartao-destaque" data-testid="painel-destaque">
          <Icone nome="estrela" />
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
              </p>
            </>
          )}
          {visao !== 'casa' && <p>Conta só o que já foi aprovado.</p>}
        </div>

        {visao === 'individual' && (
          <div className="cartao" data-testid="painel-pessoa">
            <h3 className="titulo-secao">Participação</h3>
            <div className="grade-detalhe">
              <Linha rotulo="Família" valor={familias.find(f => f.id === pessoa.familiaId)?.nome ?? ''} />
              <Linha
                rotulo="Já lançou"
                valor={`${despesasTexto(resumo.lancadas)} · ${formatarReais(resumo.lancadoCentavos)}`}
              />
              <Linha rotulo="Já pagou" valor={formatarReais(resumo.pagoCentavos)} />
              <Linha rotulo="Aguardando aprovação" valor={formatarReais(resumo.aguardandoCentavos)} />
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
              <Linha rotulo="Outros gastos já lançados" valor={formatarReais(previsao.outrosCentavos)} />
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
          {daVisao.length > 0 && (
            <div className="barra-situacao" aria-hidden="true">
              {SITUACOES.filter(s => gastos.situacoes[s].centavos > 0).map(s => (
                <span key={s} className={`texto-${s}`} style={{ flexGrow: gastos.situacoes[s].centavos }} />
              ))}
            </div>
          )}
          <ul className="lista-limpa">
            {SITUACOES.map(s => (
              <li key={s} className="linha-detalhe">
                <span>
                  <span className={`texto-${s}`}>{ROTULO_SITUACAO[s]}</span>{' '}
                  <span className="rotulo-detalhe">· {despesasTexto(gastos.situacoes[s].qtd)}</span>
                </span>{' '}
                <strong>{formatarReais(gastos.situacoes[s].centavos)}</strong>
              </li>
            ))}
          </ul>
        </div>

        <div className="cartao" data-testid="painel-dias">
          <h3 className="titulo-secao">Gastos por dia, sem o aluguel</h3>
          {gastos.maiorDia ? (
            <>
              {visao === 'casa' && (
                <p className="resumo-grafico">O dia em que mais gastamos foi {diaCurto(gastos.maiorDia)}.</p>
              )}
              <Barras
                itens={gastos.dias.map(([data, centavos]) => ({
                  rotulo: diaCurto(data),
                  centavos,
                  nota: data === gastos.maiorDia && gastos.dias.length > 1 ? 'maior gasto' : undefined,
                }))}
              />
            </>
          ) : (
            <p className="nota-simples">Ainda não há gastos além do aluguel.</p>
          )}
        </div>

        {gastos.categorias.length > 0 && (
          <div className="cartao" data-testid="painel-categorias">
            <h3 className="titulo-secao">Gastos por categoria</h3>
            <Barras
              itens={gastos.categorias.map(([c, centavos]) => ({ rotulo: ROTULO_CATEGORIA[c], centavos }))}
            />
          </div>
        )}
      </div>
    </section>
  )
}
