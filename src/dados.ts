import { createClient } from '@supabase/supabase-js'
import { emailDoUsuario, normalizarCodigo, normalizarUsuario } from './usuario.ts'

export type Situacao = 'pendente' | 'aprovada' | 'recusada'
export type Categoria =
  | 'aluguel'
  | 'alimentacao'
  | 'decoracao'
  | 'transporte'
  | 'casa_limpeza'
  | 'lazer'
  | 'outros'
  | 'bebidas'
  | 'higiene'
  | 'limpeza'
  | 'utilidades'
/** `casa_limpeza` só existe em despesas antigas, de quando a categoria era da nota. */
export type CategoriaItem = Exclude<Categoria, 'aluguel' | 'casa_limpeza'>
export type Unidade = 'un' | 'kg' | 'g' | 'l' | 'ml' | 'pct' | 'cx' | 'dz'

export type ItemDespesa = {
  nome: string
  /** Texto original da nota, quando o item foi lido de uma. */
  impresso?: string
  quantidade: number
  unidade: Unidade
  unitarioCentavos: number
  /** Já com o desconto do item. */
  totalCentavos: number
  categoria: CategoriaItem
}
export type TipoDocumento = 'nota' | 'pix' | 'sem_comprovante'

export type Familia = {
  id: string
  nome: string
}

export type Pessoa = {
  id: string
  authId: string | null
  nome: string
  familiaId: string
  pagante: boolean
  participaDasProprias: boolean
  /** Divide as despesas, mas não o aluguel. */
  isentoAluguel: boolean
  admin: boolean
}

export type Despesa = {
  id: string
  autorId: string
  pagoPorId: string
  valorCentavos: number
  data: string
  descricao: string
  categoria: Categoria
  itens: ItemDespesa[] | null
  tipoDocumento: TipoDocumento
  anexoPath: string | null
  situacao: Situacao
  motivoRecusa: string | null
  decididaEm: string | null
  criadaEm: string
  atualizadaEm: string
}

export type LeituraComprovante = {
  tipoDocumento: 'nota' | 'pix' | null
  valorCentavos: number | null
  data: string | null
  descricao: string | null
  categoria: Categoria | null
  itens?: (Omit<ItemDespesa, 'categoria'> & { categoria: CategoriaItem | null })[]
  ajusteCentavos?: number
  pagador: string | null
  somenteMarcados: boolean
}

export type Sessao = { authId: string }

export type NovaDespesa = {
  id: string
  pagoPorId: string
  valorCentavos: number
  data: string
  descricao: string
  categoria: Categoria
  itens: ItemDespesa[] | null
  tipoDocumento: TipoDocumento
  anexoPath: string | null
}

export type AtualizacaoDespesa = Omit<NovaDespesa, 'id'> & {
  reenviar?: boolean
}

export const CATEGORIAS_ITEM: readonly CategoriaItem[] = [
  'alimentacao',
  'bebidas',
  'higiene',
  'limpeza',
  'utilidades',
  'decoracao',
  'transporte',
  'lazer',
  'outros',
]

export const ROTULO_CATEGORIA: Record<Categoria, string> = {
  aluguel: 'Aluguel',
  alimentacao: 'Alimentação',
  decoracao: 'Decoração',
  transporte: 'Transporte',
  casa_limpeza: 'Casa e limpeza',
  lazer: 'Lazer',
  outros: 'Outros',
  bebidas: 'Bebidas',
  higiene: 'Higiene',
  limpeza: 'Limpeza',
  utilidades: 'Utilidades',
}

export const ROTULO_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  nota: 'Nota ou cupom',
  pix: 'Pix',
  sem_comprovante: 'Sem comprovante',
}

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  pendente: 'Pendente',
  aprovada: 'Aprovado',
  recusada: 'Recusado',
}

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'http://supabase.invalido'
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'chave-invalida'

const CHAVE_SESSAO = 'natal-sessao'
const supabase = createClient(supabaseUrl, supabaseAnonKey, { auth: { storageKey: CHAVE_SESSAO } })

type LinhaPessoa = {
  id: string
  auth_id: string | null
  nome: string
  familia_id: string
  pagante: boolean
  participa_das_proprias?: boolean
  isento_aluguel?: boolean
  admin: boolean
}

