import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type Ref,
} from 'react'
import { flushSync } from 'react-dom'
import {
  LANCAMENTOS_INTERROMPIDOS,
  apagarComprovante,
  criarDespesa,
  enviarComprovante,
  lerComprovante,
  listarDespesasAtivas,
  type Despesa,
  type Pessoa,
  type TipoDocumento,
} from '../dados.ts'
import { saoParecidas } from '../duplicidade.ts'
import { CamposGasto, EditorItens } from '../EditorItens.tsx'
import { formatarData, formatarReais } from '../formato.ts'
import { Carregando, Icone } from '../Icone.tsx'
import {
  abrirGasto,
  erroTipoGasto,
  erroValorGasto,
  fecharGasto,
  gastoIntocado,
  gastoVazio,
  marcarErrosGasto,
  primeiroErroItens,
  type Gasto,
} from '../itens.ts'

/** Tempo para a pessoa ver o check antes de a tela mudar. */
const TEMPO_CHECK_MS = 900

const LIMITE_BYTES = 5_242_880
const LADO_MAXIMO_PX = 1600

export function dataHojeIso(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const ano = partes.find(p => p.type === 'year')?.value ?? '2026'
  const mes = partes.find(p => p.type === 'month')?.value ?? '12'
  const dia = partes.find(p => p.type === 'day')?.value ?? '23'
  return `${ano}-${mes}-${dia}`
}

export function avisoParaData(dataIso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null
  try {
    formatarData(dataIso)
  } catch {
    return null
  }
  if (dataIso < '2026-11-01') {
    return 'Confira a data: ela é anterior a 01/11/2026.'
  }
  if (dataIso > dataHojeIso()) {
    return 'Confira a data: ela está no futuro.'
  }
  return null
}

async function decodificarImagem(arquivo: Blob): Promise<{
  fonte: CanvasImageSource
  largura: number
  altura: number
  liberar: () => void
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
      return {
        fonte: bmp,
        largura: bmp.width,
        altura: bmp.height,
        liberar: () => bmp.close(),
      }
    } catch {
      // Tenta via elemento Image abaixo
    }
  }
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Imagem inválida'))
      el.src = url
    })
    return {
      fonte: img,
      largura: img.naturalWidth,
      altura: img.naturalHeight,
      liberar: () => URL.revokeObjectURL(url),
    }
  } catch (erro) {
    URL.revokeObjectURL(url)
    throw erro
  }
}

function canvasParaJpeg(canvas: HTMLCanvasElement, qualidade: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Falha ao converter foto.'))),
      'image/jpeg',
      qualidade,
    )
  })
}

export async function prepararArquivoComprovante(
  arquivo: File,
): Promise<{ blob: Blob; extensao: 'jpg' | 'pdf' }> {
  const ehPdf = arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf')
  if (ehPdf) {
    if (arquivo.size === 0) throw new Error('O PDF selecionado está vazio.')
    if (arquivo.size > LIMITE_BYTES) {
      throw new Error('O PDF deve ter até 5 MB.')
    }
    return { blob: arquivo, extensao: 'pdf' }
  }

  const { fonte, largura, altura, liberar } = await decodificarImagem(arquivo)
  try {
    if (largura < 1 || altura < 1) throw new Error('Imagem inválida.')
    const maiorLado = Math.max(largura, altura)
    const escala = maiorLado > LADO_MAXIMO_PX ? LADO_MAXIMO_PX / maiorLado : 1
    const novaLargura = Math.max(1, Math.round(largura * escala))
    const novaAltura = Math.max(1, Math.round(altura * escala))

    const canvas = document.createElement('canvas')
    canvas.width = novaLargura
    canvas.height = novaAltura
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Não foi possível processar a imagem.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, novaLargura, novaAltura)
    ctx.drawImage(fonte, 0, 0, novaLargura, novaAltura)

    let blob = await canvasParaJpeg(canvas, 0.85)
    if (blob.size > LIMITE_BYTES) {
      blob = await canvasParaJpeg(canvas, 0.6)
    }
    if (blob.size > LIMITE_BYTES) {
      throw new Error('A foto ultrapassou 5 MB. Escolha outra imagem.')
    }
    return { blob, extensao: 'jpg' }
  } finally {
    liberar()
  }
}

