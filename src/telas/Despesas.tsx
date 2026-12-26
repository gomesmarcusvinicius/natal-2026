import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
} from 'react'
import { flushSync } from 'react-dom'
import {
  apagarComprovante,
  atualizarDespesa,
  excluirDespesa,
  enviarComprovante,
  dadosEmMemoria,
  listarDespesas,
  listarDespesasAtivas,
  listarFamilias,
  recusarDespesa,
  ROTULO_SITUACAO,
  ROTULO_TIPO_DOCUMENTO,
  type Despesa,
  type Pessoa,
  type Situacao,
  type TipoDocumento,
} from '../dados.ts'
import { saoParecidas } from '../duplicidade.ts'
import { CamposGasto, EditorItens, ItensDaNota } from '../EditorItens.tsx'
import { formatarData, formatarReais } from '../formato.ts'
import { AvisoDesatualizado, Carregando, Icone, type NomeIcone } from '../Icone.tsx'
import {
  abrirGasto,
  fecharGasto,
  gastoVazio,
  marcarErrosGasto,
  rotuloCategorias,
  type Gasto,
} from '../itens.ts'
import { useTelaLarga } from '../telaLarga.ts'
import { Comprovante } from './Comprovante.tsx'
import { Itens } from './Itens.tsx'
import {
  avisoParaData,
  erroCampoData,
  erroCampoDescricao,
  erroCampoPagoPor,
  erroCampoTipoDocumento,
  juntarDescritores,
  ordenarPessoasParaPagador,
  prepararArquivoComprovante,
  primeiroErroFormulario,
  type CampoDespesaForm,
} from './Lancar.tsx'

type Filtro = 'todas' | Situacao
type AcaoOcupada = 'trocando' | 'salvando' | 'recusando' | 'excluindo' | null

type Props = {
  authId: string
  eu: Pessoa
  pessoas: Pessoa[]
  versaoLista?: number
  despesaInicialId?: string | null
  aoConsumirDespesaInicial?: () => void
  aoSincronizarPendentes?: (qtd: number) => void
}

function iconeSituacao(situacao: Situacao): string {
  if (situacao === 'aprovada') return '✓'
  if (situacao === 'recusada') return '✕'
  return '•'
}

function compararPorDataComprovante(a: Despesa, b: Despesa): number {
  if (a.data !== b.data) return a.data > b.data ? -1 : 1
  if (a.criadaEm !== b.criadaEm) return a.criadaEm > b.criadaEm ? -1 : 1
  return a.id > b.id ? -1 : a.id < b.id ? 1 : 0
}

const IDS_CAMPOS_EDICAO: Record<CampoDespesaForm, string> = {
  data: 'edicao-data',
  descricao: 'edicao-descricao',
  pagoPorId: 'edicao-quem-pagou',
  tipoDocumento: 'edicao-tipo-documento',
}

