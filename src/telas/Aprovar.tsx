import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  aprovarDespesa,
  dadosEmMemoria,
  listarDespesas,
  listarPessoas,
  pedirAprovacaoContas,
  recusarDespesa,
  salvarLancamentosAbertos,
  ROTULO_SITUACAO,
  ROTULO_TIPO_DOCUMENTO,
  type Despesa,
  type Fechamento,
  type Pessoa,
} from '../dados.ts'
import { saoParecidas } from '../duplicidade.ts'
import { formatarData, formatarDataHora, formatarReais } from '../formato.ts'
import { AvisoDesatualizado } from '../Icone.tsx'
import { ItensDaNota } from '../EditorItens.tsx'
import { rotuloCategorias } from '../itens.ts'
import { Comprovante } from './Comprovante.tsx'

type Props = {
  eu: Pessoa
  pessoas: Pessoa[]
  sinalAtualizacao: number
  fechamento: Fechamento
  aoMudarFechamento: () => Promise<void>
  aoGerarRelatorio: () => void
  aoSincronizarPendentes: (qtd: number) => void
}

function compararMaisAntigaPrimeiro(a: Despesa, b: Despesa): number {
  if (a.criadaEm !== b.criadaEm) return a.criadaEm < b.criadaEm ? -1 : 1
  if (a.data !== b.data) return a.data < b.data ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export function Aprovar({
  eu,
  pessoas,
  sinalAtualizacao,
  fechamento,
  aoMudarFechamento,
  aoGerarRelatorio,
  aoSincronizarPendentes,
}: Props) {
  const { lancamentosAbertos, aprovacaoPedidaEm, assinaturas } = fechamento
  const [mudandoFechamento, setMudandoFechamento] = useState(false)
  const [erroFechamento, setErroFechamento] = useState<string | null>(null)
  const [despesas, setDespesas] = useState<Despesa[]>(() => dadosEmMemoria().despesas ?? [])
  const [pessoasLista, setPessoasLista] = useState<Pessoa[]>(pessoas)
  const [carregado, setCarregado] = useState(() => dadosEmMemoria().despesas !== undefined)
  const [carregando, setCarregando] = useState(true)
  const [erroLista, setErroLista] = useState<string | null>(null)

  const [recusandoId, setRecusandoId] = useState<string | null>(null)
  const [motivosPorId, setMotivosPorId] = useState<Record<string, string>>({})
  const [errosMotivoPorId, setErrosMotivoPorId] = useState<Record<string, string>>({})
  const [decidindoId, setDecidindoId] = useState<string | null>(null)
  const [caminhoComprovante, setCaminhoComprovante] = useState<string | null>(null)
  const [erroCard, setErroCard] = useState<{ id: string; mensagem: string } | null>(null)
  const [avisoTopo, setAvisoTopo] = useState<string | null>(null)

  const pedidoRef = useRef(0)
  const sinalAnteriorRef = useRef(sinalAtualizacao)
  const decidindoRef = useRef(false)

  useEffect(() => {
    setPessoasLista(pessoas)
  }, [pessoas])

  useLayoutEffect(() => {
    if (avisoTopo) {
      window.scrollTo(0, 0)
    }
  }, [avisoTopo])

  const carregarFila = useCallback(
    async (mostrarCarregando: boolean) => {
      const pedido = ++pedidoRef.current
      if (mostrarCarregando) {
        setCarregando(true)
      }
      setErroLista(null)
      try {
        const [listaDespesas, listaPessoas] = await Promise.all([
          listarDespesas(),
          listarPessoas(),
        ])
        if (pedidoRef.current !== pedido) return
        setDespesas(listaDespesas)
        setPessoasLista(listaPessoas)
        setCarregado(true)
        aoSincronizarPendentes(listaDespesas.filter(d => d.situacao === 'pendente').length)
      } catch (falha) {
        if (pedidoRef.current !== pedido) return
        if (mostrarCarregando) {
          setErroLista(
            falha instanceof Error
              ? falha.message
              : 'Não foi possível carregar as despesas pendentes.',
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
    if (!eu.admin) return
    void carregarFila(true)
  }, [eu.admin, carregarFila])

  useEffect(() => {
    if (!eu.admin) return
    if (sinalAnteriorRef.current === sinalAtualizacao) return
    sinalAnteriorRef.current = sinalAtualizacao
    void carregarFila(!carregado && erroLista !== null)
  }, [eu.admin, sinalAtualizacao, carregarFila, carregado, erroLista])

  const mapaNomes = useMemo(
    () => new Map(pessoasLista.map(p => [p.id, p.nome])),
    [pessoasLista],
  )

  const pendentes = useMemo(
    () => despesas.filter(d => d.situacao === 'pendente').sort(compararMaisAntigaPrimeiro),
    [despesas],
  )

  const naoRecusadas = useMemo(
    () => despesas.filter(d => d.situacao !== 'recusada'),
    [despesas],
  )

  if (!eu.admin) return null

  async function mudarFechamento(acao: () => Promise<void>) {
    setMudandoFechamento(true)
    setErroFechamento(null)
    try {
      await acao()
      await aoMudarFechamento()
    } catch (falha) {
      setErroFechamento(
        falha instanceof Error ? falha.message : 'Não foi possível concluir. Tente novamente.',
      )
    } finally {
      setMudandoFechamento(false)
    }
  }

  function limparErroMotivo(id: string) {
    setErrosMotivoPorId(atual => {
      if (!atual[id]) return atual
      const copia = { ...atual }
      delete copia[id]
      return copia
    })
  }

  function verComprovante(d: Despesa) {
    if (!d.anexoPath || decidindoRef.current) return
    setErroCard(null)
    setCaminhoComprovante(d.anexoPath)
  }

  async function decidirAprovacao(d: Despesa) {
    if (decidindoRef.current) return
    decidindoRef.current = true
    setDecidindoId(d.id)
    setErroCard(null)
    setAvisoTopo(null)
    try {
      const resultado = await aprovarDespesa(d.id, d.atualizadaEm)
      if (resultado.mudou) {
        setAvisoTopo(
          'Esta despesa mudou (foi alterada ou removida) enquanto você analisava. Confira a fila atualizada.',
        )
        setRecusandoId(atual => (atual === d.id ? null : atual))
        limparErroMotivo(d.id)
        await carregarFila(false)
        return
      }
      // Uma lista pedida antes da decisão não pode desfazer o que mudou na tela.
      pedidoRef.current++
      setDespesas(atual => {
        const novaLista = atual.map(item => (item.id === d.id ? resultado.despesa : item))
        aoSincronizarPendentes(novaLista.filter(item => item.situacao === 'pendente').length)
        return novaLista
      })
      setRecusandoId(atual => (atual === d.id ? null : atual))
      limparErroMotivo(d.id)
    } catch (falha) {
      setErroCard({
        id: d.id,
        mensagem: falha instanceof Error ? falha.message : 'Não foi possível aprovar a despesa.',
      })
    } finally {
      decidindoRef.current = false
      setDecidindoId(null)
    }
  }

  async function decidirRecusa(d: Despesa) {
    if (decidindoRef.current) return
    const motivo = (motivosPorId[d.id] ?? '').trim()
    const idCampoMotivo = `motivo-recusa-${d.id}`
    if (!motivo) {
      const msg = 'Informe o motivo da recusa.'
      setErroCard({ id: d.id, mensagem: msg })
      setErrosMotivoPorId(atual => ({ ...atual, [d.id]: msg }))
      document.getElementById(idCampoMotivo)?.focus()
      return
    }

    limparErroMotivo(d.id)
    decidindoRef.current = true
    setDecidindoId(d.id)
    setErroCard(null)
    setAvisoTopo(null)
    try {
      const resultado = await recusarDespesa(d.id, d.atualizadaEm, motivo, 'pendente')
      if (resultado.mudou) {
        setAvisoTopo(
          'Esta despesa mudou (foi alterada ou removida) enquanto você analisava. Confira a fila atualizada.',
        )
        setRecusandoId(atual => (atual === d.id ? null : atual))
        await carregarFila(false)
        return
      }
      // Uma lista pedida antes da decisão não pode desfazer o que mudou na tela.
      pedidoRef.current++
      setDespesas(atual => {
        const novaLista = atual.map(item => (item.id === d.id ? resultado.despesa : item))
        aoSincronizarPendentes(novaLista.filter(item => item.situacao === 'pendente').length)
        return novaLista
      })
      setMotivosPorId(atual => {
        const copia = { ...atual }
        delete copia[d.id]
        return copia
      })
      setRecusandoId(null)
    } catch (falha) {
      setErroCard({
        id: d.id,
        mensagem: falha instanceof Error ? falha.message : 'Não foi possível recusar a despesa.',
      })
    } finally {
      decidindoRef.current = false
      setDecidindoId(null)
    }
  }

  if (carregando && !carregado) {
    return (
      <div className="caixa-estado" role="status">
        <p>Carregando fila de aprovação...</p>
      </div>
    )
  }

  if (erroLista && !carregado) {
    return (
      <div className="caixa-estado">
        <div role="alert" className="alerta-erro">
          {erroLista}
        </div>
        <button
          type="button"
          className="botao botao-primario"
          onClick={() => void carregarFila(true)}
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  const travado = decidindoId !== null

  return (
    <section className="pilha" aria-labelledby="titulo-aprovar">
      <h2 id="titulo-aprovar" className="titulo-tela">
        Aprovar despesas
      </h2>
      {erroLista && <AvisoDesatualizado />}

      {avisoTopo && (
        <div role="alert" className="alerta-aviso">
          {avisoTopo}
        </div>
      )}

      <div className="cartao pilha" data-testid="fechamento">
        <h3 className="titulo-secao" style={{ margin: 0 }}>
          Fechamento
        </h3>
        <p className="nota-simples">
          {lancamentosAbertos
            ? 'Lançamentos abertos: todos podem lançar despesas.'
            : 'Lançamentos interrompidos: só você pode lançar despesas.'}
        </p>
        <p className="nota-simples">
          {aprovacaoPedidaEm
            ? `Aprovação das contas pedida em ${formatarDataHora(aprovacaoPedidaEm)}: ${
                assinaturas.filter(a => a.aprovou).length
              } de ${pessoasLista.filter(p => p.pagante).length} aprovaram e ${
                assinaturas.filter(a => !a.aprovou).length
              } não aprovaram. Se uma conta aprovada mudar, as assinaturas são canceladas.`
            : pendentes.length > 0
              ? 'Para pedir a aprovação das contas, primeiro aprove ou recuse as despesas pendentes.'
              : 'Ao pedir a aprovação das contas, todos os pagantes recebem um aviso no app e os lançamentos são interrompidos.'}
        </p>
        {erroFechamento && (
          <div role="alert" className="alerta-erro">
            {erroFechamento}
          </div>
        )}
        <div className="pilha-botoes">
          <button
            type="button"
            className="botao botao-secundario"
            onClick={() =>
              void mudarFechamento(() => salvarLancamentosAbertos(!lancamentosAbertos))
            }
            disabled={mudandoFechamento}
          >
            {lancamentosAbertos ? 'Interromper lançamentos' : 'Liberar lançamentos'}
          </button>
          {!aprovacaoPedidaEm && (
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => void mudarFechamento(pedirAprovacaoContas)}
              disabled={mudandoFechamento || pendentes.length > 0}
            >
              Pedir aprovação das contas
            </button>
          )}
          <button type="button" className="botao botao-secundario" onClick={aoGerarRelatorio}>
            Gerar relatório
          </button>
        </div>
      </div>

      {pendentes.length === 0 ? (
        <div className="caixa-estado">
          <p>Nenhuma despesa pendente de aprovação.</p>
        </div>
      ) : (
        <div className="grade-aprovar">
          {pendentes.map(d => {
            const parecidas = naoRecusadas.filter(
              outra => outra.id !== d.id && saoParecidas(d, outra),
            )
            const estaRecusando = recusandoId === d.id
            const motivoTexto = motivosPorId[d.id] ?? ''
            const idCampoMotivo = `motivo-recusa-${d.id}`
            const idErroMotivo = `erro-${idCampoMotivo}`
            const erroMotivo = errosMotivoPorId[d.id]

            return (
              <article
                key={d.id}
                className="cartao pilha"
                data-testid="item-aprovar"
              >
                <div className="item-linha-topo">
                  <h3 className="titulo-secao" style={{ margin: 0 }}>
                    {d.descricao}
                  </h3>
                  <span className="item-valor">{formatarReais(d.valorCentavos)}</span>
                </div>

                <div className="grade-detalhe" style={{ margin: 0 }}>
                  <div className="linha-detalhe">
                    <span className="rotulo-detalhe">Data</span>
                    <span className="valor-detalhe">{formatarData(d.data)}</span>
                  </div>
                  <div className="linha-detalhe">
                    <span className="rotulo-detalhe">Categoria</span>
                    <span className="valor-detalhe">{rotuloCategorias(d)}</span>
                  </div>
                  <div className="linha-detalhe">
                    <span className="rotulo-detalhe">Tipo de documento</span>
                    <span className="valor-detalhe">
                      {ROTULO_TIPO_DOCUMENTO[d.tipoDocumento]}
                    </span>
                  </div>
                  <div className="linha-detalhe">
                    <span className="rotulo-detalhe">Quem pagou</span>
                    <span className="valor-detalhe">
                      {mapaNomes.get(d.pagoPorId) ?? 'Desconhecido'}
                    </span>
                  </div>
                  <div className="linha-detalhe">
                    <span className="rotulo-detalhe">Quem lançou</span>
                    <span className="valor-detalhe">
                      {mapaNomes.get(d.autorId) ?? 'Desconhecido'}
                    </span>
                  </div>
                </div>

                {d.itens && <ItensDaNota itens={d.itens} />}

                {parecidas.length > 0 && (
                  <div className="alerta-aviso pilha">
                    <div>Atenção: já existe outra despesa parecida:</div>
                    {parecidas.map(outra => (
                      <div key={outra.id} className="item-parecida">
                        <strong>{outra.descricao}</strong>
                        <span>
                          {formatarReais(outra.valorCentavos)} em {formatarData(outra.data)} (
                          {ROTULO_SITUACAO[outra.situacao]})
                        </span>
                        <span>
                          Lançado por: {mapaNomes.get(outra.autorId) ?? 'Desconhecido'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {d.anexoPath && (
                  <button
                    type="button"
                    className="botao botao-secundario"
                    onClick={() => verComprovante(d)}
                    disabled={travado}
                  >
                    Ver comprovante
                  </button>
                )}

                {erroCard?.id === d.id && (
                  <div role="alert" className="alerta-erro">
                    {erroCard.mensagem}
                  </div>
                )}

                {!estaRecusando ? (
                  <div className="pilha-botoes">
                    <button
                      type="button"
                      className="botao botao-primario"
                      onClick={() => void decidirAprovacao(d)}
                      disabled={travado}
                    >
                      {decidindoId === d.id ? 'Aprovando...' : 'Aprovar'}
                    </button>
                    <button
                      type="button"
                      className="botao botao-perigo"
                      onClick={() => {
                        setErroCard(null)
                        limparErroMotivo(d.id)
                        setRecusandoId(d.id)
                      }}
                      disabled={travado}
                    >
                      Recusar
                    </button>
                  </div>
                ) : (
                  <div className="pilha">
                    <div className="campo">
                      <label htmlFor={idCampoMotivo}>Motivo da recusa</label>
                      <textarea
                        id={idCampoMotivo}
                        rows={2}
                        value={motivoTexto}
                        aria-invalid={erroMotivo ? 'true' : undefined}
                        aria-describedby={erroMotivo ? idErroMotivo : undefined}
                        onChange={e => {
                          const novo = e.target.value
                          setMotivosPorId(atual => ({ ...atual, [d.id]: novo }))
                          if (novo.trim()) {
                            limparErroMotivo(d.id)
                          }
                        }}
                        disabled={travado}
                      />
                      {erroMotivo && (
                        <span id={idErroMotivo} className="erro-campo">
                          {erroMotivo}
                        </span>
                      )}
                    </div>
                    <div className="pilha-botoes">
                      <button
                        type="button"
                        className="botao botao-perigo"
                        onClick={() => void decidirRecusa(d)}
                        disabled={travado}
                      >
                        {decidindoId === d.id ? 'Recusando...' : 'Confirmar recusa'}
                      </button>
                      <button
                        type="button"
                        className="botao botao-secundario"
                        onClick={() => {
                          setRecusandoId(null)
                          setErroCard(null)
                          limparErroMotivo(d.id)
                        }}
                        disabled={travado}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {caminhoComprovante && (
        <Comprovante
          caminho={caminhoComprovante}
          aoFechar={() => setCaminhoComprovante(null)}
        />
      )}
    </section>
  )
}