export function ordenarPessoasParaPagador(pessoas: Pessoa[], euId: string): Pessoa[] {
  const eu = pessoas.find(p => p.id === euId)
  const restantes = pessoas.filter(p => p.id !== euId)
  return eu ? [eu, ...restantes] : restantes
}

export type CampoDespesaForm =
  | 'data'
  | 'descricao'
  | 'pagoPorId'
  | 'tipoDocumento'

export const ORDEM_CAMPOS_DESPESA: readonly CampoDespesaForm[] = [
  'data',
  'descricao',
  'pagoPorId',
  'tipoDocumento',
]

export function erroCampoData(data: string): string | null {
  if (!data) return 'Informe a data da despesa.'
  try {
    formatarData(data)
    return null
  } catch {
    return 'Informe uma data válida.'
  }
}

export function erroCampoDescricao(descricao: string): string | null {
  const limpa = descricao.trim()
  return !limpa || limpa.length > 200 ? 'Informe a descrição (até 200 caracteres).' : null
}

export function erroCampoPagoPor(pagoPorId: string): string | null {
  return !pagoPorId ? 'Escolha quem pagou.' : null
}

export function erroCampoTipoDocumento(
  tipoDocumento: TipoDocumento | '',
  temComprovante: boolean,
  textoComAnexo: string,
  textoSemAnexo: string,
): string | null {
  if (!tipoDocumento) return 'Escolha o tipo de documento.'
  if (temComprovante && tipoDocumento === 'sem_comprovante') return textoComAnexo
  if (!temComprovante && tipoDocumento !== 'sem_comprovante') return textoSemAnexo
  return null
}

/** Primeiro problema do formulário, na ordem da tela: tipo e valor, os demais campos e por fim os itens. */
export function primeiroErroFormulario(
  gasto: Gasto,
  prefixo: string,
  erros: Partial<Record<CampoDespesaForm, string>>,
  ids: Record<CampoDespesaForm, string>,
): { idCampo: string; mensagem: string } | null {
  const tipo = erroTipoGasto(gasto)
  if (tipo) return { idCampo: `${prefixo}-tipo-gasto`, mensagem: tipo }
  const valor = erroValorGasto(gasto)
  if (valor) return { idCampo: `${prefixo}-valor`, mensagem: valor }
  const campo = ORDEM_CAMPOS_DESPESA.find(c => Boolean(erros[c]))
  if (campo) return { idCampo: ids[campo], mensagem: erros[campo]! }
  return gasto.tipo === 'compra' ? primeiroErroItens(gasto.itens) : null
}

export function juntarDescritores(...ids: (string | undefined | false | null)[]): string | undefined {
  const validos = ids.filter((id): id is string => Boolean(id))
  return validos.length > 0 ? validos.join(' ') : undefined
}

export type AcoesLancar = {
  tirarFoto: () => void
  escolherArquivo: () => void
  digitar: () => void
}

type Props = {
  acoes: Ref<AcoesLancar>
  authId: string
  eu: Pessoa
  pessoas: Pessoa[]
  interrompido: boolean
  aoConcluirLancamento: () => void
}

type Modo = 'escolha' | 'enviando-arquivo' | 'lendo' | 'formulario'

const IDS_CAMPOS_LANCAR: Record<CampoDespesaForm, string> = {
  data: 'campo-data',
  descricao: 'campo-descricao',
  pagoPorId: 'campo-quem-pagou',
  tipoDocumento: 'campo-tipo-documento',
}

