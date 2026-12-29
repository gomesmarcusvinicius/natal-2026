import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { calcularAluguel, pagaAluguel, ratearDespesas, type AluguelFamilia } from '../aluguel.ts'
import {
  listarDespesas,
  listarFamilias,
  listarPessoas,
  obterConfiguracao,
  type Despesa,
  type Familia,
  type Pessoa,
} from '../dados.ts'
import { dadosCasaEmMemoria, filtrarFamiliasComPessoas } from '../dadosCasa.ts'
import { formatarReais } from '../formato.ts'
import { AvisoDesatualizado, Icone } from '../Icone.tsx'
import { useTelaLarga } from '../telaLarga.ts'

type Props = {
  sinalAtualizacao: number
  aoSincronizarPendentes: (qtd: number) => void
}

type DadosRateio = {
  familias: Familia[]
  pessoas: Pessoa[]
  despesas: Despesa[]
  aluguelTotalCentavos: number | null
}

function textoSaldoFamilia(saldoCentavos: number): string {
  if (saldoCentavos > 0) return `${formatarReais(saldoCentavos)} a receber`
  if (saldoCentavos < 0) return `${formatarReais(-saldoCentavos)} a pagar`
  return 'Quite'
}

function classeSaldo(saldoCentavos: number): string {
  return saldoCentavos < 0 ? 'texto-recusada' : saldoCentavos > 0 ? 'texto-aprovada' : ''
}

function SeloSituacaoAluguel({ fam }: { fam: AluguelFamilia }) {
  return (
    <div className="celula-situacao-aluguel">
      {fam.quitou ? (
        <span className="selo-situacao selo-aprovada">
          <Icone nome="aprovar" />
          <span>Quitou</span>
        </span>
      ) : (
        <span className="selo-situacao selo-pendente">
          <Icone nome="pendente" />
          <span>Falta {formatarReais(fam.faltaCentavos)}</span>
        </span>
      )}
      {fam.excedenteCentavos > 0 && (
        <span className="texto-aprovada">
          Pagou {formatarReais(fam.excedenteCentavos)} a mais
        </span>
      )}
      {fam.pendenteCentavos > 0 && (
        <span className="texto-pendente">
          {formatarReais(fam.pendenteCentavos)} aguardando aprovação
        </span>
      )}
    </div>
  )
}

