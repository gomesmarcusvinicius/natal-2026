import { useState, type ReactNode } from 'react'
import {
  responderContas,
  ROTULO_TIPO_DOCUMENTO,
  type Assinatura,
  type Fechamento,
  type Pessoa,
} from '../dados.ts'
import { useDadosCasa } from '../dadosCasa.ts'
import { formatarData, formatarDataHora, formatarReais } from '../formato.ts'
import { AvisoDesatualizado, Icone } from '../Icone.tsx'
import { formatarQuantidade } from '../itens.ts'
import { DIAS_DA_CASA } from '../painel.ts'
import { montarRelatorio } from '../relatorio.ts'
import { dataHojeIso } from './Lancar.tsx'

type Props = {
  sinalAtualizacao: number
  aoSincronizarPendentes: (qtd: number) => void
  eu: Pessoa
  fechamento: Fechamento
  aoResponder: () => Promise<void>
  aoVoltar: () => void
}

/** Nas tabelas o cifrão sai para os valores caberem no celular. */
const semCifrao = (centavos: number) => formatarReais(centavos).replace('R$ ', '')
const lancamentos = (qtd: number) => (qtd === 1 ? '1 lançamento' : `${qtd} lançamentos`)

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="linha-detalhe">
      <span className="rotulo-detalhe">{rotulo}</span>
      <span className="valor-detalhe">{children}</span>
    </div>
  )
}

function Saldo({ centavos }: { centavos: number }) {
  if (centavos === 0) return <>Quite</>
  return (
    <span className={centavos < 0 ? 'texto-recusada' : 'texto-aprovada'}>
      {semCifrao(Math.abs(centavos))} <small>{centavos < 0 ? 'a pagar' : 'a receber'}</small>
    </span>
  )
}