type LinhaDespesa = {
  id: string
  autor_id: string
  pago_por_id: string
  valor_centavos: number
  data: string
  descricao: string
  categoria: Categoria
  itens?: ItemDespesa[] | null
  tipo_documento: TipoDocumento
  anexo_path: string | null
  situacao: Situacao
  motivo_recusa: string | null
  decidida_em: string | null
  criada_em: string
  atualizada_em: string
}

function mapearPessoa(l: LinhaPessoa): Pessoa {
  return {
    id: l.id,
    authId: l.auth_id,
    nome: l.nome,
    familiaId: l.familia_id,
    pagante: l.pagante,
    participaDasProprias: Boolean(l.participa_das_proprias),
    isentoAluguel: Boolean(l.isento_aluguel),
    admin: l.admin,
  }
}

function mapearDespesa(l: LinhaDespesa): Despesa {
  return {
    id: l.id,
    autorId: l.autor_id,
    pagoPorId: l.pago_por_id,
    valorCentavos: l.valor_centavos,
    data: l.data,
    descricao: l.descricao,
    categoria: l.categoria,
    itens: l.itens ?? null,
    tipoDocumento: l.tipo_documento,
    anexoPath: l.anexo_path,
    situacao: l.situacao,
    motivoRecusa: l.motivo_recusa,
    decididaEm: l.decidida_em,
    criadaEm: l.criada_em,
    atualizadaEm: l.atualizada_em,
  }
}

type Configuracao = {
  aluguelTotalCentavos: number | null
  lancamentosAbertos: boolean
  aprovacaoPedidaEm: string | null
}

export type Assinatura = {
  pessoaId: string
  aprovou: boolean
  motivo: string | null
  respondidaEm: string
}

export type Fechamento = {
  lancamentosAbertos: boolean
  aprovacaoPedidaEm: string | null
  assinaturas: Assinatura[]
}

type Memoria = {
  familias?: Familia[]
  pessoas?: Pessoa[]
  despesas?: Despesa[]
  configuracao?: Configuracao
}

/**
 * Última resposta de cada lista, para a tela abrir na hora e se atualizar por trás.
 * Esquecer troca o objeto: uma busca que já estava a caminho grava no antigo e não volta com dado velho.
 */
let memoria: Memoria = {}
export const dadosEmMemoria = (): Readonly<Memoria> => memoria

function esquecerDespesas() {
  memoria = { ...memoria, despesas: undefined }
}

export async function obterSessao(): Promise<Sessao | null> {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.user) return null
  return { authId: data.session.user.id }
}

export function aoMudarSessao(ouvinte: (sessao: Sessao | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_evento, sessao) => {
    if (!sessao) memoria = {}
    ouvinte(sessao?.user ? { authId: sessao.user.id } : null)
  })
  return () => data.subscription.unsubscribe()
}

export async function entrarComCodigo(usuario: string, codigo: string): Promise<Sessao> {
  const usuarioLimpo = normalizarUsuario(usuario)
  const codigoLimpo = normalizarCodigo(codigo)
  if (!usuarioLimpo || !codigoLimpo) {
    throw new Error('Informe o usuário e o código.')
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailDoUsuario(usuarioLimpo),
    password: codigoLimpo,
  })
  if (error) {
    const msg = error.message.toLowerCase()
    if (error.status === 400 || msg.includes('invalid') || msg.includes('credentials')) {
      throw new Error('Usuário ou código incorreto.')
    }
    throw new Error('Não foi possível conectar. Tente novamente.')
  }
  if (!data.user) {
    throw new Error('Usuário ou código incorreto.')
  }
  return { authId: data.user.id }
}

