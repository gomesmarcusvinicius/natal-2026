import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  apagarComprovante,
  atualizarDespesa,
  CATEGORIAS,
  criarUrlComprovante,
  excluirDespesa,
  enviarComprovante,
  listarDespesas,
  listarDespesasAtivas,
  ROTULO_CATEGORIA,
  ROTULO_SITUACAO,
  ROTULO_TIPO_DOCUMENTO,
  type Categoria,
  type Despesa,
  type Pessoa,
  type Situacao,
  type TipoDocumento,
} from '../dados.ts'
import { saoParecidas } from '../duplicidade.ts'
import { formatarData, formatarReais, lerReais } from '../formato.ts'
import { useTelaLarga } from '../telaLarga.ts'
import { avisoParaData, ordenarPessoasParaPagador, prepararArquivoComprovante } from './Lancar.tsx'

type Filtro = 'todas' | Situacao

type Props = {
  authId: string
  eu: Pessoa
  pessoas: Pessoa[]
  versaoLista?: number
  aoSincronizarPendentes?: (qtd: number) => void
}

export async function abrirComprovanteEmNovaAba(caminho: string): Promise<void> {
  const novaAba = window.open('', '_blank')
  try {
    const url = await criarUrlComprovante(caminho)
    if (novaAba) {
      novaAba.opener = null
      novaAba.location.href = url
    } else {
      window.location.assign(url)
    }
  } catch (falha) {
    novaAba?.close()
    throw falha
  }
}

function iconeSituacao(situacao: Situacao): string {
  if (situacao === 'aprovada') return '✓'
  if (situacao === 'recusada') return '✕'
  return '•'
}