function ResponderContas({
  rodada,
  minha,
  aoResponder,
}: {
  rodada: string
  minha: Assinatura | undefined
  aoResponder: () => Promise<void>
}) {
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function responder(aprova: boolean) {
    if (!aprova && !motivo.trim()) {
      setErro('Escreva o que precisa ser corrigido.')
      document.getElementById('motivo-contas')?.focus()
      return
    }
    setEnviando(true)
    setErro(null)
    try {
      await responderContas(rodada, aprova, aprova ? null : motivo.trim())
      await aoResponder()
      setRecusando(false)
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível registrar sua resposta.')
    } finally {
      setEnviando(false)
    }
  }

  if (minha?.aprovou) {
    return (
      <div className="cartao nao-imprimir" role="status">
        Você aprovou as contas. Assinado eletronicamente em {formatarDataHora(minha.respondidaEm)}.
      </div>
    )
  }

  return (
    <section className="cartao pilha nao-imprimir" data-testid="responder-contas">
      <h3 className="titulo-secao">Sua resposta</h3>
      <p>
        {minha
          ? 'Você não aprovou as contas. Se já foi resolvido, pode aprovar agora.'
          : 'Ao aprovar, sua assinatura eletrônica entra no relatório com a data e a hora. Depois de aprovar, não dá para desfazer.'}
      </p>
      {recusando && (
        <div className="campo">
          <label htmlFor="motivo-contas">O que precisa ser corrigido?</label>
          <textarea
            id="motivo-contas"
            rows={2}
            maxLength={300}
            value={motivo}
            onChange={e => setMotivo(e.target.value)}
            disabled={enviando}
          />
          <p className="nota-simples">Todos veem este texto no relatório.</p>
        </div>
      )}
      {erro && (
        <div role="alert" className="alerta-erro">
          {erro}
        </div>
      )}
      <div className="pilha-botoes">
        {recusando ? (
          <>
            <button
              type="button"
              className="botao botao-perigo"
              onClick={() => void responder(false)}
              disabled={enviando}
            >
              Enviar resposta
            </button>
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => setRecusando(false)}
              disabled={enviando}
            >
              Cancelar
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="botao botao-primario"
              onClick={() => void responder(true)}
              disabled={enviando}
            >
              Aprovar contas
            </button>
            {!minha && (
              <button
                type="button"
                className="botao botao-perigo"
                onClick={() => setRecusando(true)}
                disabled={enviando}
              >
                Não aprovar
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

export function Relatorio({
  eu,
  fechamento,
  sinalAtualizacao,
  aoSincronizarPendentes,
  aoResponder,
  aoVoltar,
}: Props) {
  const pedidaEm = fechamento.aprovacaoPedidaEm
  const { dados, erro, recarregar } = useDadosCasa(sinalAtualizacao, aoSincronizarPendentes)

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
        <p>Montando relatório...</p>
      </div>
    )
  }

  const r = montarRelatorio(dados)
  const nomes = new Map(dados.pessoas.map(p => [p.id, p.nome]))
  const nomesFamilia = new Map(dados.familias.map(f => [f.id, f.nome]))
  const { divisao } = r.aluguel
  const aluguelTotal = r.aluguel.totalCentavos

  return (
    <article className="relatorio pilha" aria-labelledby="titulo-relatorio">
      <div className="pilha-botoes nao-imprimir">
        <button type="button" className="botao botao-primario" onClick={() => window.print()}>
          <Icone nome="arquivo" />
          Salvar em PDF ou imprimir
        </button>
        <button type="button" className="botao botao-secundario" onClick={aoVoltar}>
          Voltar
        </button>
      </div>
      {erro && <AvisoDesatualizado />}

      <header>
        <h2 id="titulo-relatorio" className="titulo-tela">
          Relatório do Natal 2026
        </h2>
        <p className="nota-simples">
          Gerado em {formatarData(dataHojeIso())}. Nas tabelas, os valores estão em reais.
        </p>
      </header>

      {(r.comprasPendentes.qtd > 0 || r.aluguel.pendenteCentavos > 0) && (
        <div className="alerta-aviso" data-testid="relatorio-pendentes">
          Este relatório ainda não é o final. Aguardam aprovação e não entram na conta:{' '}
          {formatarReais(r.comprasPendentes.centavos)} em despesas e{' '}
          {formatarReais(r.aluguel.pendenteCentavos)} em aluguel.
        </div>
      )}

      <section className="cartao" data-testid="relatorio-aluguel">
        <h3 className="titulo-secao">1. Pagamento do aluguel</h3>
        <Linha rotulo="Valor total">
          {aluguelTotal === null ? 'Não informado' : formatarReais(aluguelTotal)}
        </Linha>
        <Linha rotulo="Já pago">{formatarReais(r.aluguel.pagoCentavos)}</Linha>
        {aluguelTotal !== null && (
          <Linha rotulo="Falta pagar">
            {formatarReais(Math.max(0, aluguelTotal - r.aluguel.pagoCentavos))}
          </Linha>
        )}
        {divisao && (
          <>
            <Linha rotulo="Cota por pagante">{formatarReais(divisao.cotaCentavos)}</Linha>
            <table aria-label="Aluguel por família">
              <thead>
                <tr>
                  <th scope="col">Família</th>
                  <th scope="col">Devido</th>
                  <th scope="col">Pago</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {divisao.familias.map(f => (
                  <tr key={f.familiaId}>
                    <th scope="row">{nomesFamilia.get(f.familiaId)}</th>
                    <td>{semCifrao(f.devidoCentavos)}</td>
                    <td>{semCifrao(f.pagoCentavos)}</td>
                    <td>
                      {f.faltaCentavos > 0
                        ? `Falta ${semCifrao(f.faltaCentavos)}`
                        : f.excedenteCentavos > 0
                          ? `Pagou ${semCifrao(f.excedenteCentavos)} a mais`
                          : 'Quitou'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="cartao" data-testid="relatorio-resumo">
        <h3 className="titulo-secao">2. Período, pessoas e total</h3>
        <Linha rotulo="Período do aluguel">
          {formatarData(DIAS_DA_CASA[0]!)} a {formatarData(DIAS_DA_CASA.at(-1)!)}
        </Linha>
        <Linha rotulo="Período das despesas">
          {r.periodo
            ? `${formatarData(r.periodo.inicio)} a ${formatarData(r.periodo.fim)}`
            : 'Sem despesas'}
        </Linha>
        <Linha rotulo="Pessoas na casa">{r.pessoas}</Linha>
        <Linha rotulo="Pagantes do aluguel">{r.pagantesAluguel}</Linha>
        <Linha rotulo="Pagantes das despesas">{r.pagantesDespesas}</Linha>
        {r.soDespesas.length > 0 && (
          <Linha rotulo="Paga só as despesas">{r.soDespesas.join(', ')}</Linha>
        )}
        <Linha rotulo="Despesas durante o aluguel">{formatarReais(r.naCasaCentavos)}</Linha>
        <Linha rotulo="Despesas em outros dias">
          {formatarReais(r.totalCentavos - r.naCasaCentavos)}
        </Linha>
        <Linha rotulo="Total das despesas, sem o aluguel">{formatarReais(r.totalCentavos)}</Linha>
      </section>

      <section className="cartao" data-testid="relatorio-dias">
        <h3 className="titulo-secao">3. Compras por dia</h3>
        <Linha rotulo="Com comprovante">
          {lancamentos(r.comComprovante.qtd)} · {formatarReais(r.comComprovante.centavos)}
        </Linha>
        <Linha rotulo="Sem comprovante">
          {lancamentos(r.semComprovante.qtd)} · {formatarReais(r.semComprovante.centavos)}
        </Linha>
        {r.dias.map(dia => (
          <section key={dia.data} className="relatorio-dia">
            <h4>
              <span>{formatarData(dia.data)}</span>
              <span>{formatarReais(dia.totalCentavos)}</span>
            </h4>
            {dia.compras.map(d => (
              <div key={d.id} className="relatorio-compra">
                <h5>
                  <span>{d.descricao}</span>
                  <span>{formatarReais(d.valorCentavos)}</span>
                </h5>
                <p className="nota-simples">
                  Comprado por {nomes.get(d.pagoPorId)} ·{' '}
                  {d.anexoPath
                    ? `Com comprovante (${ROTULO_TIPO_DOCUMENTO[d.tipoDocumento]})`
                    : 'Sem comprovante'}
                </p>
                {d.itens && (
                  <table aria-label={`Itens de ${d.descricao}`}>
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <th scope="col">Quant.</th>
                        <th scope="col">Valor unid.</th>
                        <th scope="col">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.itens.map((i, n) => (
                        <tr key={n}>
                          <td>{i.nome}</td>
                          <td>
                            {formatarQuantidade(i.quantidade)} {i.unidade}
                          </td>
                          <td>{semCifrao(i.unitarioCentavos)}</td>
                          <td>{semCifrao(i.totalCentavos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </section>
        ))}
        <p className="nota-simples">O total de cada item já considera os descontos da nota.</p>
      </section>

      <section className="cartao" data-testid="relatorio-individual">
        <h3 className="titulo-secao">4. Cota e saldo por participante</h3>
        {r.cota && (
          <Linha rotulo="Cota das despesas por participante">
            {formatarReais(r.cota.menor)}
            {r.cota.maior > r.cota.menor && ` a ${formatarReais(r.cota.maior)}`}
          </Linha>
        )}
        <table aria-label="Saldo por participante">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Custo</th>
              <th scope="col">Pago</th>
              <th scope="col">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {r.individual.map(l => (
              <tr key={l.pessoa.id}>
                <th scope="row">
                  {l.pessoa.nome}
                  <small>{l.familia}</small>
                </th>
                <td>{semCifrao(l.cotaCentavos)}</td>
                <td>{semCifrao(l.rateavelPagoCentavos)}</td>
                <td>
                  <Saldo centavos={l.parcialCentavos} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="nota-simples">
          Só despesas, sem o aluguel. A diferença de um centavo entre cotas fecha o total.
        </p>
      </section>

      {r.rateio && (
        <section className="cartao" data-testid="relatorio-familias">
          <h3 className="titulo-secao">5. Saldo por família</h3>
          <table aria-label="Saldo por família">
            <thead>
              <tr>
                <th scope="col">Família</th>
                <th scope="col">Custo</th>
                <th scope="col">Pago</th>
                <th scope="col">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {r.rateio.familias.map(f => (
                <tr key={f.familiaId}>
                  <th scope="row">{nomesFamilia.get(f.familiaId)}</th>
                  <td>{semCifrao(f.custoCentavos)}</td>
                  <td>{semCifrao(f.pagoCentavos)}</td>
                  <td>
                    <Saldo centavos={f.saldoCentavos} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="cartao" data-testid="relatorio-acordo">
        <h3 className="titulo-secao">6. Aprovação das contas</h3>
        <p className="nota-simples">
          {pedidaEm
            ? `Aprovação pedida em ${formatarDataHora(pedidaEm)}. Horários de Brasília.`
            : 'A aprovação das contas ainda não foi pedida.'}
        </p>
        <table aria-label="Aprovação das contas">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            {dados.pessoas
              .filter(p => p.pagante)
              .map(p => {
                const a = fechamento.assinaturas.find(x => x.pessoaId === p.id)
                return (
                  <tr key={p.id}>
                    <th scope="row">{p.nome}</th>
                    <td className={a && (a.aprovou ? 'texto-aprovada' : 'texto-recusada')}>
                      {!a
                        ? 'Aguardando resposta'
                        : a.aprovou
                          ? `Aprovado. Assinado eletronicamente em ${formatarDataHora(a.respondidaEm)}`
                          : `Não aprovado em ${formatarDataHora(a.respondidaEm)}. Motivo: ${a.motivo}`}
                    </td>
                  </tr>
                )
              })}
          </tbody>
        </table>
      </section>

      {pedidaEm && eu.pagante && !erro && (
        <ResponderContas
          rodada={pedidaEm}
          minha={fechamento.assinaturas.find(a => a.pessoaId === eu.id)}
          aoResponder={aoResponder}
        />
      )}
    </article>
  )
}