/** Confere o código atual antes de trocar: um aparelho esquecido aberto não basta para mudar o acesso. */
export async function trocarCodigo(atual: string, novo: string): Promise<void> {
  const semConexao = 'Não foi possível conectar. Tente novamente.'
  const { data } = await supabase.auth.getSession()
  const email = data.session?.user.email
  if (!email) throw new Error('Entre novamente para mudar o código.')

  const conferencia = await supabase.auth.signInWithPassword({
    email,
    password: normalizarCodigo(atual),
  })
  if (conferencia.error) {
    if (conferencia.error.status === 429) {
      throw new Error('Muitas tentativas. Espere alguns minutos e tente de novo.')
    }
    throw new Error(
      conferencia.error.code === 'invalid_credentials' ? 'Código atual incorreto.' : semConexao,
    )
  }

  const { error } = await supabase.auth.updateUser({ password: normalizarCodigo(novo) })
  if (!error) return
  if (error.code === 'same_password') throw new Error('O novo código é igual ao atual.')
  if (error.code === 'weak_password') throw new Error('Código fácil de adivinhar. Escolha outro.')
  throw new Error(error.status ? 'Não foi possível mudar o código. Tente novamente.' : semConexao)
}

export async function sairDaConta(): Promise<void> {
  // Apaga primeiro do aparelho: signOut mantém a sessão salva quando a rede falha.
  localStorage.removeItem(CHAVE_SESSAO)
  memoria = {}
  await supabase.auth.signOut({ scope: 'local' })
}

export async function listarFamilias(): Promise<Familia[]> {
  const destino = memoria
  const { data, error } = await supabase
    .from('familias')
    .select('*')
    .order('nome', { ascending: true })
  if (error || !data) {
    throw new Error('Não foi possível carregar as famílias.')
  }
  return (destino.familias = data as Familia[])
}

export async function listarPessoas(): Promise<Pessoa[]> {
  const destino = memoria
  const { data, error } = await supabase.from('pessoas').select('*').order('nome', { ascending: true })
  if (error || !data) {
    throw new Error('Não foi possível carregar as pessoas.')
  }
  return (destino.pessoas = (data as LinhaPessoa[]).map(mapearPessoa))
}

export async function listarDespesas(): Promise<Despesa[]> {
  const destino = memoria
  const { data, error } = await supabase
    .from('despesas')
    .select('*')
    .order('criada_em', { ascending: false })
    .order('data', { ascending: false })
  if (error || !data) {
    throw new Error('Não foi possível carregar as despesas.')
  }
  return (destino.despesas = (data as LinhaDespesa[]).map(mapearDespesa))
}

export async function listarDespesasAtivas(): Promise<Despesa[]> {
  const { data, error } = await supabase
    .from('despesas')
    .select('*')
    .in('situacao', ['pendente', 'aprovada'])
  if (error || !data) {
    throw new Error('Não foi possível verificar despesas parecidas.')
  }
  return (data as LinhaDespesa[]).map(mapearDespesa)
}

export async function enviarComprovante(
  authId: string,
  arquivo: Blob,
  extensao: 'jpg' | 'pdf',
): Promise<string> {
  const caminho = `${authId}/${crypto.randomUUID()}.${extensao}`
  const contentType = extensao === 'pdf' ? 'application/pdf' : 'image/jpeg'
  const { error } = await supabase.storage
    .from('comprovantes')
    .upload(caminho, arquivo, { contentType, upsert: false })
  if (error) {
    throw new Error('Não foi possível enviar o comprovante.')
  }
  return caminho
}

export async function apagarComprovante(caminho: string): Promise<void> {
  const { error } = await supabase.storage.from('comprovantes').remove([caminho])
  if (error) {
    throw new Error('Não foi possível apagar o comprovante.')
  }
}

export async function lerComprovante(caminho: string): Promise<LeituraComprovante> {
  const { data, error } = await supabase.functions.invoke<LeituraComprovante>('ler-comprovante', {
    body: { caminho },
  })
  if (error || !data) {
    let detalhe = 'Não consegui ler o comprovante.'
    const ctx = (error as { context?: { json?: () => Promise<{ erro?: string }> } } | null)?.context
    if (ctx && typeof ctx.json === 'function') {
      const corpo = await ctx.json().catch(() => null)
      if (corpo?.erro) detalhe = corpo.erro
    }
    throw new Error(detalhe)
  }
  return data
}

export async function criarUrlComprovante(caminho: string): Promise<string> {
  const { data, error } = await supabase.storage.from('comprovantes').createSignedUrl(caminho, 60)
  if (error || !data?.signedUrl) {
    throw new Error('Não foi possível gerar o link do comprovante.')
  }
  return data.signedUrl
}