export function Despesas({
  authId,
  eu,
  pessoas,
  versaoLista = 0,
  despesaInicialId = null,
  aoConsumirDespesaInicial,
  aoSincronizarPendentes,
}: Props) {
  const [despesas, setDespesas] = useState<Despesa[]>(() => dadosEmMemoria().despesas ?? [])
  const [carregada, setCarregada] = useState(() => dadosEmMemoria().despesas !== undefined)
  const [carregando, setCarregando] = useState(true)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [porItem, setPorItem] = useState(false)
  const [familias, setFamilias] = useState(() => dadosEmMemoria().familias ?? [])
  const [familiaId, setFamiliaId] = useState('')

  const [selecionadaId, setSelecionadaId] = useState<string | null>(despesaInicialId)
  const [editando, setEditando] = useState(false)
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false)
  const [recusando, setRecusando] = useState(false)
  const [motivoRecusa, setMotivoRecusa] = useState('')
  const [erroMotivoRecusa, setErroMotivoRecusa] = useState<string | null>(null)
  const [avisoConcorrencia, setAvisoConcorrencia] = useState<string | null>(null)

  const [caminhoComprovante, setCaminhoComprovante] = useState<string | null>(null)

  const [acaoAtual, setAcaoAtual] = useState<AcaoOcupada>(null)
  const ocupadoAcao = acaoAtual !== null
  const [erroAcao, setErroAcao] = useState<string | null>(null)

  // Campos de edição
  const [gasto, setGasto] = useState(gastoVazio)
  const [data, setData] = useState('')
  const [descricao, setDescricao] = useState('')
  const [pagoPorId, setPagoPorId] = useState(eu.id)
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento | ''>('sem_comprovante')
  const [arquivoEdicaoNovo, setArquivoEdicaoNovo] = useState<File | null>(null)
  const [errosEdicao, setErrosEdicao] = useState<Partial<Record<CampoDespesaForm, string>>>({})
  const [parecidas, setParecidas] = useState<Despesa[]>([])

  const larga = useTelaLarga()
  const refTrocaDireta = useRef<HTMLInputElement>(null)
  const refTrocaEdicao = useRef<HTMLInputElement>(null)
  const salvandoEdicaoRef = useRef(false)
  const recusandoRef = useRef(false)
  // Também avança quando a pessoa muda algo: uma lista pedida antes não pode desfazer a mudança.
  const pedidoListaRef = useRef(0)
  const versaoAnteriorRef = useRef(versaoLista)
  const rolagemListaRef = useRef(0)
  const acaoRolagemRef = useRef<'detalhe' | 'restaurar' | null>(
    despesaInicialId ? 'detalhe' : null,
  )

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
      setCarregada(true)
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
    // Sem as famílias, a tela segue funcionando, só sem este filtro.
    listarFamilias().then(setFamilias).catch(() => {})
  }, [])

  useEffect(() => {
    if (versaoAnteriorRef.current === versaoLista) return
    versaoAnteriorRef.current = versaoLista
    const pedido = ++pedidoListaRef.current
    void listarDespesas()
      .then(lista => {
        if (pedidoListaRef.current !== pedido) return
        setDespesas(lista)
        setCarregada(true)
        setErroLista(null)
        setCarregando(false)
      })
      .catch(() => {})
  }, [versaoLista])

  useEffect(() => {
    if (!despesaInicialId) return
    setPorItem(false)
    setSelecionadaId(despesaInicialId)
    setEditando(false)
    setConfirmandoExclusao(false)
    setRecusando(false)
    setMotivoRecusa('')
    setErroMotivoRecusa(null)
    setErrosEdicao({})
    setErroAcao(null)
    setAvisoConcorrencia(null)
    setParecidas([])
    acaoRolagemRef.current = 'detalhe'
    aoConsumirDespesaInicial?.()
  }, [despesaInicialId, aoConsumirDespesaInicial])

  const selecionada = useMemo(
    () => (selecionadaId ? despesas.find(d => d.id === selecionadaId) ?? null : null),
    [despesas, selecionadaId],
  )

  useLayoutEffect(() => {
    if (larga) {
      acaoRolagemRef.current = null
      return
    }
    if (selecionada && acaoRolagemRef.current === 'detalhe') {
      acaoRolagemRef.current = null
      window.scrollTo(0, 0)
    } else if (!selecionada && carregada && acaoRolagemRef.current === 'restaurar') {
      acaoRolagemRef.current = null
      window.scrollTo(0, rolagemListaRef.current)
    }
  }, [larga, selecionada, carregada])

  const podeVerComprovante = Boolean(
    selecionada?.anexoPath && (eu.admin || selecionada.autorId === eu.id),
  )

  useEffect(() => {
    aoSincronizarPendentes?.(despesas.filter(d => d.situacao === 'pendente').length)
  }, [despesas, aoSincronizarPendentes])

  function limparErroEdicaoSeCorrigido(campo: CampoDespesaForm, erroAtual: string | null) {
    if (erroAtual !== null) return
    setErrosEdicao(atual => {
      if (!atual[campo]) return atual
      const copia = { ...atual }
      delete copia[campo]
      return copia
    })
  }

  function mudarGasto(novo: Gasto) {
    setGasto(novo)
    setParecidas([])
  }

  function abrirComprovante(caminho: string) {
    setErroAcao(null)
    setCaminhoComprovante(caminho)
  }

  // A família da despesa é a de quem pagou, como no rateio.
  const despesasDaFamilia = useMemo(() => {
    if (!familiaId) return despesas
    const daFamilia = new Set(pessoas.filter(p => p.familiaId === familiaId).map(p => p.id))
    return despesas.filter(d => daFamilia.has(d.pagoPorId))
  }, [despesas, pessoas, familiaId])

  const despesasFiltradas = useMemo(
    () =>
      despesasDaFamilia
        .filter(d => filtro === 'todas' || d.situacao === filtro)
        .sort(compararPorDataComprovante),
    [despesasDaFamilia, filtro],
  )

  function abrirDetalhe(d: Despesa) {
    if (!larga) {
      rolagemListaRef.current = window.scrollY
      acaoRolagemRef.current = 'detalhe'
    }
    setSelecionadaId(d.id)
    setEditando(false)
    setConfirmandoExclusao(false)
    setRecusando(false)
    setMotivoRecusa('')
    setErroMotivoRecusa(null)
    setErrosEdicao({})
    setErroAcao(null)
    setAvisoConcorrencia(null)
    setParecidas([])
  }

  function voltarParaLista() {
    if (!larga) {
      acaoRolagemRef.current = 'restaurar'
    }
    setSelecionadaId(null)
    setEditando(false)
    setConfirmandoExclusao(false)
    setRecusando(false)
    setMotivoRecusa('')
    setErroMotivoRecusa(null)
    setErrosEdicao({})
    setErroAcao(null)
    setAvisoConcorrencia(null)
    setParecidas([])
  }

  function iniciarEdicao(d: Despesa) {
    setGasto({ ...abrirGasto(d.descricao, d.valorCentavos, d.categoria, d.itens), totalNotaCentavos: null })
    setData(d.data)
    setDescricao(d.descricao)
    setPagoPorId(d.pagoPorId)
    setTipoDocumento(d.tipoDocumento)
    setArquivoEdicaoNovo(null)
    setErrosEdicao({})
    setParecidas([])
    setErroAcao(null)
    setAvisoConcorrencia(null)
    setConfirmandoExclusao(false)
    setRecusando(false)
    setMotivoRecusa('')
    setErroMotivoRecusa(null)
    setEditando(true)
  }

  async function trocarComprovanteDireto(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo || !selecionada || ocupadoAcao) return

    setAcaoAtual('trocando')
    setErroAcao(null)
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
        itens: selecionada.itens,
        tipoDocumento: novoTipo,
        anexoPath: novoCaminho,
        reenviar: ehReenvio,
      })

      if (anexoAntigo && anexoAntigo !== novoCaminho) {
        await apagarComprovante(anexoAntigo).catch(() => {})
      }

      pedidoListaRef.current++
      setDespesas(atual => atual.map(item => (item.id === atualizada.id ? atualizada : item)))
    } catch (falha) {
      setErroAcao(
        falha instanceof Error ? falha.message : 'Não foi possível trocar o comprovante.',
      )
    } finally {
      setAcaoAtual(null)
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

    const teraComprovante = Boolean(arquivoEdicaoNovo || selecionada.anexoPath)
    const mapaErros: Partial<Record<CampoDespesaForm, string>> = {}
    const eData = erroCampoData(data)
    if (eData) mapaErros.data = eData
    const eDesc = erroCampoDescricao(descricao)
    if (eDesc) mapaErros.descricao = eDesc
    const ePago = erroCampoPagoPor(pagoPorId)
    if (ePago) mapaErros.pagoPorId = ePago
    const eTipo = erroCampoTipoDocumento(
      tipoDocumento,
      teraComprovante,
      'Escolha Nota ou cupom ou Pix para o comprovante.',
      'Sem comprovante anexado, o tipo deve ser Sem comprovante.',
    )
    if (eTipo) mapaErros.tipoDocumento = eTipo

    const primeiroErro = primeiroErroFormulario(gasto, 'edicao', mapaErros, IDS_CAMPOS_EDICAO)
    if (primeiroErro) {
      flushSync(() => {
        setErrosEdicao(mapaErros)
        setErroAcao(primeiroErro.mensagem)
        setGasto(marcarErrosGasto)
      })
      document.getElementById(primeiroErro.idCampo)?.focus()
      return
    }

    setErrosEdicao({})
    const { valorCentavos, categoria, itens } = fecharGasto(gasto)
    const descricaoLimpa = descricao.trim()
    const tipoValido = tipoDocumento as TipoDocumento

    salvandoEdicaoRef.current = true
    setAcaoAtual('salvando')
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
        itens,
        tipoDocumento: tipoValido,
        anexoPath: anexoFinal,
        reenviar: ehReenvio,
      })

      if (novoEnviado && anexoAntigo && anexoAntigo !== novoEnviado) {
        await apagarComprovante(anexoAntigo).catch(() => {})
      }

      pedidoListaRef.current++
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
      setAcaoAtual(null)
    }
  }

  function aoSubmeterEdicao(e: FormEvent) {
    e.preventDefault()
    void salvarEdicao(false)
  }

  async function confirmarRecusaAprovada() {
    if (!selecionada || !eu.admin || selecionada.situacao !== 'aprovada' || recusandoRef.current) {
      return
    }
    const motivoLimpo = motivoRecusa.trim()
    if (!motivoLimpo) {
      const msg = 'Informe o motivo da recusa.'
      setErroAcao(msg)
      setErroMotivoRecusa(msg)
      document.getElementById('motivo-recusa-despesa')?.focus()
      return
    }

    setErroMotivoRecusa(null)
    recusandoRef.current = true
    setAcaoAtual('recusando')
    setErroAcao(null)
    setAvisoConcorrencia(null)
    try {
      const resultado = await recusarDespesa(
        selecionada.id,
        selecionada.atualizadaEm,
        motivoLimpo,
        'aprovada',
      )
      if (resultado.mudou) {
        setAvisoConcorrencia(
          'Esta despesa mudou (foi alterada ou removida) enquanto você analisava. Confira os dados atualizados.',
        )
        setRecusando(false)
        setMotivoRecusa('')
        setErroMotivoRecusa(null)
        const pedido = ++pedidoListaRef.current
        const lista = await listarDespesas()
        if (pedidoListaRef.current === pedido) {
          setDespesas(lista)
        }
        return
      }
      pedidoListaRef.current++
      setDespesas(atual =>
        atual.map(item => (item.id === selecionada.id ? resultado.despesa : item)),
      )
      setRecusando(false)
      setMotivoRecusa('')
      setErroMotivoRecusa(null)
    } catch (falha) {
      setErroAcao(
        falha instanceof Error ? falha.message : 'Não foi possível recusar a despesa.',
      )
    } finally {
      recusandoRef.current = false
      setAcaoAtual(null)
    }
  }

  async function confirmarExclusao() {
    if (!selecionada || ocupadoAcao) return
    setAcaoAtual('excluindo')
    setErroAcao(null)
    try {
      await excluirDespesa(selecionada.id, selecionada.anexoPath)
      pedidoListaRef.current++
      setDespesas(atual => atual.filter(item => item.id !== selecionada.id))
      voltarParaLista()
    } catch (falha) {
      setErroAcao(
        falha instanceof Error ? falha.message : 'Não foi possível excluir a despesa.',
      )
    } finally {
      setAcaoAtual(null)
    }
  }

  if (carregando && !carregada) {
    return (
      <div className="caixa-estado" role="status">
        <p>Carregando despesas...</p>
      </div>
    )
  }

  if (erroLista && !carregada) {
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
          <Icone nome="atualizar" />
          Tentar de novo
        </button>
      </div>
    )
  }

  function mostrarEdicao(selecionada: Despesa) {
    const ehReenvio = selecionada.autorId === eu.id && selecionada.situacao === 'recusada'
    const teraComprovante = Boolean(arquivoEdicaoNovo || selecionada.anexoPath)
    const avisoData = avisoParaData(data)
    const salvandoComArquivoNovo = acaoAtual === 'salvando' && arquivoEdicaoNovo !== null

    return (
      <section className="cartao" aria-labelledby="titulo-editar-despesa">
        <h2 id="titulo-editar-despesa" className="titulo-secao">
          {ehReenvio ? 'Corrigir e reenviar' : 'Editar despesa'}
        </h2>

        <form className="pilha" onSubmit={aoSubmeterEdicao} noValidate>
          <CamposGasto
            prefixo="edicao"
            gasto={gasto}
            desativado={ocupadoAcao}
            aoMudar={mudarGasto}
          />

          <div className="campo">
            <label htmlFor="edicao-data">Data</label>
            <div className="entrada-data">
              <input
                id="edicao-data"
                type="date"
                className={data ? undefined : 'data-vazia'}
                aria-invalid={errosEdicao.data ? 'true' : undefined}
                aria-describedby={juntarDescritores(
                  !data && 'ajuda-edicao-data',
                  errosEdicao.data && 'erro-edicao-data',
                )}
                value={data}
                onChange={e => {
                  const nova = e.target.value
                  setData(nova)
                  setParecidas([])
                  limparErroEdicaoSeCorrigido('data', erroCampoData(nova))
                }}
                disabled={ocupadoAcao}
              />
              {!data && (
                <span id="ajuda-edicao-data" className="texto-data-vazia">
                  Escolha a data
                </span>
              )}
            </div>
            {errosEdicao.data && (
              <span id="erro-edicao-data" className="erro-campo">
                {errosEdicao.data}
              </span>
            )}
          </div>

          {avisoData && <div className="alerta-aviso">{avisoData}</div>}

          <div className="campo">
            <label htmlFor="edicao-descricao">Descrição</label>
            <input
              id="edicao-descricao"
              type="text"
              maxLength={200}
              value={descricao}
              aria-invalid={errosEdicao.descricao ? 'true' : undefined}
              aria-describedby={juntarDescritores(
                errosEdicao.descricao && 'erro-edicao-descricao',
              )}
              onChange={e => {
                const nova = e.target.value
                setDescricao(nova)
                limparErroEdicaoSeCorrigido('descricao', erroCampoDescricao(nova))
              }}
              disabled={ocupadoAcao}
            />
            {errosEdicao.descricao && (
              <span id="erro-edicao-descricao" className="erro-campo">
                {errosEdicao.descricao}
              </span>
            )}
          </div>

          <div className="campo">
            <label htmlFor="edicao-quem-pagou">Quem pagou</label>
            <select
              id="edicao-quem-pagou"
              value={pagoPorId}
              aria-invalid={errosEdicao.pagoPorId ? 'true' : undefined}
              aria-describedby={juntarDescritores(
                errosEdicao.pagoPorId && 'erro-edicao-quem-pagou',
              )}
              onChange={e => {
                const novo = e.target.value
                setPagoPorId(novo)
                setParecidas([])
                limparErroEdicaoSeCorrigido('pagoPorId', erroCampoPagoPor(novo))
              }}
              disabled={ocupadoAcao}
            >
              {opcoesPessoas.map(p => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
            {errosEdicao.pagoPorId && (
              <span id="erro-edicao-quem-pagou" className="erro-campo">
                {errosEdicao.pagoPorId}
              </span>
            )}
          </div>

          <div className="campo">
            <label htmlFor="edicao-tipo-documento">Tipo de documento</label>
            {teraComprovante ? (
              <select
                id="edicao-tipo-documento"
                value={tipoDocumento}
                aria-invalid={errosEdicao.tipoDocumento ? 'true' : undefined}
                aria-describedby={juntarDescritores(
                  errosEdicao.tipoDocumento && 'erro-edicao-tipo-documento',
                )}
                onChange={e => {
                  const novo = e.target.value as TipoDocumento | ''
                  setTipoDocumento(novo)
                  limparErroEdicaoSeCorrigido(
                    'tipoDocumento',
                    erroCampoTipoDocumento(
                      novo,
                      true,
                      'Escolha Nota ou cupom ou Pix para o comprovante.',
                      'Sem comprovante anexado, o tipo deve ser Sem comprovante.',
                    ),
                  )
                }}
                disabled={ocupadoAcao}
              >
                <option value="">Escolha o tipo de documento</option>
                <option value="nota">Nota ou cupom</option>
                <option value="pix">Pix</option>
              </select>
            ) : (
              <input
                id="edicao-tipo-documento"
                type="text"
                value="Sem comprovante"
                aria-invalid={errosEdicao.tipoDocumento ? 'true' : undefined}
                aria-describedby={juntarDescritores(
                  errosEdicao.tipoDocumento && 'erro-edicao-tipo-documento',
                )}
                disabled
              />
            )}
            {errosEdicao.tipoDocumento && (
              <span id="erro-edicao-tipo-documento" className="erro-campo">
                {errosEdicao.tipoDocumento}
              </span>
            )}
          </div>

          <div className="pilha">
            <div className="pilha-botoes">
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => refTrocaEdicao.current?.click()}
                disabled={ocupadoAcao}
              >
                <Icone nome="arquivo" />
                {teraComprovante ? 'Trocar comprovante' : 'Anexar comprovante'}
              </button>
            </div>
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

          {gasto.tipo === 'compra' && (
            <EditorItens
              itens={gasto.itens}
              mostrarErros={gasto.mostrarErros}
              totalNotaCentavos={gasto.totalNotaCentavos}
              desativado={ocupadoAcao}
              aoMudar={itens => mudarGasto({ ...gasto, itens })}
            />
          )}

          {erroAcao && (
            <div role="alert" className="alerta-erro">
              {erroAcao}
            </div>
          )}

          {parecidas.length > 0 ? (
            <div
              className="alerta-aviso pilha"
              role="region"
              aria-label="Aviso de possível duplicidade"
            >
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
              <div className="pilha-botoes">
                <button
                  type="button"
                  className="botao botao-primario"
                  onClick={() => void salvarEdicao(true)}
                  disabled={ocupadoAcao}
                >
                  {salvandoComArquivoNovo ? <Carregando /> : <Icone nome="salvar" />}
                  {acaoAtual === 'salvando' ? 'Salvando...' : 'Enviar mesmo assim'}
                </button>
                <button
                  type="button"
                  className="botao botao-secundario"
                  onClick={() => setParecidas([])}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="voltar" />
                  Voltar
                </button>
              </div>
            </div>
          ) : (
            <div className="pilha-botoes">
              <button type="submit" className="botao botao-primario" disabled={ocupadoAcao}>
                {salvandoComArquivoNovo ? <Carregando /> : <Icone nome="salvar" />}
                {acaoAtual === 'salvando' ? 'Salvando...' : ehReenvio ? 'Reenviar' : 'Salvar'}
              </button>
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => {
                  setEditando(false)
                  setArquivoEdicaoNovo(null)
                  setErrosEdicao({})
                  setErroAcao(null)
                  setParecidas([])
                }}
                disabled={ocupadoAcao}
              >
                <Icone nome="fechar" />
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
    const mostrandoGrupoPrincipal = podeModificar && !confirmandoExclusao && !recusando

    return (
      <section className="cartao" aria-labelledby="titulo-detalhe-despesa">
        <div className="pilha">
          {!larga && (
            <div className="pilha-botoes">
              <button
                type="button"
                className="botao botao-secundario"
                onClick={voltarParaLista}
                disabled={ocupadoAcao}
              >
                <Icone nome="voltar" />
                Voltar para lista
              </button>
            </div>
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

          {avisoConcorrencia && (
            <div role="alert" className="alerta-aviso">
              {avisoConcorrencia}
            </div>
          )}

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
              <span className="valor-detalhe">{rotuloCategorias(selecionada)}</span>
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

          {selecionada.itens && <ItensDaNota itens={selecionada.itens} />}

          {!mostrandoGrupoPrincipal && podeVerComprovante && selecionada.anexoPath && (
            <div className="pilha-botoes">
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => abrirComprovante(selecionada.anexoPath!)}
                disabled={ocupadoAcao}
              >
                <Icone nome="olho" />
                Ver comprovante
              </button>
            </div>
          )}

          {erroAcao && (
            <div role="alert" className="alerta-erro">
              {erroAcao}
            </div>
          )}

          {mostrandoGrupoPrincipal && (
            <>
              <div className="pilha-botoes">
                {podeVerComprovante && selecionada.anexoPath && (
                  <button
                    type="button"
                    className="botao botao-secundario"
                    onClick={() => abrirComprovante(selecionada.anexoPath!)}
                    disabled={ocupadoAcao}
                  >
                    <Icone nome="olho" />
                    Ver comprovante
                  </button>
                )}

                <button
                  type="button"
                  className="botao botao-primario"
                  onClick={() => iniciarEdicao(selecionada)}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="digitar" />
                  {rotuloBotaoEditar}
                </button>

                {selecionada.anexoPath && (
                  <button
                    type="button"
                    className="botao botao-secundario"
                    onClick={() => refTrocaDireta.current?.click()}
                    disabled={ocupadoAcao}
                  >
                    {acaoAtual === 'trocando' ? <Carregando /> : <Icone nome="arquivo" />}
                    {acaoAtual === 'trocando' ? 'Trocando comprovante...' : 'Trocar comprovante'}
                  </button>
                )}

                {eu.admin && selecionada.situacao === 'aprovada' && (
                  <button
                    type="button"
                    className="botao botao-perigo"
                    onClick={() => {
                      setErroAcao(null)
                      setErroMotivoRecusa(null)
                      setAvisoConcorrencia(null)
                      setRecusando(true)
                    }}
                    disabled={ocupadoAcao}
                  >
                    <Icone nome="recusar" />
                    Recusar
                  </button>
                )}

                <button
                  type="button"
                  className="botao botao-perigo"
                  onClick={() => setConfirmandoExclusao(true)}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="excluir" />
                  Excluir
                </button>
              </div>

              {selecionada.anexoPath && (
                <>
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
            </>
          )}

          {eu.admin && selecionada.situacao === 'aprovada' && recusando && (
            <div className="pilha">
              <div className="campo">
                <label htmlFor="motivo-recusa-despesa">Motivo da recusa</label>
                <textarea
                  id="motivo-recusa-despesa"
                  rows={2}
                  value={motivoRecusa}
                  aria-invalid={erroMotivoRecusa ? 'true' : undefined}
                  aria-describedby={erroMotivoRecusa ? 'erro-motivo-recusa-despesa' : undefined}
                  onChange={e => {
                    const novo = e.target.value
                    setMotivoRecusa(novo)
                    if (novo.trim()) {
                      setErroMotivoRecusa(null)
                    }
                  }}
                  disabled={ocupadoAcao}
                />
                {erroMotivoRecusa && (
                  <span id="erro-motivo-recusa-despesa" className="erro-campo">
                    {erroMotivoRecusa}
                  </span>
                )}
              </div>
              <div className="pilha-botoes">
                <button
                  type="button"
                  className="botao botao-perigo"
                  onClick={() => void confirmarRecusaAprovada()}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="recusar" />
                  {acaoAtual === 'recusando' ? 'Recusando...' : 'Confirmar recusa'}
                </button>
                <button
                  type="button"
                  className="botao botao-secundario"
                  onClick={() => {
                    setRecusando(false)
                    setErroMotivoRecusa(null)
                    setErroAcao(null)
                  }}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="fechar" />
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {podeModificar && confirmandoExclusao && (
            <div className="alerta-erro pilha" role="region" aria-label="Confirmar exclusão">
              <div>Tem certeza que deseja excluir esta despesa e o comprovante dela?</div>
              <div className="pilha-botoes">
                <button
                  type="button"
                  className="botao botao-perigo"
                  onClick={() => void confirmarExclusao()}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="excluir" />
                  {acaoAtual === 'excluindo' ? 'Excluindo...' : 'Confirmar exclusão'}
                </button>
                <button
                  type="button"
                  className="botao botao-secundario"
                  onClick={() => setConfirmandoExclusao(false)}
                  disabled={ocupadoAcao}
                >
                  <Icone nome="fechar" />
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    )
  }

  const opcoesFiltro: { valor: Filtro; rotulo: string; icone: NomeIcone }[] = [
    { valor: 'todas', rotulo: 'Todas', icone: 'despesas' },
    { valor: 'pendente', rotulo: 'Pendentes', icone: 'pendente' },
    { valor: 'aprovada', rotulo: 'Aprovadas', icone: 'aprovar' },
    { valor: 'recusada', rotulo: 'Recusadas', icone: 'recusar' },
  ]

  const dialogoComprovante = caminhoComprovante && (
    <Comprovante
      caminho={caminhoComprovante}
      aoFechar={() => setCaminhoComprovante(null)}
    />
  )

  const painel =
    selecionada && (editando ? mostrarEdicao(selecionada) : mostrarDetalhe(selecionada))
  if (painel && !larga) {
    return (
      <>
        {painel}
        {dialogoComprovante}
      </>
    )
  }

  // No computador a lista fica visível durante a edição ou recusa: travada, para um clique não apagar o que foi digitado.
  const listaTravada = editando || recusando || ocupadoAcao

  const lista = (
    <section aria-labelledby="titulo-lista-despesas">
      <h2 id="titulo-lista-despesas" className="titulo-tela">
        Despesas
      </h2>
      {erroLista && <AvisoDesatualizado />}

      {!selecionada && avisoConcorrencia && (
        <div role="alert" className="alerta-aviso" style={{ marginBottom: 14 }}>
          {avisoConcorrencia}
        </div>
      )}

      <div
        className="seletor-visao seletor-duplo"
        role="group"
        aria-label="Ver despesas"
        style={{ '--indice-visao': porItem ? 1 : 0 } as CSSProperties}
      >
        <span className="indicador-seletor" aria-hidden="true" />
        {['Por nota', 'Por item'].map((rotulo, i) => (
          <button
            key={rotulo}
            type="button"
            aria-pressed={porItem === (i === 1)}
            onClick={() => setPorItem(i === 1)}
            disabled={Boolean(selecionada) && listaTravada}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {familias.length > 0 && (
        <div className="campo filtro-familia">
          <label htmlFor="filtro-familia">Família de quem pagou</label>
          <select id="filtro-familia" value={familiaId} onChange={e => setFamiliaId(e.target.value)}>
            <option value="">Todas as famílias</option>
            {familias.map(f => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </div>
      )}

      {porItem ? (
        <Itens despesas={despesasDaFamilia} />
      ) : (
        <>
          <div className="filtros" role="group" aria-label="Filtrar despesas por situação">
            {opcoesFiltro.map(opcao => (
              <button
                key={opcao.valor}
                type="button"
                className="botao-filtro"
                aria-pressed={filtro === opcao.valor}
                onClick={() => setFiltro(opcao.valor)}
              >
                <Icone nome={opcao.icone} />
                <span>{opcao.rotulo}</span>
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
                  <div className="item-linha-meta" data-linha="1">
                    <span>{formatarData(d.data)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="item-categoria">
                      <Icone nome={d.categoria} />
                      <span>{rotuloCategorias(d)}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{mapaNomes.get(d.pagoPorId) ?? 'Desconhecido'}</span>
                  </div>
                  <div className="item-linha-valor" data-linha="2">
                    <span className="item-valor">{formatarReais(d.valorCentavos)}</span>
                    <span className={`selo-situacao selo-${d.situacao}`}>
                      <span aria-hidden="true">{iconeSituacao(d.situacao)}</span>
                      <span>{ROTULO_SITUACAO[d.situacao]}</span>
                    </span>
                  </div>
                  <div className="item-descricao" data-linha="3">
                    {d.descricao}
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )

  if (!larga || porItem) {
    return (
      <>
        {lista}
        {dialogoComprovante}
      </>
    )
  }
  return (
    <div className="lista-e-detalhe">
      {lista}
      {painel || (
        <div className="caixa-estado">
          <p>Escolha uma despesa para ver os detalhes.</p>
        </div>
      )}
      {dialogoComprovante}
    </div>
  )
}
