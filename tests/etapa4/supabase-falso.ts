import { deflateSync } from 'node:zlib'
import type { Page, Route } from '@playwright/test'
import type { Categoria, ItemDespesa, LeituraComprovante } from '../../src/dados.ts'
import { emailDoUsuario } from '../../src/usuario.ts'

type CategoriaBanco = Categoria

export type SituacaoBanco = 'pendente' | 'aprovada' | 'recusada'
export type TipoDocumentoBanco = 'nota' | 'pix' | 'sem_comprovante'

export type FamiliaLinha = { id: string; nome: string }
export type PessoaLinha = {
  id: string
  auth_id: string | null
  nome: string
  familia_id: string
  pagante: boolean
  participa_das_proprias: boolean
  isento_aluguel?: boolean
  admin: boolean
}
export type DespesaLinha = {
  id: string
  autor_id: string
  pago_por_id: string
  valor_centavos: number
  data: string
  descricao: string
  categoria: CategoriaBanco
  itens?: ItemDespesa[] | null
  tipo_documento: TipoDocumentoBanco
  anexo_path: string | null
  situacao: SituacaoBanco
  motivo_recusa: string | null
  decidida_em: string | null
  criada_em: string
  atualizada_em: string
}
export type ConfiguracaoLinha = {
  id: boolean
  aluguel_total_centavos: number | null
  lancamentos_abertos?: boolean
  aprovacao_pedida_em?: string | null
}
export type AssinaturaLinha = {
  pessoa_id: string
  pedida_em: string
  aprovou: boolean
  motivo: string | null
  respondida_em: string
}
export type LeituraResposta = {
  tipoDocumento: 'nota' | 'pix' | null
  valorCentavos: number | null
  data: string | null
  descricao: string | null
  categoria: CategoriaBanco | null
  itens?: LeituraComprovante['itens']
  ajusteCentavos?: number
  pagador?: string | null
  somenteMarcados?: boolean
}

/** Mesma regra do banco: os itens somam o valor e aluguel não tem itens. */
const itensFecham = (d: Partial<DespesaLinha>) =>
  !d.itens ||
  (d.categoria !== 'aluguel' && d.itens.reduce((s, i) => s + i.totalCentavos, 0) === d.valor_centavos)

export const IDS = {
  familiaMar: '10000000-0000-4000-8000-000000000001',
  familiaSol: '10000000-0000-4000-8000-000000000002',
  authBia: '20000000-0000-4000-8000-000000000001',
  authCaio: '20000000-0000-4000-8000-000000000002',
  authDuda: '20000000-0000-4000-8000-000000000003',
  pessoaBia: '30000000-0000-4000-8000-000000000001',
  pessoaCaio: '30000000-0000-4000-8000-000000000002',
  pessoaDuda: '30000000-0000-4000-8000-000000000003',
  pessoaEnzo: '30000000-0000-4000-8000-000000000004',
} as const

export const CONTAS_FICTICIAS = {
  bia: { usuario: 'biaaraujo', codigo: 'ABCD2345', authId: IDS.authBia, pessoaId: IDS.pessoaBia },
  caio: { usuario: 'caiolima', codigo: 'HJKL6789', authId: IDS.authCaio, pessoaId: IDS.pessoaCaio },
  duda: { usuario: 'dudanunes', codigo: 'MNPR3456', authId: IDS.authDuda, pessoaId: IDS.pessoaDuda },
} as const

const cabecalhosCors: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': '*',
  // Sem este cabeçalho o cliente não lê o código do erro, como no servidor real.
  'x-supabase-api-version': '2024-01-01',
}

export type ArquivoArmazenado = {
  caminho: string
  contentType: string
  bytes: Buffer
}

export type RespostaLeituraSimulada =
  | { status?: 200; corpo: LeituraResposta }
  | { status: number; erro: string }