/** Links dos desenhos, por pessoa. Quem não tem desenho fica de fora. */
export async function criarUrlsAvatares(pessoaIds: string[]): Promise<Map<string, string>> {
  const { data, error } = await supabase.storage
    .from('avatares')
    .createSignedUrls(pessoaIds.map(id => `${id}.webp`), 86_400)
  if (error) throw new Error('Não foi possível carregar os desenhos.')
  return new Map(
    data.flatMap(item =>
      item.path && item.signedUrl ? [[item.path.replace('.webp', ''), item.signedUrl]] : [],
    ),
  )
}

export const LANCAMENTOS_INTERROMPIDOS =
  'O administrador interrompeu os lançamentos. Se faltou alguma despesa, fale com ele.'

export async function criarDespesa(nova: NovaDespesa): Promise<void> {
  const { error } = await supabase.from('despesas').insert({
    id: nova.id,
    pago_por_id: nova.pagoPorId,
    valor_centavos: nova.valorCentavos,
    data: nova.data,
    descricao: nova.descricao,
    categoria: nova.categoria,
    itens: nova.itens,
    tipo_documento: nova.tipoDocumento,
    anexo_path: nova.anexoPath,
  })
  esquecerDespesas()
  if (error) {
    if (error.code === '23505') {
      await atualizarDespesa(nova.id, {
        pagoPorId: nova.pagoPorId,
        valorCentavos: nova.valorCentavos,
        data: nova.data,
        descricao: nova.descricao,
        categoria: nova.categoria,
        itens: nova.itens,
        tipoDocumento: nova.tipoDocumento,
        anexoPath: nova.anexoPath,
      })
      return
    }
    // O banco recusa a inclusão quando o administrador interrompeu os lançamentos.
    if (error.code === '42501') throw new Error(LANCAMENTOS_INTERROMPIDOS)
    throw new Error('Não foi possível salvar a despesa. Tente novamente.')
  }
}

export async function atualizarDespesa(id: string, dados: AtualizacaoDespesa): Promise<Despesa> {
  const { data, error } = await supabase
    .from('despesas')
    .update({
      pago_por_id: dados.pagoPorId,
      valor_centavos: dados.valorCentavos,
      data: dados.data,
      descricao: dados.descricao,
      categoria: dados.categoria,
      itens: dados.itens,
      tipo_documento: dados.tipoDocumento,
      anexo_path: dados.anexoPath,
      ...(dados.reenviar ? { situacao: 'pendente' as const } : {}),
    })
    .eq('id', id)
    .select('*')
    .single()
  esquecerDespesas()
  if (error || !data) {
    throw new Error('Não foi possível salvar as alterações.')
  }
  return mapearDespesa(data as LinhaDespesa)
}

export async function obterConfiguracao(): Promise<Configuracao> {
  const destino = memoria
  const { data, error } = await supabase.from('configuracao').select('*').eq('id', true).single()
  if (error || !data) {
    throw new Error('Não foi possível carregar os dados do aluguel.')
  }
  const linha = data as { aluguel_total_centavos: number | null; lancamentos_abertos?: boolean; aprovacao_pedida_em?: string | null }
  return (destino.configuracao = {
    aluguelTotalCentavos: linha.aluguel_total_centavos,
    lancamentosAbertos: linha.lancamentos_abertos !== false,
    aprovacaoPedidaEm: linha.aprovacao_pedida_em ?? null,
  })
}

export async function obterFechamento(): Promise<Fechamento> {
  const { lancamentosAbertos, aprovacaoPedidaEm } = await obterConfiguracao()
  if (!aprovacaoPedidaEm) return { lancamentosAbertos, aprovacaoPedidaEm, assinaturas: [] }
  const { data, error } = await supabase
    .from('assinaturas')
    .select('*')
    .eq('pedida_em', aprovacaoPedidaEm)
  if (error || !data) throw new Error('Não foi possível carregar as assinaturas.')
  const linhas = data as { pessoa_id: string; aprovou: boolean; motivo: string | null; respondida_em: string }[]
  return {
    lancamentosAbertos,
    aprovacaoPedidaEm,
    assinaturas: linhas.map(l => ({
      pessoaId: l.pessoa_id,
      aprovou: l.aprovou,
      motivo: l.motivo,
      respondidaEm: l.respondida_em,
    })),
  }
}