/** Vira um check verde quando a despesa é enviada e um x vermelho enquanto houver campo com erro. */
function BotaoEnviar({
  texto,
  salvando,
  enviada,
  faltaCampo = false,
  aoClicar,
}: {
  texto: string
  salvando: boolean
  enviada: boolean
  faltaCampo?: boolean
  aoClicar?: () => void
}) {
  const estado = enviada ? 'certo' : salvando ? 'enviando' : faltaCampo ? 'falta' : 'normal'
  const rotulo = { certo: 'Enviada', enviando: 'Enviando...', falta: texto, normal: texto }[estado]
  return (
    <button
      type={aoClicar ? 'button' : 'submit'}
      className="botao botao-primario botao-enviar"
      data-estado={estado}
      aria-label={rotulo}
      onClick={aoClicar}
      disabled={salvando}
    >
      {estado === 'certo' ? (
        <Icone nome="salvar" />
      ) : estado === 'falta' ? (
        <Icone nome="fechar" />
      ) : (
        rotulo
      )}
    </button>
  )
}

export function Lancar({ acoes, authId, eu, pessoas, interrompido, aoConcluirLancamento }: Props) {
  const [modo, setModo] = useState<Modo>('escolha')
  const [erroEscolha, setErroEscolha] = useState<string | null>(null)
  const [arquivoPendenteTentativa, setArquivoPendenteTentativa] = useState<File | null>(null)

  const [anexoPath, setAnexoPath] = useState<string | null>(null)
  const [avisoLeitura, setAvisoLeitura] = useState<string | null>(null)
  const [avisoEmAndamento, setAvisoEmAndamento] = useState<string | null>(null)
  const [pagadorLido, setPagadorLido] = useState<string | null>(null)

  const [gasto, setGasto] = useState(gastoVazio)
  const [data, setData] = useState('')
  const [descricao, setDescricao] = useState('')
  const [pagoPorId, setPagoPorId] = useState(eu.id)
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento | ''>('sem_comprovante')

  const [errosCampos, setErrosCampos] = useState<Partial<Record<CampoDespesaForm, string>>>({})
  const [erroFormulario, setErroFormulario] = useState<string | null>(null)
  const [parecidas, setParecidas] = useState<Despesa[]>([])
  const [salvando, setSalvando] = useState(false)
  const [enviada, setEnviada] = useState(false)

  const refCamera = useRef<HTMLInputElement>(null)
  const refArquivo = useRef<HTMLInputElement>(null)
  const pedidoLeituraRef = useRef(0)
  const timerLeituraRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const anexoNaoSalvoRef = useRef<string | null>(null)
  const idFormularioRef = useRef<string>(crypto.randomUUID())
  const enviandoRef = useRef(false)

  const opcoesPessoas = useMemo(() => ordenarPessoasParaPagador(pessoas, eu.id), [pessoas, eu.id])
  const mapaNomes = useMemo(() => new Map(pessoas.map(p => [p.id, p.nome])), [pessoas])

  function limparTimerLeitura() {
    if (timerLeituraRef.current !== null) {
      clearTimeout(timerLeituraRef.current)
      timerLeituraRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      pedidoLeituraRef.current++
      limparTimerLeitura()
      const pendente = anexoNaoSalvoRef.current
      if (pendente) {
        anexoNaoSalvoRef.current = null
        void apagarComprovante(pendente).catch(() => {})
      }
    }
  }, [])

  function limparErroSeCorrigido(campo: CampoDespesaForm, erroAtual: string | null) {
    if (erroAtual !== null) return
    setErrosCampos(atual => {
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

  function prepararNovoFormulario(comComprovante: boolean, caminho: string | null) {
    idFormularioRef.current = crypto.randomUUID()
    setAnexoPath(caminho)
    setGasto(gastoVazio())
    setData('')
    setDescricao('')
    setPagoPorId(eu.id)
    setPagadorLido(null)
    setTipoDocumento(comComprovante ? '' : 'sem_comprovante')
    setErrosCampos({})
    setErroFormulario(null)
    setAvisoEmAndamento(null)
    setParecidas([])
  }

  function iniciarSemComprovante() {
    setErroEscolha(null)
    setArquivoPendenteTentativa(null)
    setAvisoLeitura(null)
    setAvisoEmAndamento(null)
    prepararNovoFormulario(false, null)
    setModo('formulario')
  }

  const temRascunho =
    modo === 'enviando-arquivo' ||
    modo === 'lendo' ||
    (modo === 'formulario' &&
      Boolean(
        anexoPath ||
          !gastoIntocado(gasto) ||
          data ||
          descricao.trim() ||
          pagoPorId !== eu.id ||
          tipoDocumento !== 'sem_comprovante',
      ))

  useImperativeHandle(acoes, () => ({
    tirarFoto: () => {
      if (temRascunho) {
        setAvisoEmAndamento(
          'Você tem um lançamento em andamento. Envie ou cancele para usar outro comprovante.',
        )
        return
      }
      setAvisoEmAndamento(null)
      if (modo !== 'escolha') {
        setModo('escolha')
      }
      refCamera.current?.click()
    },
    escolherArquivo: () => {
      if (temRascunho) {
        setAvisoEmAndamento(
          'Você tem um lançamento em andamento. Envie ou cancele para usar outro comprovante.',
        )
        return
      }
      setAvisoEmAndamento(null)
      if (modo !== 'escolha') {
        setModo('escolha')
      }
      refArquivo.current?.click()
    },
    digitar: () => {
      setAvisoEmAndamento(null)
      if (!temRascunho && modo === 'escolha') iniciarSemComprovante()
    },
  }))

  async function processarArquivo(arquivo: File) {
    setErroEscolha(null)
    setAvisoEmAndamento(null)
    setArquivoPendenteTentativa(arquivo)
    setModo('enviando-arquivo')

    let caminhoEnviado: string
    try {
      const preparado = await prepararArquivoComprovante(arquivo)
      caminhoEnviado = await enviarComprovante(authId, preparado.blob, preparado.extensao)
    } catch (falha) {
      const msg = falha instanceof Error ? falha.message : 'Não foi possível enviar o arquivo.'
      setErroEscolha(msg)
      if (msg.includes('5 MB') || msg.includes('vazio') || msg.includes('inválida')) {
        setArquivoPendenteTentativa(null)
      }
      setModo('escolha')
      return
    }

    setArquivoPendenteTentativa(null)
    anexoNaoSalvoRef.current = caminhoEnviado
    prepararNovoFormulario(true, caminhoEnviado)
    setAvisoLeitura(null)
    setModo('lendo')

    const pedidoAtual = ++pedidoLeituraRef.current
    limparTimerLeitura()

    timerLeituraRef.current = setTimeout(() => {
      if (pedidoLeituraRef.current !== pedidoAtual) return
      pedidoLeituraRef.current++
      timerLeituraRef.current = null
      setAvisoLeitura(
        'A leitura demorou mais de 1 minuto. Preencha e confira os dados manualmente.',
      )
      setModo('formulario')
    }, 75_000)

    try {
      const leitura = await lerComprovante(caminhoEnviado)
      if (pedidoLeituraRef.current !== pedidoAtual) return
      limparTimerLeitura()
      pedidoLeituraRef.current++

      const lido = abrirGasto(
        leitura.descricao ?? '',
        leitura.valorCentavos,
        leitura.categoria,
        leitura.itens,
      )
      // Um Pix não diz se foi compra ou aluguel: só a pessoa sabe.
      const pixSemTipo =
        leitura.tipoDocumento === 'pix' && !leitura.categoria && !leitura.itens?.length
      setGasto(pixSemTipo ? { ...lido, tipo: '' } : lido)
      if (leitura.data) setData(leitura.data)
      if (leitura.descricao) setDescricao(leitura.descricao)
      setTipoDocumento(leitura.tipoDocumento ?? '')
      setPagadorLido(leitura.pagador)

      const nadaLido =
        leitura.valorCentavos === null &&
        !leitura.data &&
        !leitura.descricao &&
        !leitura.categoria &&
        !leitura.tipoDocumento &&
        !leitura.itens?.length
      if (leitura.somenteMarcados) {
        setAvisoLeitura(
          leitura.valorCentavos === null
            ? 'Há itens marcados à mão, mas não deu para somar. Preencha o valor.'
            : 'Somamos só os itens marcados à mão na nota. Confira o valor.',
        )
      } else if (leitura.ajusteCentavos) {
        const diferenca = formatarReais(Math.abs(leitura.ajusteCentavos))
        setAvisoLeitura(
          leitura.ajusteCentavos > 0
            ? `Os itens lidos somam ${diferenca} a menos que a nota. A diferença entrou como um item: confira.`
            : `Os itens lidos somavam ${diferenca} a mais que a nota. Repartimos como desconto: confira.`,
        )
      } else if (nadaLido) {
        setAvisoLeitura(
          'Não foi possível identificar os dados no comprovante. Preencha os campos abaixo.',
        )
      }
      setModo('formulario')
    } catch (falha) {
      if (pedidoLeituraRef.current !== pedidoAtual) return
      limparTimerLeitura()
      pedidoLeituraRef.current++
      const msg = falha instanceof Error ? falha.message : 'Não consegui ler o comprovante.'
      setAvisoLeitura(`${msg} Preencha os campos manualmente.`)
      setModo('formulario')
    }
  }

  function aoSelecionarArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    void processarArquivo(arquivo)
  }

  function aoSoltarArquivo(e: DragEvent) {
    e.preventDefault()
    const arquivo = e.dataTransfer.files[0]
    if (arquivo) void processarArquivo(arquivo)
  }

  function pularLeitura() {
    pedidoLeituraRef.current++
    limparTimerLeitura()
    setAvisoLeitura(null)
    setModo('formulario')
  }

  async function cancelarLancamento() {
    pedidoLeituraRef.current++
    limparTimerLeitura()
    const pendente = anexoNaoSalvoRef.current
    anexoNaoSalvoRef.current = null
    setAnexoPath(null)
    setParecidas([])
    setErrosCampos({})
    setErroFormulario(null)
    setAvisoLeitura(null)
    setAvisoEmAndamento(null)
    setModo('escolha')
    if (pendente) {
      await apagarComprovante(pendente).catch(() => {})
    }
  }

  async function enviarFormulario(ignorarDuplicidade: boolean) {
    if (enviandoRef.current) return
    setErroFormulario(null)

    const mapaErros: Partial<Record<CampoDespesaForm, string>> = {}
    const eData = erroCampoData(data)
    if (eData) mapaErros.data = eData
    const eDesc = erroCampoDescricao(descricao)
    if (eDesc) mapaErros.descricao = eDesc
    const ePago = erroCampoPagoPor(pagoPorId)
    if (ePago) mapaErros.pagoPorId = ePago
    const eTipo = erroCampoTipoDocumento(
      tipoDocumento,
      Boolean(anexoPath),
      'Escolha Nota ou cupom ou Pix para o comprovante enviado.',
      'Sem arquivo anexado, o tipo deve ser Sem comprovante.',
    )
    if (eTipo) mapaErros.tipoDocumento = eTipo

    const primeiroErro = primeiroErroFormulario(gasto, 'campo', mapaErros, IDS_CAMPOS_LANCAR)
    if (primeiroErro) {
      flushSync(() => {
        setErrosCampos(mapaErros)
        setErroFormulario(primeiroErro.mensagem)
        setGasto(marcarErrosGasto)
      })
      document.getElementById(primeiroErro.idCampo)?.focus()
      return
    }

    setErrosCampos({})
    const dados = {
      ...fecharGasto(gasto),
      data,
      descricao: descricao.trim(),
      pagoPorId,
      tipoDocumento: tipoDocumento as TipoDocumento,
    }

    enviandoRef.current = true
    setSalvando(true)
    try {
      if (!ignorarDuplicidade) {
        const ativas = await listarDespesasAtivas()
        const encontradas = ativas.filter(
          d => d.id !== idFormularioRef.current && saoParecidas(dados, d),
        )
        if (encontradas.length > 0) {
          setParecidas(encontradas)
          return
        }
      }

      anexoNaoSalvoRef.current = null
      await criarDespesa({
        id: idFormularioRef.current,
        pagoPorId: dados.pagoPorId,
        valorCentavos: dados.valorCentavos,
        data: dados.data,
        descricao: dados.descricao,
        categoria: dados.categoria,
        itens: dados.itens,
        tipoDocumento: dados.tipoDocumento,
        anexoPath,
      })

      setEnviada(true)
      await new Promise(resolve => setTimeout(resolve, TEMPO_CHECK_MS))
      prepararNovoFormulario(false, null)
      setAvisoLeitura(null)
      setModo('escolha')
      aoConcluirLancamento()
    } catch (falha) {
      setErroFormulario(
        falha instanceof Error ? falha.message : 'Não foi possível salvar a despesa.',
      )
    } finally {
      enviandoRef.current = false
      setSalvando(false)
      setEnviada(false)
    }
  }

  function aoSubmeter(e: FormEvent) {
    e.preventDefault()
    void enviarFormulario(false)
  }

  const avisoData = avisoParaData(data)

  const entradasArquivo = (
    <>
      <label hidden htmlFor="entrada-camera-lancar">
        Tirar foto
      </label>
      <input
        ref={refCamera}
        id="entrada-camera-lancar"
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        onChange={aoSelecionarArquivo}
      />
      <label hidden htmlFor="entrada-arquivo-lancar">
        Escolher arquivo
      </label>
      <input
        ref={refArquivo}
        id="entrada-arquivo-lancar"
        hidden
        type="file"
        accept="image/*,application/pdf"
        tabIndex={-1}
        onChange={aoSelecionarArquivo}
      />
    </>
  )

  // Quem já estava preenchendo não perde o que digitou: o banco avisa ao enviar.
  if (modo === 'escolha' && interrompido) {
    return (
      <div className="caixa-estado">
        <p>{LANCAMENTOS_INTERROMPIDOS}</p>
      </div>
    )
  }

  if (modo === 'escolha') {
    return (
      <section
        className="cartao area-soltar"
        aria-labelledby="titulo-lancar"
        onDragOver={e => e.preventDefault()}
        onDrop={aoSoltarArquivo}
      >
        {entradasArquivo}
        <h2 id="titulo-lancar" className="titulo-secao">
          Lançar despesa
        </h2>
        <p className="subtitulo-secao">
          Envie a foto ou o PDF da nota ou do Pix, ou digite o gasto manualmente.
        </p>
        <p className="subtitulo-secao so-largo">Você também pode arrastar o arquivo para cá.</p>

        <div className="pilha-botoes">
          <button
            type="button"
            className="botao botao-primario"
            onClick={() => refCamera.current?.click()}
          >
            <Icone nome="camera" />
            Tirar foto
          </button>

          <button
            type="button"
            className="botao botao-secundario"
            onClick={() => refArquivo.current?.click()}
          >
            <Icone nome="arquivo" />
            Escolher arquivo
          </button>

          <button
            type="button"
            className="botao botao-secundario"
            onClick={iniciarSemComprovante}
          >
            <Icone nome="digitar" />
            Digitar sem comprovante
          </button>
        </div>

        {erroEscolha && (
          <div className="pilha" style={{ marginTop: 14 }}>
            <div role="alert" className="alerta-erro">
              {erroEscolha}
            </div>
            {arquivoPendenteTentativa && (
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => void processarArquivo(arquivoPendenteTentativa)}
              >
                Tentar de novo
              </button>
            )}
          </div>
        )}
      </section>
    )
  }

  if (modo === 'enviando-arquivo') {
    return (
      <div className="caixa-estado" role="status">
        {entradasArquivo}
        {avisoEmAndamento && <div className="alerta-aviso">{avisoEmAndamento}</div>}
        <Carregando />
        <p>Enviando comprovante...</p>
      </div>
    )
  }

  if (modo === 'lendo') {
    return (
      <section className="caixa-estado" aria-live="polite">
        {entradasArquivo}
        {avisoEmAndamento && <div className="alerta-aviso">{avisoEmAndamento}</div>}
        <div className="pilha" role="status">
          <Carregando />
          <p>Lendo comprovante, pode levar até 1 minuto...</p>
        </div>
        <button type="button" className="botao botao-primario" onClick={pularLeitura}>
          Preencher sem esperar
        </button>
        <button
          type="button"
          className="botao botao-secundario"
          onClick={() => void cancelarLancamento()}
        >
          Cancelar
        </button>
      </section>
    )
  }

  return (
    <section className="cartao" aria-labelledby="titulo-conferir">
      {entradasArquivo}
      <h2 id="titulo-conferir" className="titulo-secao">
        Conferir e enviar
      </h2>

      <form className="pilha form-colunas" onSubmit={aoSubmeter} noValidate>
        {avisoEmAndamento && (
          <div role="status" className="alerta-aviso">
            {avisoEmAndamento}
          </div>
        )}

        {avisoLeitura && (
          <div role="status" className="alerta-aviso">
            {avisoLeitura}
          </div>
        )}

        <CamposGasto prefixo="campo" gasto={gasto} desativado={salvando} aoMudar={mudarGasto} />

        <div className="campo">
          <label htmlFor="campo-data">Data</label>
          <div className="entrada-data">
            <input
              id="campo-data"
              type="date"
              className={data ? undefined : 'data-vazia'}
              aria-invalid={errosCampos.data ? 'true' : undefined}
              aria-describedby={juntarDescritores(
                !data && 'ajuda-campo-data',
                errosCampos.data && 'erro-campo-data',
              )}
              value={data}
              onChange={e => {
                const nova = e.target.value
                setData(nova)
                setParecidas([])
                limparErroSeCorrigido('data', erroCampoData(nova))
              }}
              disabled={salvando}
            />
            {!data && (
              <span id="ajuda-campo-data" className="texto-data-vazia">
                Escolha a data
              </span>
            )}
          </div>
          {errosCampos.data && (
            <span id="erro-campo-data" className="erro-campo">
              {errosCampos.data}
            </span>
          )}
        </div>

        {avisoData && <div className="alerta-aviso">{avisoData}</div>}

        <div className="campo">
          <label htmlFor="campo-descricao">Descrição</label>
          <input
            id="campo-descricao"
            type="text"
            placeholder="Ex.: Mercado do centro"
            maxLength={200}
            value={descricao}
            aria-invalid={errosCampos.descricao ? 'true' : undefined}
            aria-describedby={juntarDescritores(errosCampos.descricao && 'erro-campo-descricao')}
            onChange={e => {
              const nova = e.target.value
              setDescricao(nova)
              limparErroSeCorrigido('descricao', erroCampoDescricao(nova))
            }}
            disabled={salvando}
          />
          {errosCampos.descricao && (
            <span id="erro-campo-descricao" className="erro-campo">
              {errosCampos.descricao}
            </span>
          )}
        </div>

        <div className="campo">
          <label htmlFor="campo-quem-pagou">Quem pagou</label>
          <select
            id="campo-quem-pagou"
            value={pagoPorId}
            aria-invalid={errosCampos.pagoPorId ? 'true' : undefined}
            aria-describedby={juntarDescritores(
              pagadorLido && 'aviso-pagador-lido',
              errosCampos.pagoPorId && 'erro-campo-quem-pagou',
            )}
            onChange={e => {
              const novo = e.target.value
              setPagoPorId(novo)
              setParecidas([])
              limparErroSeCorrigido('pagoPorId', erroCampoPagoPor(novo))
            }}
            disabled={salvando}
          >
            {opcoesPessoas.map(p => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
          {errosCampos.pagoPorId && (
            <span id="erro-campo-quem-pagou" className="erro-campo">
              {errosCampos.pagoPorId}
            </span>
          )}
          {pagadorLido && (
            <div id="aviso-pagador-lido" className="alerta-aviso">
              No comprovante: Pix enviado por {pagadorLido}. Confira quem pagou.
            </div>
          )}
        </div>

        <div className="campo">
          <label htmlFor="campo-tipo-documento">Tipo de documento</label>
          {anexoPath ? (
            <select
              id="campo-tipo-documento"
              value={tipoDocumento}
              aria-invalid={errosCampos.tipoDocumento ? 'true' : undefined}
              aria-describedby={juntarDescritores(
                errosCampos.tipoDocumento && 'erro-campo-tipo-documento',
              )}
              onChange={e => {
                const novo = e.target.value as TipoDocumento | ''
                setTipoDocumento(novo)
                limparErroSeCorrigido(
                  'tipoDocumento',
                  erroCampoTipoDocumento(
                    novo,
                    true,
                    'Escolha Nota ou cupom ou Pix para o comprovante enviado.',
                    'Sem arquivo anexado, o tipo deve ser Sem comprovante.',
                  ),
                )
              }}
              disabled={salvando}
            >
              <option value="">Escolha o tipo de documento</option>
              <option value="nota">Nota ou cupom</option>
              <option value="pix">Pix</option>
            </select>
          ) : (
            <input
              id="campo-tipo-documento"
              type="text"
              value="Sem comprovante"
              aria-invalid={errosCampos.tipoDocumento ? 'true' : undefined}
              aria-describedby={juntarDescritores(
                errosCampos.tipoDocumento && 'erro-campo-tipo-documento',
              )}
              disabled
            />
          )}
          {errosCampos.tipoDocumento && (
            <span id="erro-campo-tipo-documento" className="erro-campo">
              {errosCampos.tipoDocumento}
            </span>
          )}
        </div>

        {gasto.tipo === 'compra' && (
          <EditorItens
            itens={gasto.itens}
            mostrarErros={gasto.mostrarErros}
            totalNotaCentavos={gasto.totalNotaCentavos}
            desativado={salvando}
            aoMudar={itens => mudarGasto({ ...gasto, itens })}
          />
        )}

        {erroFormulario && (
          <div role="alert" className="alerta-erro">
            {erroFormulario}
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
            <div className="pilha-botoes">
              <BotaoEnviar
                texto="Enviar mesmo assim"
                salvando={salvando}
                enviada={enviada}
                aoClicar={() => void enviarFormulario(true)}
              />
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => setParecidas([])}
                disabled={salvando}
              >
                Voltar
              </button>
            </div>
          </div>
        ) : (
          <div className="pilha-botoes">
            <BotaoEnviar
              texto="Enviar"
              salvando={salvando}
              enviada={enviada}
              faltaCampo={
                gasto.mostrarErros &&
                primeiroErroFormulario(gasto, 'campo', errosCampos, IDS_CAMPOS_LANCAR) !== null
              }
            />
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => void cancelarLancamento()}
              disabled={salvando}
            >
              Cancelar
            </button>
          </div>
        )}
      </form>
    </section>
  )
}