export async function instalarSupabaseFalso(page: Page) {
  const familias: FamiliaLinha[] = [
    { id: IDS.familiaMar, nome: 'Família Mar' },
    { id: IDS.familiaSol, nome: 'Família Sol' },
  ]
  const pessoas: PessoaLinha[] = [
    { id: IDS.pessoaBia, auth_id: IDS.authBia, nome: 'Bia Araújo', familia_id: IDS.familiaMar, pagante: true, participa_das_proprias: false, admin: false },
    { id: IDS.pessoaCaio, auth_id: IDS.authCaio, nome: 'Caio Lima', familia_id: IDS.familiaSol, pagante: true, participa_das_proprias: false, admin: true },
    { id: IDS.pessoaDuda, auth_id: IDS.authDuda, nome: 'Duda Nunes', familia_id: IDS.familiaSol, pagante: true, participa_das_proprias: false, admin: false },
    { id: IDS.pessoaEnzo, auth_id: null, nome: 'Enzo Mar', familia_id: IDS.familiaMar, pagante: false, participa_das_proprias: false, admin: false },
  ]
  const despesas: DespesaLinha[] = []
  const assinaturas: AssinaturaLinha[] = []
  const configuracao: ConfiguracaoLinha[] = [{ id: true, aluguel_total_centavos: null }]

  const contasPorEmail = new Map<string, { authId: string; email: string; codigo: string }>()
  for (const conta of Object.values(CONTAS_FICTICIAS)) {
    const email = emailDoUsuario(conta.usuario)
    contasPorEmail.set(email, { authId: conta.authId, email, codigo: conta.codigo })
  }
  const tokens = new Map<string, { authId: string; email: string }>()
  const arquivos = new Map<string, ArquivoArmazenado>()
  const arquivosEnviados: ArquivoArmazenado[] = []
  const arquivosApagados: string[] = []
  const urlsAssinadas: { caminho: string; expiresIn: number }[] = []
  const leiturasSolicitadas: string[] = []
  const operacoes: string[] = []
  const patchesDespesas: { url: string; corpo: Partial<DespesaLinha> }[] = []

  let relogioSeq = 1
  const proximoInstante = () => {
    const seg = String(relogioSeq++).padStart(4, '0')
    return `2026-12-23T12:00:00.${seg}Z`
  }

  const estado = {
    familias,
    pessoas,
    despesas,
    assinaturas,
    configuracao,
    arquivos,
    arquivosEnviados,
    arquivosApagados,
    urlsAssinadas,
    leiturasSolicitadas,
    operacoes,
    patchesDespesas,
    falharLoginRede: false,
    pessoasComDesenho: [] as string[],
    falharImagemDesenho: false,
    falharTrocaCodigo: false,
    falharListarPessoas: false,
    falharListarFamilias: false,
    falharListarDespesas: false,
    falharObterConfiguracao: false,
    falharSalvarConfiguracao: false,
    falharInsertDespesaRede: false,
    falharUpdateDespesa: false,
    forcar23505NoProximoInsert: false,
    atrasoInsertMs: 0,
    aguardarAntesDeInsert: null as (() => Promise<void>) | null,
    aguardarAntesDeUpdateDespesa: null as (() => Promise<void>) | null,
    aoLerComprovante: async (_caminho: string): Promise<RespostaLeituraSimulada> => ({
      status: 200,
      corpo: {
        tipoDocumento: 'nota',
        valorCentavos: 4590,
        data: '2026-12-23',
        descricao: 'Padaria da Praia',
        categoria: 'alimentacao',
      },
    }),
  }

  function responderJson(route: Route, status: number, corpo: unknown) {
    return route.fulfill({
      status,
      headers: { ...cabecalhosCors, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    })
  }

  function autenticar(route: Route): { authId: string; pessoa: PessoaLinha | undefined } | null {
    const auth = route.request().headers()['authorization'] ?? ''
    const m = /^Bearer\s+(.+)$/i.exec(auth)
    if (!m) return null
    const sessao = tokens.get(m[1]!)
    if (!sessao) return null
    const pessoa = pessoas.find(p => p.auth_id === sessao.authId)
    return { authId: sessao.authId, pessoa }
  }

  function filtrarLinhas<T extends Record<string, unknown>>(linhas: T[], url: URL): T[] {
    let resultado = [...linhas]
    for (const [chave, valor] of url.searchParams.entries()) {
      if (chave === 'select' || chave === 'order' || chave === 'columns') continue
      if (valor.startsWith('eq.')) {
        const esperado = valor.slice(3)
        resultado = resultado.filter(l => String(l[chave]) === esperado)
      } else if (valor.startsWith('neq.')) {
        const recusado = valor.slice(4)
        resultado = resultado.filter(l => String(l[chave]) !== recusado)
      } else if (valor.startsWith('in.(') && valor.endsWith(')')) {
        const opcoes = valor
          .slice(4, -1)
          .split(',')
          .map(s => s.replace(/^"|"$/g, ''))
        resultado = resultado.filter(l => opcoes.includes(String(l[chave])))
      }
    }
    const ordens = url.searchParams.get('order')
    if (ordens) {
      const criterios = ordens.split(',').map(item => {
        const [campo, dir] = item.split('.')
        return { campo: campo!, desc: dir === 'desc' }
      })
      resultado.sort((a, b) => {
        for (const { campo, desc } of criterios) {
          const va = String(a[campo] ?? '')
          const vb = String(b[campo] ?? '')
          if (va === vb) continue
          const cmp = va < vb ? -1 : 1
          return desc ? -cmp : cmp
        }
        return 0
      })
    }
    return resultado
  }

  function responderTabela(route: Route, linhas: unknown[], statusLista = 200) {
    const accept = route.request().headers()['accept'] ?? ''
    if (accept.includes('application/vnd.pgrst.object+json')) {
      if (linhas.length === 1) return responderJson(route, 200, linhas[0])
      return responderJson(route, 406, {
        code: 'PGRST116',
        details: 'The result contains 0 rows',
        hint: null,
        message: 'JSON object requested, multiple (or no) rows returned',
      })
    }
    return responderJson(route, statusLista, linhas)
  }

  await page.context().route('http://supabase.test/storage/v1/object/sign/comprovantes/**', async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    const caminho = decodeURIComponent(
      new URL(route.request().url()).pathname.replace('/storage/v1/object/sign/comprovantes/', ''),
    )
    const item = arquivos.get(caminho)
    return route.fulfill({
      status: 200,
      headers: { ...cabecalhosCors, 'content-type': item?.contentType ?? 'text/plain' },
      body: item?.bytes ?? Buffer.from('comprovante'),
    })
  })

  await page.route('http://supabase.test/**', async route => {
    const req = route.request()
    const metodo = req.method()
    const url = new URL(req.url())

    if (metodo === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: cabecalhosCors })
    }

    if (url.pathname === '/auth/v1/token') {
      if (estado.falharLoginRede) {
        return route.abort('failed')
      }
      const corpo = JSON.parse(req.postData() ?? '{}') as { email?: string; password?: string; refresh_token?: string }
      const grant = url.searchParams.get('grant_type')
      if (grant === 'refresh_token' && corpo.refresh_token) {
        const existente = tokens.get(corpo.refresh_token)
        if (existente) {
          return responderJson(route, 200, {
            access_token: corpo.refresh_token,
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: corpo.refresh_token,
            user: { id: existente.authId, aud: 'authenticated', role: 'authenticated', email: existente.email },
          })
        }
      }
      const conta = corpo.email ? contasPorEmail.get(corpo.email) : undefined
      if (!conta || conta.codigo !== corpo.password) {
        return responderJson(route, 400, {
          code: 'invalid_credentials',
          error: 'invalid_grant',
          error_description: 'Invalid login credentials',
          msg: 'Invalid login credentials',
        })
      }
      const token = `tok-${conta.authId}-${relogioSeq++}`
      tokens.set(token, { authId: conta.authId, email: conta.email })
      return responderJson(route, 200, {
        access_token: token,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: token,
        user: { id: conta.authId, aud: 'authenticated', role: 'authenticated', email: conta.email },
      })
    }

    if (url.pathname === '/auth/v1/user') {
      const auth = autenticar(route)
      if (!auth) return responderJson(route, 401, { message: 'Sem sessão' })
      if (metodo === 'PUT') {
        if (estado.falharTrocaCodigo) return route.abort('failed')
        const { password } = JSON.parse(req.postData() ?? '{}') as { password: string }
        const conta = [...contasPorEmail.values()].find(c => c.authId === auth.authId)!
        if (conta.codigo === password) {
          return responderJson(route, 422, { code: 'same_password', message: 'New password should be different from the old password.' })
        }
        conta.codigo = password
      }
      return responderJson(route, 200, { id: auth.authId, aud: 'authenticated', role: 'authenticated' })
    }

    if (url.pathname === '/auth/v1/logout') {
      const cab = req.headers()['authorization'] ?? ''
      const m = /^Bearer\s+(.+)$/i.exec(cab)
      if (m) tokens.delete(m[1]!)
      return route.fulfill({ status: 204, headers: cabecalhosCors })
    }

    if (url.pathname === '/functions/v1/ler-comprovante') {
      const auth = autenticar(route)
      if (!auth?.pessoa) return responderJson(route, 401, { erro: 'Entre novamente.' })
      const corpo = JSON.parse(req.postData() ?? '{}') as { caminho?: string }
      const caminho = corpo.caminho ?? ''
      leiturasSolicitadas.push(caminho)
      operacoes.push(`ler:${caminho}`)
      const resp = await estado.aoLerComprovante(caminho)
      if ('erro' in resp) {
        return responderJson(route, resp.status, { erro: resp.erro })
      }
      return responderJson(route, resp.status ?? 200, resp.corpo)
    }

    if (url.pathname === '/storage/v1/object/sign/avatares') {
      const { paths } = JSON.parse(req.postData() ?? '{}') as { paths: string[] }
      return responderJson(route, 200, paths.map(path =>
        estado.pessoasComDesenho.includes(path.replace('.webp', ''))
          ? { path, signedURL: `/object/sign/avatares/${path}?token=t`, error: null }
          : { path, signedURL: null, error: 'Either the object does not exist or you do not have access to it' },
      ))
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/avatares/')) {
      if (estado.falharImagemDesenho) return route.abort('failed')
      return route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="teal"/></svg>',
      })
    }

    if (url.pathname.startsWith('/storage/v1/object/sign/comprovantes/')) {
      if (metodo === 'GET') return route.fallback()
      const auth = autenticar(route)
      if (!auth?.pessoa) return responderJson(route, 403, { error: 'Forbidden', message: 'Sem permissão' })
      const caminho = decodeURIComponent(url.pathname.replace('/storage/v1/object/sign/comprovantes/', ''))
      const corpo = JSON.parse(req.postData() ?? '{}') as { expiresIn?: number }
      const pasta = caminho.split('/')[0]
      const ehAutorDespesa = despesas.some(d => d.anexo_path === caminho && d.autor_id === auth.pessoa!.id)
      if (!auth.pessoa.admin && pasta !== auth.authId && !ehAutorDespesa) {
        return responderJson(route, 403, { error: 'Forbidden', message: 'Sem permissão' })
      }
      urlsAssinadas.push({ caminho, expiresIn: corpo.expiresIn ?? 0 })
      operacoes.push(`sign:${caminho}`)
      return responderJson(route, 200, {
        signedURL: `/object/sign/comprovantes/${caminho}?token=assinado-${corpo.expiresIn ?? 0}s`,
      })
    }

    if (url.pathname === '/storage/v1/object/comprovantes' && metodo === 'DELETE') {
      const auth = autenticar(route)
      if (!auth?.pessoa) return responderJson(route, 403, { error: 'Forbidden', message: 'Sem permissão' })
      const corpo = JSON.parse(req.postData() ?? '{}') as { prefixes?: string[] }
      const removidos: { name: string }[] = []
      for (const caminho of corpo.prefixes ?? []) {
        const emAprovada = despesas.some(d => d.anexo_path === caminho && d.situacao === 'aprovada')
        const pasta = caminho.split('/')[0]
        const ehAutor = despesas.some(d => d.anexo_path === caminho && d.autor_id === auth.pessoa!.id)
        const permitido = auth.pessoa.admin || ((pasta === auth.authId || ehAutor) && !emAprovada)
        if (permitido) {
          arquivos.delete(caminho)
          arquivosApagados.push(caminho)
          operacoes.push(`delete-storage:${caminho}`)
          removidos.push({ name: caminho })
        }
      }
      return responderJson(route, 200, removidos)
    }

    if (url.pathname.startsWith('/storage/v1/object/comprovantes/') && (metodo === 'POST' || metodo === 'PUT')) {
      const auth = autenticar(route)
      if (!auth?.pessoa) return responderJson(route, 403, { error: 'Forbidden', message: 'Sem permissão' })
      const caminho = decodeURIComponent(url.pathname.replace('/storage/v1/object/comprovantes/', ''))
      const valido = new RegExp(`^${auth.authId}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|pdf)$`, 'i').test(caminho)
      const bruto = req.postDataBuffer() ?? Buffer.alloc(0)
      let bytes = bruto
      let contentType = req.headers()['content-type'] ?? ''
      if (contentType.toLowerCase().startsWith('multipart/form-data')) {
        const form = await new Request(req.url(), {
          method: 'POST',
          headers: { 'content-type': contentType },
          body: new Uint8Array(bruto),
        }).formData()
        for (const valor of form.values()) {
          if (valor instanceof Blob) {
            contentType = valor.type
            bytes = Buffer.from(await valor.arrayBuffer())
            break
          }
        }
      }
      if (!valido || bytes.length > 5_242_880) {
        return responderJson(route, 400, { error: 'Invalid', message: 'Arquivo ou caminho inválido' })
      }
      const item: ArquivoArmazenado = { caminho, contentType, bytes }
      arquivos.set(caminho, item)
      arquivosEnviados.push(item)
      operacoes.push(`upload:${caminho}`)
      return responderJson(route, 200, { Key: `comprovantes/${caminho}`, Id: caminho })
    }

    if (url.pathname.startsWith('/rest/v1/')) {
      const auth = autenticar(route)
      const pessoa = auth?.pessoa
      const tabela = url.pathname.replace('/rest/v1/', '')

      if (!pessoa) {
        return responderTabela(route, [])
      }

      if (tabela === 'pessoas' && metodo === 'GET') {
        if (estado.falharListarPessoas) {
          return responderJson(route, 500, { message: 'Falha ao listar pessoas' })
        }
        return responderTabela(route, filtrarLinhas(pessoas, url))
      }

      if (tabela === 'familias' && metodo === 'GET') {
        if (estado.falharListarFamilias) {
          return responderJson(route, 500, { message: 'Falha ao listar famílias' })
        }
        return responderTabela(route, filtrarLinhas(familias, url))
      }

      if (tabela === 'assinaturas' && metodo === 'GET') {
        return responderTabela(route, filtrarLinhas(assinaturas, url))
      }
      if (tabela === 'rpc/pedir_aprovacao') {
        if (!pessoa.admin || despesas.some(d => d.situacao === 'pendente')) {
          return responderJson(route, 400, { code: 'P0001', message: 'Pedido recusado' })
        }
        Object.assign(configuracao[0]!, { aprovacao_pedida_em: '2026-12-29T23:00:00.123456+00:00', lancamentos_abertos: false })
        return route.fulfill({ status: 204, headers: cabecalhosCors })
      }
      if (tabela === 'rpc/responder_contas') {
        const r = JSON.parse(req.postData() ?? '{}') as { rodada: string; aprova: boolean; motivo_recusa: string | null }
        if (r.rodada !== configuracao[0]!.aprovacao_pedida_em) {
          return responderJson(route, 400, { code: 'P0002', message: 'As contas mudaram' })
        }
        const anterior = assinaturas.findIndex(a => a.pessoa_id === pessoa.id && a.pedida_em === r.rodada)
        if (anterior >= 0) assinaturas.splice(anterior, 1)
        assinaturas.push({
          pessoa_id: pessoa.id, pedida_em: r.rodada, aprovou: r.aprova, motivo: r.motivo_recusa, respondida_em: '2026-12-29T23:45:00Z',
        })
        return route.fulfill({ status: 204, headers: cabecalhosCors })
      }

      if (tabela === 'configuracao') {
        if (metodo === 'GET') {
          if (estado.falharObterConfiguracao) {
            return responderJson(route, 500, { message: 'Falha ao carregar configuração' })
          }
          return responderTabela(route, filtrarLinhas(configuracao, url))
        }
        if (metodo === 'PATCH') {
          if (estado.falharSalvarConfiguracao) {
            return responderJson(route, 500, { message: 'Falha ao salvar configuração' })
          }
          if (!pessoa.admin) return responderTabela(route, [])
          const patch = JSON.parse(req.postData() ?? '{}') as Partial<ConfiguracaoLinha>
          if ('aluguel_total_centavos' in patch) {
            configuracao[0]!.aluguel_total_centavos = patch.aluguel_total_centavos ?? null
          }
          if (patch.lancamentos_abertos !== undefined) {
            configuracao[0]!.lancamentos_abertos = patch.lancamentos_abertos
          }
          return responderTabela(route, configuracao)
        }
      }

      if (tabela === 'despesas') {
        if (metodo === 'GET') {
          if (estado.falharListarDespesas) {
            return responderJson(route, 500, { message: 'Falha ao listar despesas' })
          }
          return responderTabela(route, filtrarLinhas(despesas, url))
        }

        if (metodo === 'POST') {
          if (estado.aguardarAntesDeInsert) {
            await estado.aguardarAntesDeInsert()
          }
          if (estado.atrasoInsertMs > 0) {
            await new Promise(r => setTimeout(r, estado.atrasoInsertMs))
          }
          if (estado.falharInsertDespesaRede) {
            return route.abort('failed')
          }
          if (estado.forcar23505NoProximoInsert) {
            estado.forcar23505NoProximoInsert = false
            return responderJson(route, 409, {
              code: '23505',
              message: 'duplicate key value violates unique constraint "despesas_pkey"',
              details: null,
              hint: null,
            })
          }
          if (configuracao[0]!.lancamentos_abertos === false && !pessoa.admin) {
            return responderJson(route, 403, { code: '42501', message: 'new row violates row-level security policy' })
          }
          const corpo = JSON.parse(req.postData() ?? '{}') as Partial<DespesaLinha>
          const id = corpo.id ?? crypto.randomUUID()
          if (despesas.some(d => d.id === id)) {
            return responderJson(route, 409, {
              code: '23505',
              message: 'duplicate key value violates unique constraint "despesas_pkey"',
              details: null,
              hint: null,
            })
          }
          const anexo = corpo.anexo_path ?? null
          const tipo = corpo.tipo_documento
          if (
            !corpo.pago_por_id ||
            typeof corpo.valor_centavos !== 'number' ||
            corpo.valor_centavos <= 0 ||
            !corpo.data ||
            !corpo.descricao?.trim() ||
            !corpo.categoria ||
            !tipo ||
            (anexo === null) !== (tipo === 'sem_comprovante') ||
            !itensFecham(corpo)
          ) {
            return responderJson(route, 400, { code: '23514', message: 'Violação de regra na despesa' })
          }
          const agora = proximoInstante()
          const nova: DespesaLinha = {
            id,
            autor_id: pessoa.id,
            pago_por_id: corpo.pago_por_id,
            valor_centavos: corpo.valor_centavos,
            data: corpo.data,
            descricao: corpo.descricao,
            categoria: corpo.categoria,
            itens: corpo.itens ?? null,
            tipo_documento: tipo,
            anexo_path: anexo,
            situacao: pessoa.admin ? 'aprovada' : 'pendente',
            motivo_recusa: null,
            decidida_em: pessoa.admin ? agora : null,
            criada_em: agora,
            atualizada_em: agora,
          }
          despesas.push(nova)
          operacoes.push(`insert-despesa:${nova.id}`)
          const prefer = req.headers()['prefer'] ?? ''
          if (!prefer.includes('return=representation')) {
            return route.fulfill({ status: 201, headers: cabecalhosCors })
          }
          return responderTabela(route, [nova], 201)
        }

        if (metodo === 'PATCH') {
          const patch = JSON.parse(req.postData() ?? '{}') as Partial<DespesaLinha>
          patchesDespesas.push({ url: req.url(), corpo: patch })
          if (estado.aguardarAntesDeUpdateDespesa) {
            await estado.aguardarAntesDeUpdateDespesa()
          }
          if (estado.falharUpdateDespesa) {
            return responderJson(route, 500, { code: 'XX000', message: 'Erro simulado ao gravar' })
          }
          if ('autor_id' in patch || 'criada_em' in patch || 'decidida_em' in patch) {
            return responderJson(route, 400, { code: 'P0001', message: 'Identificação, autoria e datas são controladas pelo banco' })
          }
          const alvos = filtrarLinhas(despesas, url).filter(
            d => pessoa.admin || (d.autor_id === pessoa.id && d.situacao !== 'aprovada'),
          )
          const atualizadas: DespesaLinha[] = []
          for (const alvo of alvos) {
            const situacaoAnterior = alvo.situacao
            if (!pessoa.admin && patch.situacao !== undefined && patch.situacao !== situacaoAnterior && patch.situacao !== 'pendente') {
              return responderJson(route, 400, { code: 'P0001', message: 'Somente o administrador decide' })
            }
            const novoTipo = patch.tipo_documento ?? alvo.tipo_documento
            const novoAnexo = 'anexo_path' in patch ? (patch.anexo_path ?? null) : alvo.anexo_path
            if ((novoAnexo === null) !== (novoTipo === 'sem_comprovante')) {
              return responderJson(route, 400, { code: '23514', message: 'Violação de regra de comprovante' })
            }
            if (!itensFecham({ ...alvo, ...patch })) {
              return responderJson(route, 400, { code: '23514', message: 'Itens não fecham com o valor' })
            }
            const agora = proximoInstante()
            if (patch.pago_por_id !== undefined) alvo.pago_por_id = patch.pago_por_id
            if (patch.valor_centavos !== undefined) alvo.valor_centavos = patch.valor_centavos
            if (patch.data !== undefined) alvo.data = patch.data
            if (patch.descricao !== undefined) alvo.descricao = patch.descricao
            if (patch.categoria !== undefined) alvo.categoria = patch.categoria
            if (patch.itens !== undefined) alvo.itens = patch.itens
            alvo.tipo_documento = novoTipo
            alvo.anexo_path = novoAnexo

            if (!pessoa.admin) {
              alvo.situacao = 'pendente'
              alvo.decidida_em = null
              alvo.motivo_recusa = null
            } else {
              if (patch.situacao !== undefined && patch.situacao !== situacaoAnterior) {
                alvo.situacao = patch.situacao
                alvo.decidida_em = alvo.situacao === 'pendente' ? null : agora
              }
              if (alvo.situacao === 'recusada') {
                const motivo = 'motivo_recusa' in patch ? patch.motivo_recusa : alvo.motivo_recusa
                if (!motivo?.trim()) {
                  return responderJson(route, 400, { code: '23514', message: 'Motivo obrigatório' })
                }
                alvo.motivo_recusa = motivo
              } else {
                alvo.motivo_recusa = null
                if (alvo.situacao === 'pendente') alvo.decidida_em = null
              }
            }
            alvo.atualizada_em = agora
            operacoes.push(`update-despesa:${alvo.id}`)
            atualizadas.push({ ...alvo })
          }
          return responderTabela(route, atualizadas)
        }

        if (metodo === 'DELETE') {
          const alvos = filtrarLinhas(despesas, url).filter(
            d => pessoa.admin || (d.autor_id === pessoa.id && d.situacao !== 'aprovada'),
          )
          const removidas: DespesaLinha[] = []
          for (const alvo of alvos) {
            const idx = despesas.findIndex(d => d.id === alvo.id)
            if (idx >= 0) {
              removidas.push(despesas[idx]!)
              despesas.splice(idx, 1)
              operacoes.push(`delete-despesa:${alvo.id}`)
            }
          }
          return responderTabela(route, removidas)
        }
      }
    }

    return responderJson(route, 404, { message: `Rota não simulada: ${metodo} ${url.pathname}` })
  })

  return estado
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function blocoPng(tipo: string, dados: Buffer): Buffer {
  const tam = Buffer.alloc(4)
  tam.writeUInt32BE(dados.length, 0)
  const cab = Buffer.from(tipo, 'ascii')
  const corpo = Buffer.concat([cab, dados])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(corpo), 0)
  return Buffer.concat([tam, corpo, crc])
}