export async function pedirAprovacaoContas(): Promise<void> {
  const { error } = await supabase.rpc('pedir_aprovacao')
  if (error) {
    throw new Error('Não foi possível pedir a aprovação. Confira se ainda há despesas pendentes.')
  }
}

export async function responderContas(
  rodada: string,
  aprova: boolean,
  motivo: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('responder_contas', { rodada, aprova, motivo_recusa: motivo })
  if (error?.code === 'P0002') {
    throw new Error('As contas mudaram. Aguarde o administrador pedir a aprovação de novo.')
  }
  if (error) throw new Error('Não foi possível registrar sua resposta. Tente novamente.')
}

export async function salvarLancamentosAbertos(abertos: boolean): Promise<void> {
  const { data, error } = await supabase
    .from('configuracao')
    .update({ lancamentos_abertos: abertos })
    .eq('id', true)
    .select('*')
  memoria = { ...memoria, configuracao: undefined }
  if (error || !data?.length) {
    throw new Error('Não foi possível mudar os lançamentos. Tente novamente.')
  }
}

export async function salvarAluguelTotal(aluguelTotalCentavos: number | null): Promise<number | null> {
  const { data, error } = await supabase
    .from('configuracao')
    .update({ aluguel_total_centavos: aluguelTotalCentavos })
    .eq('id', true)
    .select('*')
    .single()
  memoria = { ...memoria, configuracao: undefined }
  if (error || !data) {
    throw new Error('Não foi possível salvar o valor do aluguel.')
  }
  return (data as { aluguel_total_centavos: number | null }).aluguel_total_centavos
}

export async function contarPendentes(): Promise<number> {
  const { data, error } = await supabase.from('despesas').select('id').eq('situacao', 'pendente')
  if (error || !data) return 0
  return data.length
}

export type ResultadoDecisao = { mudou: false; despesa: Despesa } | { mudou: true }

export async function aprovarDespesa(id: string, atualizadaEm: string): Promise<ResultadoDecisao> {
  const { data, error } = await supabase
    .from('despesas')
    .update({ situacao: 'aprovada' })
    .eq('id', id)
    .eq('situacao', 'pendente')
    .eq('atualizada_em', atualizadaEm)
    .select('*')
  esquecerDespesas()
  if (error) {
    throw new Error('Não foi possível aprovar a despesa. Tente novamente.')
  }
  if (!data || data.length === 0) {
    return { mudou: true }
  }
  return { mudou: false, despesa: mapearDespesa(data[0] as LinhaDespesa) }
}

export async function recusarDespesa(
  id: string,
  atualizadaEm: string,
  motivoRecusa: string,
  situacaoEsperada: 'pendente' | 'aprovada' = 'pendente',
): Promise<ResultadoDecisao> {
  const motivoLimpo = motivoRecusa.trim()
  if (!motivoLimpo) {
    throw new Error('Informe o motivo da recusa.')
  }
  const { data, error } = await supabase
    .from('despesas')
    .update({ situacao: 'recusada', motivo_recusa: motivoLimpo })
    .eq('id', id)
    .eq('situacao', situacaoEsperada)
    .eq('atualizada_em', atualizadaEm)
    .select('*')
  esquecerDespesas()
  if (error) {
    throw new Error('Não foi possível recusar a despesa. Tente novamente.')
  }
  if (!data || data.length === 0) {
    return { mudou: true }
  }
  return { mudou: false, despesa: mapearDespesa(data[0] as LinhaDespesa) }
}

export async function excluirDespesa(id: string, anexoPath: string | null): Promise<void> {
  const { data, error } = await supabase.from('despesas').delete().eq('id', id).select('id')
  esquecerDespesas()
  if (error || !data || data.length === 0) {
    throw new Error('Não foi possível excluir a despesa.')
  }
  if (anexoPath) {
    await apagarComprovante(anexoPath).catch(() => {})
  }
}
