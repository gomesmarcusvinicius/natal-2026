import type { ReactNode } from 'react'
import { ROTULO_TIPO_DOCUMENTO } from '../dados.ts'
import { useDadosCasa } from '../dadosCasa.ts'
import { formatarData, formatarReais } from '../formato.ts'
import { AvisoDesatualizado, Icone } from '../Icone.tsx'
import { formatarQuantidade } from '../itens.ts'
import { DIAS_DA_CASA } from '../painel.ts'
import { montarRelatorio } from '../relatorio.ts'
import { dataHojeIso } from './Lancar.tsx'

type Props = {
  sinalAtualizacao: number
  aoSincronizarPendentes: (qtd: number) => void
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

export function Relatorio({ sinalAtualizacao, aoSincronizarPendentes, aoVoltar }: Props) {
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
          {r.rateio.transferencias.length > 0 && (
            <>
              <h4>Quem paga para quem</h4>
              <ul className="lista-frases">
                {r.rateio.transferencias.map(t => (
                  <li key={`${t.deFamiliaId}-${t.paraFamiliaId}`}>
                    {nomesFamilia.get(t.deFamiliaId)} paga {formatarReais(t.valorCentavos)} para{' '}
                    {nomesFamilia.get(t.paraFamiliaId)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="cartao" data-testid="relatorio-acordo">
        <h3 className="titulo-secao">6. De acordo</h3>
        <p>Li os gastos acima e estou de acordo com os valores.</p>
        <table aria-label="De acordo">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Assinatura e data</th>
            </tr>
          </thead>
          <tbody>
            {dados.pessoas
              .filter(p => p.pagante)
              .map(p => (
                <tr key={p.id}>
                  <th scope="row">{p.nome}</th>
                  <td />
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </article>
  )
}