export function criarPngFicticio(largura: number, altura: number, orientacaoExif?: number): Buffer {
  const assinatura = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(largura, 0)
  ihdr.writeUInt32BE(altura, 4)
  ihdr[8] = 8 // 8-bit
  ihdr[9] = 2 // RGB
  const blocosExtras: Buffer[] = []
  if (orientacaoExif) {
    const tiff = Buffer.from([
      0x4d, 0x4d, 0x00, 0x2a,
      0x00, 0x00, 0x00, 0x08,
      0x00, 0x01,
      0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientacaoExif & 0xff, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ])
    blocosExtras.push(blocoPng('eXIf', tiff))
  }
  const linhaTam = 1 + largura * 3
  const bruto = Buffer.alloc(linhaTam * altura)
  for (let y = 0; y < altura; y++) {
    const offset = y * linhaTam
    bruto[offset] = 0
    bruto.fill(220, offset + 1, offset + linhaTam)
  }
  const idat = deflateSync(bruto, { level: 1 })
  return Buffer.concat([
    assinatura,
    blocoPng('IHDR', ihdr),
    ...blocosExtras,
    blocoPng('IDAT', idat),
    blocoPng('IEND', Buffer.alloc(0)),
  ])
}

export function lerDimensoesJpeg(bytes: Buffer): { largura: number; altura: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++
      continue
    }
    while (i < bytes.length && bytes[i] === 0xff) i++
    const marcador = bytes[i]!
    i++
    if (marcador === 0xd9 || marcador === 0xda) break
    if (i + 2 > bytes.length) break
    const comprimento = bytes.readUInt16BE(i)
    if (marcador === 0xc0 || marcador === 0xc2) {
      const altura = bytes.readUInt16BE(i + 3)
      const largura = bytes.readUInt16BE(i + 5)
      return { largura, altura }
    }
    i += comprimento
  }
  return null
}

export function criarPdfFicticio(tamanhoBytes = 256): Buffer {
  const inicio = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n', 'ascii')
  if (tamanhoBytes <= inicio.length) return inicio
  return Buffer.concat([inicio, Buffer.alloc(tamanhoBytes - inicio.length, 0x20)])
}

export async function fazerLoginNaTela(page: Page, perfil: keyof typeof CONTAS_FICTICIAS = 'bia') {
  const conta = CONTAS_FICTICIAS[perfil]
  await page.goto('/')
  await page.getByLabel('Usuário').fill(conta.usuario)
  await page.getByLabel('Código').fill(conta.codigo)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

export async function sairNaTela(page: Page) {
  await page.getByRole('button', { name: 'Abrir perfil' }).click()
  await page.getByRole('button', { name: 'Sair' }).click()
}