export function Despesas({ authId, eu, pessoas, versaoLista = 0, aoSincronizarPendentes }: Props) {
  const [despesas, setDespesas] = useState<Despesa[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todas')

  const [selecionadaId, setSelecionadaId] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false)

  const [carregandoUrl, setCarregandoUrl] = useState(false)
  const [erroUrl, setErroUrl] = useState<string | null>(null)

  const [ocupadoAcao, setOcupadoAcao] = useState(false)
  const [erroAcao, setErroAcao] = useState<string | null>(null)

  // Campos de edição
  const [valor, setValor] = useState('')
  const [data, setData] = useState('')
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState<Categoria | ''>('')
  const [pagoPorId, setPagoPorId] = useState(eu.id)
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento | ''>('sem_comprovante')
  const [arquivoEdicaoNovo, setArquivoEdicaoNovo] = useState<File | null>(null)
  const [parecidas, setParecidas] = useState<Despesa[]>([])

  const larga = useTelaLarga()
  const refTrocaDireta = useRef<HTMLInputElement>(null)
  const refTrocaEdicao = useRef<HTMLInputElement>(null)
  const salvandoEdicaoRef = useRef(false)
  const pedidoListaRef = useRef(0)
  const versaoAnteriorRef = useRef(versaoLista)

  const mapaNomes = useMemo(() => new Map(pessoas.map(p => [p.id, p.nome])), [pessoas])
  const opcoesPessoas = useMemo(() => ordenarPessoasParaPagador(pessoas, eu.id), [pessoas, eu.id])

  const carregarLista = useCallback(async () => {
    const pedido = ++pedidoListaRef.current
    setCarregando(true)
    setErroLista(null)
    try {
      const lista = await listarDespesas()
      if (pedidoListaRef.current !== pedido) return
      setDespesas(lista)
    } catch (falha) {
      if (pedidoListaRef.current !== pedido) return
      setErroLista(
        falha instanceof Error ? falha.message : 'Não foi possível carregar as despesas.',
      )
    } finally {
      if (pedidoListaRef.current === pedido) {
        setCarregando(false)
      }
    }
  }, [])

  useEffect(() => {
    void carregarLista()
  }, [carregarLista])

  useEffect(() => {
    if (versaoAnteriorRef.current === versaoLista) return
    versaoAnteriorRef.current = versaoLista
    const pedido = ++pedidoListaRef.current
    void listarDespesas()
      .then(lista => {
        if (pedidoListaRef.current !== pedido) return
        setDespesas(lista)
        setErroLista(null)
        setCarregando(false)
      })
      .catch(() => {})
  }, [versaoLista])

  const selecionada = useMemo(
    () => (selecionadaId ? despesas.find(d => d.id === selecionadaId) ?? null : null),
    [despesas, selecionadaId],
  )

  const podeVerComprovante = Boolean(
    selecionada?.anexoPath && (eu.admin || selecionada.autorId === eu.id),
  )

  useEffect(() => {
    aoSincronizarPendentes?.(despesas.filter(d => d.situacao === 'pendente').length)
  }, [despesas, aoSincronizarPendentes])

  async function abrirComprovante(caminho: string) {
    if (carregandoUrl) return
    setCarregandoUrl(true)
    setErroUrl(null)
    setErroAcao(null)
    try {
      await abrirComprovanteEmNovaAba(caminho)
    } catch (falha) {
      setErroUrl(
        falha instanceof Error ? falha.message : 'Não foi possível abrir o comprovante.',
      )
    } finally {
      setCarregandoUrl(false)
    }
  }

  const despesasFiltradas = useMemo(() => {
    if (filtro === 'todas') return despesas
    return despesas.filter(d => d.situacao === filtro)
  }, [despesas, filtro])

  function abrirDetalhe(d: Despesa) {
    setSelecionadaId(d.id)
    setEditando(false)
    setConfirmandoExclusao(false)
    setErroAcao(null)
    setErroUrl(null)
    setParecidas([])
  }

  function voltarParaLista() {
    setSelecionadaId(null)
    setEditando(false)
    setConfirmandoExclusao(false)
    setErroAcao(null)
    setErroUrl(null)
    setParecidas([])
  }

  function iniciarEdicao(d: Despesa) {
    setValor(formatarReais(d.valorCentavos).replace(/^R\$ /, ''))
    setData(d.data)
    setDescricao(d.descricao)
    setCategoria(d.categoria)
    setPagoPorId(d.pagoPorId)
    setTipoDocumento(d.tipoDocumento)
    setArquivoEdicaoNovo(null)
    setParecidas([])
    setErroAcao(null)
    setErroUrl(null)
    setConfirmandoExclusao(false)
    setEditando(true)
  }

  async function trocarComprovanteDireto(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo || !selecionada || ocupadoAcao) return

    setOcupadoAcao(true)
    setErroAcao(null)
    setErroUrl(null)
    const anexoAntigo = selecionada.anexoPath
    try {
      const preparado = await prepararArquivoComprovante(arquivo)
      const novoCaminho = await enviarComprovante(authId, preparado.blob, preparado.extensao)
      const novoTipo: TipoDocumento = selecionada.tipoDocumento === 'pix' ? 'pix' : 'nota'
      const ehReenvio = selecionada.autorId === eu.id && selecionada.situacao === 'recusada'

      const atualizada = await atualizarDespesa(selecionada.id, {
        pagoPorId: selecionada.pagoPorId,
        valorCentavos: selecionada.valorCentavos,
        data: selecionada.data,
        descricao: selecionada.descricao,
        categoria: selecionada.categoria,
        tipoDocumento: novoTipo,
        anexoPath: novoCaminho,
        reenviar: ehReenvio,
      })

      if (anexoAntigo && anexoAntigo !== novoCaminho) {
        await apagarComprovante(anexoAntigo).catch(() => {})
      }

      setDespesas(atual => atual.map(item => (item.id === atualizada.id ? atualizada : item)))
    } catch (falha) {
      setErroAcao(
        falha instanceof Error ? falha.message : 'Não foi possível trocar o comprovante.',
      )
    } finally {
      setOcupadoAcao(false)
    }
  }

  function aoEscolherComprovanteNaEdicao(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    setArquivoEdicaoNovo(arquivo)
    if (tipoDocumento === 'sem_comprovante') {
      setTipoDocumento('')
    }
  }

  async function salvarEdicao(ignorarDuplicidade: boolean) {
    if (!selecionada || salvandoEdicaoRef.current) return
    setErroAcao(null)

    const valorCentavos = lerReais(valor)
    if (valorCentavos === null) {
      setErroAcao('Informe um valor válido em reais (maior que zero).')
      return
    }
    if (!data) {
      setErroAcao('Informe a data da despesa.')
      return
    }
    try {
      formatarData(data)
    } catch {
      setErroAcao('Informe uma data válida.')
      return
    }
    const descricaoLimpa = descricao.trim()
    if (!descricaoLimpa || descricaoLimpa.length > 200) {
      setErroAcao('Informe a descrição (até 200 caracteres).')
      return
    }
    if (!categoria) {
      setErroAcao('Escolha uma categoria para a despesa.')
      return
    }
    if (!pagoPorId) {
      setErroAcao('Escolha quem pagou.')
      return
    }
    const teraComprovante = Boolean(arquivoEdicaoNovo || selecionada.anexoPath)
    if (!tipoDocumento) {
      setErroAcao('Escolha o tipo de documento.')
      return
    }
    if (teraComprovante && tipoDocumento === 'sem_comprovante') {
      setErroAcao('Escolha Nota ou cupom ou Pix para o comprovante.')
      return
    }
    if (!teraComprovante && tipoDocumento !== 'sem_comprovante') {
      setErroAcao('Sem comprovante anexado, o tipo deve ser Sem comprovante.')
      return
    }

    salvandoEdicaoRef.current = true
    setOcupadoAcao(true)
    try {
      if (!ignorarDuplicidade) {
        const ativas = await listarDespesasAtivas()
        const encontradas = ativas.filter(
          d =>
            d.id !== selecionada.id &&
            saoParecidas({ valorCentavos, data, categoria, pagoPorId }, d),
        )
        if (encontradas.length > 0) {
          setParecidas(encontradas)
          return
        }
      }

      const anexoAntigo = selecionada.anexoPath
      let anexoFinal = anexoAntigo
      let novoEnviado: string | null = null

      if (arquivoEdicaoNovo) {
        const preparado = await prepararArquivoComprovante(arquivoEdicaoNovo)
        novoEnviado = await enviarComprovante(authId, preparado.blob, preparado.extensao)
        anexoFinal = novoEnviado
      }

      const ehReenvio = selecionada.autorId === eu.id && selecionada.situacao === 'recusada'
      const atualizada = await atualizarDespesa(selecionada.id, {
        pagoPorId,
        valorCentavos,
        data,
        descricao: descricaoLimpa,
        categoria,
        tipoDocumento,
        anexoPath: anexoFinal,
        reenviar: ehReenvio,
      })

      if (novoEnviado && anexoAntigo && anexoAntigo !== novoEnviado) {
        await apagarComprovante(anexoAntigo).catch(() => {})
      }

      setDespesas(atual => atual.map(item => (item.id === atualizada.id ? atualizada : item)))
      setArquivoEdicaoNovo(null)
      setParecidas([])
      setEditando(false)
    } catch (falha) {
      setErroAcao(
        falha instanceof Error ? falha.message : 'Não foi possível salvar as alterações.',
      )
    } finally {
      salvandoEdicaoRef.current = false
      setOcupadoAcao(false)
    }
  }

  function aoSubmeterEdicao(e: FormEvent) {
    e.preventDefault()
    void salvarEdicao(false)
  }

  async function confirmarExclusao() {
    if (!selecionada || ocupadoAcao) return
    setOcupadoAcao(true)
    setErroAcao(null)
    try {
      await excluirDespesa(selecionada.id, selecionada.anexoPath)
      setDespesas(atual => atual.filter(item => item.id !== selecionada.id))
      voltarParaLista()
    } catch (falha) {
      setErroAcao(
        falha instanceof Error ? falha.message : 'Não foi possível excluir a despesa.',
      )
    } finally {
      setOcupadoAcao(false)
    }
  }

  if (carregando) {
    return (
      <div className="caixa-estado" role="status">
        <p>Carregando despesas...</p>
      </div>
    )
  }

  if (erroLista) {
    return (
      <div className="caixa-estado">
        <div role="alert" className="alerta-erro">
          {erroLista}
        </div>
        <button
          type="button"
          className="botao botao-primario"
          onClick={() => void carregarLista()}
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  function mostrarEdicao(selecionada: Despesa) {
    const ehReenvio = selecionada.autorId === eu.id && selecionada.situacao === 'recusada'
    const teraComprovante = Boolean(arquivoEdicaoNovo || selecionada.anexoPath)
    const avisoData = avisoParaData(data)

    return (
      <section className="cartao" aria-labelledby="titulo-editar-despesa">
        <h2 id="titulo-editar-despesa" className="titulo-secao">
          {ehReenvio ? 'Corrigir e reenviar' : 'Editar despesa'}
        </h2>

        <form className="pilha" onSubmit={aoSubmeterEdicao} noValidate>
          <div className="campo">
            <label htmlFor="edicao-valor">Valor</label>
            <input
              id="edicao-valor"
              type="text"
              inputMode="decimal"
              value={valor}
              onChange={e => {
                setValor(e.target.value)
                setParecidas([])
              }}
              disabled={ocupadoAcao}
            />
          </div>

          <div className="campo">
            <label htmlFor="edicao-data">Data</label>
            <input
              id="edicao-data"
              type="date"
              value={data}
              onChange={e => {
                setData(e.target.value)
                setParecidas([])
              }}
              disabled={ocupadoAcao}
            />
          </div>

          {avisoData && <div className="alerta-aviso">{avisoData}</div>}

          <div className="campo">
            <label htmlFor="edicao-descricao">Descrição</label>
            <input
              id="edicao-descricao"
              type="text"
              maxLength={200}
              value={descricao}
              onChange={e => setDescricao(e.target.value)}
              disabled={ocupadoAcao}
            />
          </div>

          <div className="campo">
            <label htmlFor="edicao-categoria">Categoria</label>
            <select
              id="edicao-categoria"
              value={categoria}
              onChange={e => {
                setCategoria(e.target.value as Categoria | '')
                setParecidas([])
              }}
              disabled={ocupadoAcao}
            >
              <option value="">Escolha uma categoria</option>
              {CATEGORIAS.map(c => (
                <option key={c.valor} value={c.valor}>
                  {c.rotulo}
                </option>
              ))}
            </select>
          </div>

          <div className="campo">
            <label htmlFor="edicao-quem-pagou">Quem pagou</label>
            <select
              id="edicao-quem-pagou"
              value={pagoPorId}
              onChange={e => {
                setPagoPorId(e.target.value)
                setParecidas([])
              }}
              disabled={ocupadoAcao}
            >
              {opcoesPessoas.map(p => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="campo">
            <label htmlFor="edicao-tipo-documento">Tipo de documento</label>
            {teraComprovante ? (
              <select
                id="edicao-tipo-documento"
                value={tipoDocumento}
                onChange={e => setTipoDocumento(e.target.value as TipoDocumento | '')}
                disabled={ocupadoAcao}
              >
                <option value="">Escolha o tipo de documento</option>
                <option value="nota">Nota ou cupom</option>
                <option value="pix">Pix</option>
              </select>
            ) : (
              <select
                id="edicao-tipo-documento"
                value={tipoDocumento}
                onChange={e => setTipoDocumento(e.target.value as TipoDocumento)}
                disabled={ocupadoAcao}
              >
                <option value="sem_comprovante">Sem comprovante</option>
              </select>
            )}
          </div>

          <div className="pilha-botoes">
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => refTrocaEdicao.current?.click()}
              disabled={ocupadoAcao}
            >
              {teraComprovante ? 'Trocar comprovante' : 'Anexar comprovante'}
            </button>
            <label hidden htmlFor="entrada-comprovante-edicao">
              {teraComprovante ? 'Trocar comprovante' : 'Anexar comprovante'}
            </label>
            <input
              ref={refTrocaEdicao}
              id="entrada-comprovante-edicao"
              hidden
              type="file"
              accept="image/*,application/pdf"
              tabIndex={-1}
              onChange={aoEscolherComprovanteNaEdicao}
            />
            {arquivoEdicaoNovo && (
              <div>Novo arquivo selecionado: {arquivoEdicaoNovo.name}</div>
            )}
          </div>

          {erroAcao && (
            <div role="alert" className="alerta-erro">
              {erroAcao}
            </div>
          )}

          {parecidas.length > 0 ? (
            <div className="alerta-aviso pilha" role="region" aria-label="Aviso de possível duplicidade">
              <div>Já existe despesa parecida lançada. Confira antes de confirmar:</div>
              {parecidas.map(item => (
                <div key={item.id} className="item-parecida">
                  <strong>{item.descricao}</strong>
                  <span>
                    {formatarReais(item.valorCentavos)} em {formatarData(item.data)}
                  </span>
                  <span>Lançado por: {mapaNomes.get(item.autorId) ?? 'Outra pessoa'}</span>
                </div>
              ))}
              <button
                type="button"
                className="botao botao-primario"
                onClick={() => void salvarEdicao(true)}
                disabled={ocupadoAcao}
              >
                {ocupadoAcao ? 'Salvando...' : 'Enviar mesmo assim'}
              </button>
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => setParecidas([])}
                disabled={ocupadoAcao}
              >
                Voltar
              </button>
            </div>
          ) : (
            <div className="pilha-botoes">
              <button type="submit" className="botao botao-primario" disabled={ocupadoAcao}>
                {ocupadoAcao ? 'Salvando...' : ehReenvio ? 'Reenviar' : 'Salvar'}
              </button>
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => {
                  setEditando(false)
                  setArquivoEdicaoNovo(null)
                  setErroAcao(null)
                  setParecidas([])
                }}
                disabled={ocupadoAcao}
              >
                Cancelar
              </button>
            </div>
          )}
        </form>
      </section>
    )
  }

  function mostrarDetalhe(selecionada: Despesa) {
    const ehAutor = selecionada.autorId === eu.id
    const podeModificar = eu.admin || (ehAutor && selecionada.situacao !== 'aprovada')
    const rotuloBotaoEditar =
      ehAutor && selecionada.situacao === 'recusada' ? 'Corrigir e reenviar' : 'Editar'

    return (
      <section className="cartao" aria-labelledby="titulo-detalhe-despesa">
        <div className="pilha">
          {!larga && (
            <button
              type="button"
              className="botao botao-secundario"
              onClick={voltarParaLista}
              disabled={ocupadoAcao}
            >
              Voltar para lista
            </button>
          )}

          <div className="item-linha-topo">
            <h2 id="titulo-detalhe-despesa" className="titulo-secao" style={{ margin: 0 }}>
              {selecionada.descricao}
            </h2>
            <span className={`selo-situacao selo-${selecionada.situacao}`}>
              <span aria-hidden="true">{iconeSituacao(selecionada.situacao)}</span>
              <span>{ROTULO_SITUACAO[selecionada.situacao]}</span>
            </span>
          </div>

          {selecionada.situacao === 'recusada' && selecionada.motivoRecusa && (
            <div className="alerta-erro">
              Motivo da recusa: {selecionada.motivoRecusa}
            </div>
          )}

          <div className="grade-detalhe">
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Valor</span>
              <span className="valor-detalhe">{formatarReais(selecionada.valorCentavos)}</span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Data</span>
              <span className="valor-detalhe">{formatarData(selecionada.data)}</span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Categoria</span>
              <span className="valor-detalhe">{ROTULO_CATEGORIA[selecionada.categoria]}</span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Tipo de documento</span>
              <span className="valor-detalhe">
                {ROTULO_TIPO_DOCUMENTO[selecionada.tipoDocumento]}
              </span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Quem pagou</span>
              <span className="valor-detalhe">
                {mapaNomes.get(selecionada.pagoPorId) ?? 'Desconhecido'}
              </span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Quem lançou</span>
              <span className="valor-detalhe">
                {mapaNomes.get(selecionada.autorId) ?? 'Desconhecido'}
              </span>
            </div>
          </div>

          {podeVerComprovante && selecionada.anexoPath && (
            <div className="pilha">
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => void abrirComprovante(selecionada.anexoPath!)}
                disabled={carregandoUrl || ocupadoAcao}
              >
                {carregandoUrl ? 'Abrindo comprovante...' : 'Ver comprovante'}
              </button>
              {erroUrl && (
                <div role="alert" className="alerta-erro">
                  {erroUrl}
                </div>
              )}
            </div>
          )}

          {erroAcao && (
            <div role="alert" className="alerta-erro">
              {erroAcao}
            </div>
          )}

          {podeModificar && !confirmandoExclusao && (
            <div className="pilha-botoes">
              <button
                type="button"
                className="botao botao-primario"
                onClick={() => iniciarEdicao(selecionada)}
                disabled={ocupadoAcao}
              >
                {rotuloBotaoEditar}
              </button>

              {selecionada.anexoPath && (
                <>
                  <button
                    type="button"
                    className="botao botao-secundario"
                    onClick={() => refTrocaDireta.current?.click()}
                    disabled={ocupadoAcao}
                  >
                    {ocupadoAcao ? 'Trocando comprovante...' : 'Trocar comprovante'}
                  </button>
                  <label hidden htmlFor="entrada-trocar-comprovante">
                    Trocar comprovante
                  </label>
                  <input
                    ref={refTrocaDireta}
                    id="entrada-trocar-comprovante"
                    data-testid="entrada-trocar-comprovante"
                    hidden
                    type="file"
                    accept="image/*,application/pdf"
                    tabIndex={-1}
                    onChange={e => void trocarComprovanteDireto(e)}
                  />
                </>
              )}

              <button
                type="button"
                className="botao botao-perigo"
                onClick={() => setConfirmandoExclusao(true)}
                disabled={ocupadoAcao}
              >
                Excluir
              </button>
            </div>
          )}

          {podeModificar && confirmandoExclusao && (
            <div className="alerta-erro pilha" role="region" aria-label="Confirmar exclusão">
              <div>Tem certeza que deseja excluir esta despesa e o comprovante dela?</div>
              <button
                type="button"
                className="botao botao-perigo"
                onClick={() => void confirmarExclusao()}
                disabled={ocupadoAcao}
              >
                {ocupadoAcao ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => setConfirmandoExclusao(false)}
                disabled={ocupadoAcao}
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </section>
    )
  }

  const opcoesFiltro: { valor: Filtro; rotulo: string }[] = [
    { valor: 'todas', rotulo: 'Todas' },
    { valor: 'pendente', rotulo: 'Pendentes' },
    { valor: 'aprovada', rotulo: 'Aprovadas' },
    { valor: 'recusada', rotulo: 'Recusadas' },
  ]

  const painel =
    selecionada && (editando ? mostrarEdicao(selecionada) : mostrarDetalhe(selecionada))
  if (painel && !larga) return painel

  // No computador a lista fica visível durante a edição: travada, para um clique não apagar o que foi digitado.
  const listaTravada = editando || ocupadoAcao

  const lista = (
    <section aria-labelledby="titulo-lista-despesas">
      <h2 id="titulo-lista-despesas" className="titulo-tela">
        Despesas
      </h2>

      <div className="filtros" role="group" aria-label="Filtrar despesas por situação">
        {opcoesFiltro.map(opcao => (
          <button
            key={opcao.valor}
            type="button"
            className="botao-filtro"
            aria-pressed={filtro === opcao.valor}
            onClick={() => setFiltro(opcao.valor)}
          >
            {opcao.rotulo}
          </button>
        ))}
      </div>

      {despesasFiltradas.length === 0 ? (
        <div className="caixa-estado">
          <p>Nenhuma despesa encontrada.</p>
        </div>
      ) : (
        <div className="lista-despesas">
          {despesasFiltradas.map(d => (
            <button
              key={d.id}
              type="button"
              data-testid="item-despesa"
              className="item-despesa"
              aria-current={d.id === selecionadaId ? 'true' : undefined}
              disabled={Boolean(selecionada) && listaTravada}
              onClick={() => abrirDetalhe(d)}
            >
              <div className="item-linha-topo">
                <span className="item-descricao">{d.descricao}</span>
                <span className="item-valor">{formatarReais(d.valorCentavos)}</span>
              </div>
              <div className="item-linha-rodape">
                <span>
                  {formatarData(d.data)} · {ROTULO_CATEGORIA[d.categoria]} ·{' '}
                  {mapaNomes.get(d.pagoPorId) ?? 'Desconhecido'}
                </span>
                <span className={`selo-situacao selo-${d.situacao}`}>
                  <span aria-hidden="true">{iconeSituacao(d.situacao)}</span>
                  <span>{ROTULO_SITUACAO[d.situacao]}</span>
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  )

  if (!larga) return lista
  return (
    <div className="lista-e-detalhe">
      {lista}
      {painel || (
        <div className="caixa-estado">
          <p>Escolha uma despesa para ver os detalhes.</p>
        </div>
      )}
    </div>
  )
}