export function Rateio({ sinalAtualizacao, aoSincronizarPendentes }: Props) {
  const [dados, setDados] = useState<DadosRateio | null>(dadosCasaEmMemoria)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const larga = useTelaLarga()
  const pedidoRef = useRef(0)
  const sinalAnteriorRef = useRef(sinalAtualizacao)

  const carregar = useCallback(
    async (mostrarCarregando: boolean) => {
      const pedido = ++pedidoRef.current
      if (mostrarCarregando) {
        setCarregando(true)
      }
      setErro(null)
      try {
        const [todasFamilias, pessoas, despesas, config] = await Promise.all([
          listarFamilias(),
          listarPessoas(),
          listarDespesas(),
          obterConfiguracao(),
        ])
        if (pedidoRef.current !== pedido) return
        const familias = filtrarFamiliasComPessoas(todasFamilias, pessoas)
        setDados({
          familias,
          pessoas,
          despesas,
          aluguelTotalCentavos: config.aluguelTotalCentavos,
        })
        aoSincronizarPendentes(despesas.filter(d => d.situacao === 'pendente').length)
      } catch (falha) {
        if (pedidoRef.current !== pedido) return
        if (mostrarCarregando) {
          setErro(
            falha instanceof Error ? falha.message : 'Não foi possível carregar o rateio.',
          )
        }
      } finally {
        if (pedidoRef.current === pedido && mostrarCarregando) {
          setCarregando(false)
        }
      }
    },
    [aoSincronizarPendentes],
  )

  useEffect(() => {
    void carregar(true)
  }, [carregar])

  useEffect(() => {
    if (sinalAnteriorRef.current === sinalAtualizacao) return
    sinalAnteriorRef.current = sinalAtualizacao
    void carregar(dados === null && erro !== null)
  }, [sinalAtualizacao, carregar, dados, erro])

  const mapaFamilias = useMemo(
    () => new Map((dados?.familias ?? []).map(f => [f.id, f.nome])),
    [dados?.familias],
  )

  const mapaPessoas = useMemo(
    () => new Map((dados?.pessoas ?? []).map(p => [p.id, p])),
    [dados?.pessoas],
  )

  if (carregando && !dados) {
    return (
      <div className="caixa-estado" role="status">
        <p>Carregando rateio...</p>
      </div>
    )
  }

  if (erro && !dados) {
    return (
      <div className="caixa-estado">
        <div role="alert" className="alerta-erro">
          {erro}
        </div>
        <button
          type="button"
          className="botao botao-primario"
          onClick={() => void carregar(true)}
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  if (!dados) return null

  const aprovadasSemAluguel = dados.despesas.filter(
    d => d.situacao === 'aprovada' && d.categoria !== 'aluguel',
  )
  const totalPendenteCentavos = dados.despesas
    .filter(d => d.situacao === 'pendente' && d.categoria !== 'aluguel')
    .reduce((soma, d) => soma + d.valorCentavos, 0)

  const totalPagantes = dados.pessoas.filter(pagaAluguel).length
  const aluguel = calcularAluguel(
    dados.aluguelTotalCentavos,
    dados.familias,
    dados.pessoas,
    dados.despesas,
  )
  const rateio = ratearDespesas(dados.familias, dados.pessoas, dados.despesas)

  const pessoasProprias = dados.pessoas.filter(p => p.participaDasProprias)

  return (
    <section className="pilha" aria-labelledby="titulo-rateio">
      <h2 id="titulo-rateio" className="titulo-tela">
        Rateio
      </h2>
      {erro && <AvisoDesatualizado />}

      <div className="pilha" data-testid="secao-aluguel">
        <h3 id="titulo-aluguel-familias" className="titulo-secao" style={{ marginBottom: 0 }}>
          Aluguel por família
        </h3>
        {!dados.aluguelTotalCentavos ? (
          <div className="cartao">
            <p className="nota-simples">
              O administrador precisa informar o valor total do aluguel na tela Início.
            </p>
          </div>
        ) : aluguel === null ? (
          <div className="cartao">
            <p className="nota-simples">
              Cadastre quem divide as despesas para calcular as cotas do aluguel.
            </p>
          </div>
        ) : (
          <>
            <div className="cartao">
              <div className="grade-detalhe">
                <div className="linha-detalhe">
                  <span className="rotulo-detalhe">Valor total do aluguel</span>
                  <span className="valor-detalhe">
                    {formatarReais(dados.aluguelTotalCentavos)}
                  </span>
                </div>
                <div className="linha-detalhe">
                  <span className="rotulo-detalhe">Pagantes</span>
                  <span className="valor-detalhe">{totalPagantes}</span>
                </div>
                <div className="linha-detalhe">
                  <span className="rotulo-detalhe">Cota por pessoa</span>
                  <span className="valor-detalhe">{formatarReais(aluguel.cotaCentavos)}</span>
                </div>
              </div>
            </div>

            {larga ? (
              <div className="cartao">
                <table aria-labelledby="titulo-aluguel-familias">
                  <thead>
                    <tr>
                      <th scope="col">Família</th>
                      <th scope="col">Pagantes</th>
                      <th scope="col">Devido</th>
                      <th scope="col">Já pagou</th>
                      <th scope="col">Falta</th>
                      <th scope="col">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aluguel.familias.map(fam => (
                      <tr key={fam.familiaId}>
                        <th scope="row">{mapaFamilias.get(fam.familiaId) ?? fam.familiaId}</th>
                        <td>{fam.pagantes}</td>
                        <td>{formatarReais(fam.devidoCentavos)}</td>
                        <td>{formatarReais(fam.pagoCentavos)}</td>
                        <td>{formatarReais(fam.faltaCentavos)}</td>
                        <td>
                          <SeloSituacaoAluguel fam={fam} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              aluguel.familias.map(fam => (
                <div key={fam.familiaId} className="cartao pilha" data-testid="familia-aluguel">
                  <div className="item-linha-topo">
                    <h4 className="titulo-secao" style={{ margin: 0 }}>
                      {mapaFamilias.get(fam.familiaId) ?? fam.familiaId}
                    </h4>
                    <SeloSituacaoAluguel fam={fam} />
                  </div>
                  <div className="grade-detalhe" style={{ margin: 0 }}>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Pagantes</span>
                      <span className="valor-detalhe">{fam.pagantes}</span>
                    </div>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Valor devido</span>
                      <span className="valor-detalhe">{formatarReais(fam.devidoCentavos)}</span>
                    </div>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Já pagou</span>
                      <span className="valor-detalhe">{formatarReais(fam.pagoCentavos)}</span>
                    </div>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Falta</span>
                      <span className="valor-detalhe">{formatarReais(fam.faltaCentavos)}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>

      {totalPendenteCentavos > 0 && (
        <div className="alerta-aviso" data-testid="aviso-pendente">
          Há {formatarReais(totalPendenteCentavos)} em despesas pendentes de aprovação, sem o
          aluguel. Esse valor ainda não entra na conta abaixo.
        </div>
      )}

      {rateio === null ? (
        <div className="alerta-aviso" role="status">
          Não há pagantes cadastrados para calcular o rateio.
        </div>
      ) : (
        <>
          {aprovadasSemAluguel.length === 0 && (
            <div className="caixa-estado">
              <p>Nenhuma despesa aprovada no rateio, sem o aluguel, até o momento.</p>
            </div>
          )}

          <div className="cartao">
            <div className="linha-detalhe" style={{ borderBottom: 0, paddingBottom: 0 }}>
              <span className="rotulo-detalhe">Total aprovado no rateio, sem o aluguel</span>
              <span className="valor-grande">{formatarReais(rateio.totalCentavos)}</span>
            </div>
          </div>

          <div className="cartao pilha" data-testid="secao-transferencias">
            <h3 className="titulo-secao" style={{ marginBottom: 0 }}>
              Acerto sugerido
            </h3>
            {rateio.transferencias.length === 0 ? (
              <p style={{ margin: 0 }}>Nenhuma transferência necessária. Está tudo quite.</p>
            ) : (
              <ul className="lista-frases">
                {rateio.transferencias.map(t => {
                  const de = mapaFamilias.get(t.deFamiliaId) ?? t.deFamiliaId
                  const para = mapaFamilias.get(t.paraFamiliaId) ?? t.paraFamiliaId
                  return (
                    <li key={`${t.deFamiliaId}-${t.paraFamiliaId}`}>
                      {de} paga {formatarReais(t.valorCentavos)} para {para}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="pilha" data-testid="secao-familias">
            <h3 id="titulo-familias" className="titulo-secao" style={{ marginBottom: 0 }}>
              Por família
            </h3>
            {larga ? (
              <div className="cartao">
                <table aria-labelledby="titulo-familias">
                  <thead>
                    <tr>
                      <th scope="col">Família</th>
                      <th scope="col">Pagantes</th>
                      <th scope="col">Custo</th>
                      <th scope="col">Pago</th>
                      <th scope="col">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rateio.familias.map(fam => (
                      <tr key={fam.familiaId}>
                        <th scope="row">{mapaFamilias.get(fam.familiaId) ?? fam.familiaId}</th>
                        <td>{fam.pagantes}</td>
                        <td>{formatarReais(fam.custoCentavos)}</td>
                        <td>{formatarReais(fam.pagoCentavos)}</td>
                        <td className={classeSaldo(fam.saldoCentavos)}>
                          {textoSaldoFamilia(fam.saldoCentavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              rateio.familias.map(fam => (
                <div key={fam.familiaId} className="cartao" data-testid="familia-rateio">
                  <h4 className="titulo-secao" style={{ marginBottom: 10 }}>
                    {mapaFamilias.get(fam.familiaId) ?? fam.familiaId}
                  </h4>
                  <div className="grade-detalhe" style={{ margin: 0 }}>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Pagantes</span>
                      <span className="valor-detalhe">{fam.pagantes}</span>
                    </div>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Custo</span>
                      <span className="valor-detalhe">{formatarReais(fam.custoCentavos)}</span>
                    </div>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Pago</span>
                      <span className="valor-detalhe">{formatarReais(fam.pagoCentavos)}</span>
                    </div>
                    <div className="linha-detalhe">
                      <span className="rotulo-detalhe">Saldo</span>
                      <span className={`valor-detalhe ${classeSaldo(fam.saldoCentavos)}`}>
                        {textoSaldoFamilia(fam.saldoCentavos)}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="cartao pilha" data-testid="secao-cotas">
            <h3 className="titulo-secao" style={{ marginBottom: 0 }}>
              Cota por participante
            </h3>
            <div className="grade-detalhe" style={{ margin: 0 }}>
              {rateio.cotas.map(c => (
                <div key={c.pessoaId} className="linha-detalhe">
                  <span className="rotulo-detalhe">
                    {mapaPessoas.get(c.pessoaId)?.nome ?? c.pessoaId}
                  </span>
                  <span className="valor-detalhe">{formatarReais(c.valorCentavos)}</span>
                </div>
              ))}
            </div>
            <p className="nota-simples">
              Quando a divisão não dá exata, alguém pode ficar com um centavo a mais para fechar o
              total.
            </p>
            {pessoasProprias.map(p => (
              <p key={p.id} className="nota-simples">
                {p.nome} participa só das próprias despesas e divide apenas as despesas que lançou.
              </p>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
