/// <reference types="node" />
import { randomInt } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { emailDoUsuario, normalizarUsuario } from '../src/usuario.ts'

const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function lerLista(csv: string, administrador: string) {
  const texto = new TextDecoder('windows-1252').decode(readFileSync(csv))
  const [cabecalho, ...linhas] = texto.trimEnd().split(/\r?\n/)
  if (cabecalho !== 'Família;Nome;Pagante;Lançar despesa') throw new Error('Cabeçalho inválido')
  const usuarios = new Set<string>()
  const lista = linhas.map((linha, i) => {
    const [familia, nome, paga, lanca, extra] = linha.split(';').map(c => c.trim())
    const usuario = normalizarUsuario(nome ?? '')
    if (!familia || !nome || extra !== undefined || !/^[a-z0-9_-]+([.][a-z0-9_-]+)*$/.test(usuario)
        || usuario.length > 64 || usuarios.has(usuario)
        || (paga !== 'Sim' && paga !== 'Não' && paga !== 'Despesas') || (lanca !== 'Sim' && lanca !== 'Não')) {
      throw new Error(`Dados inválidos ou usuário repetido na linha ${i+2}`)
    }
    usuarios.add(usuario)
    return { familia, nome, usuario, pagante: paga !== 'Não',
      participa_das_proprias: false, isento_aluguel: paga === 'Despesas', conta: lanca === 'Sim',
      admin: usuario === normalizarUsuario(administrador) }
  })
  if (!lista.some(p => p.admin && p.conta)) throw new Error('Administrador precisa de conta na lista')
  return lista
}

function lerCodigos(saida: string) {
  const projeto = realpathSync(resolve(import.meta.dirname, '..'))
  const caminho = existsSync(saida) ? realpathSync(saida) : resolve(realpathSync(dirname(saida)),basename(saida))
  const local = relative(projeto,caminho)
  if (!isAbsolute(local) && !local.startsWith('..'+sep)) throw new Error('Salve os códigos fora do projeto')
  const codigos = new Map<string,string>()
  if (existsSync(caminho)) {
    const texto = readFileSync(caminho,'utf8')
    for (const linha of texto.split(/\r?\n/).filter(Boolean)) {
      const [usuario,codigo,extra] = linha.split(';')
      if (!usuario || codigos.has(usuario) || !codigo || codigo.length !== 8 ||
          [...codigo].some(c => !alfabeto.includes(c)) || extra !== undefined) {
        throw new Error('Arquivo de códigos inválido')
      }
      codigos.set(usuario,codigo)
    }
    if (texto && !texto.endsWith('\n')) throw new Error('Linha de código incompleta')
  }
  return { caminho,codigos }
}

function mensagemSegura(erro: unknown, codigos: Iterable<string> = []) {
  let mensagem = erro instanceof Error ? erro.message : 'Falha na importação'
  for (const segredo of [process.env.SUPABASE_SERVICE_ROLE_KEY, ...codigos]) {
    if (segredo) mensagem = mensagem.replaceAll(segredo, '[oculto]')
  }
  return mensagem
}

export async function criarContas(cliente: SupabaseClient, csv: string, administrador: string, saida: string) {
  const lista = lerLista(csv,administrador)
  const { caminho,codigos } = lerCodigos(saida)
  try {
    await importar(cliente,lista,caminho,codigos)
  } catch (erro) {
    throw new Error(mensagemSegura(erro,codigos.values()))
  }
  const familias = new Set(lista.map(p => p.familia)).size
  return `Famílias: ${familias}, pessoas: ${lista.length}, contas: ${lista.filter(p => p.conta).length}`
}

async function importar(cliente: SupabaseClient, lista: ReturnType<typeof lerLista>, caminho: string, codigos: Map<string,string>) {
  const auth = cliente.auth.admin
  const contas = new Map<string,string>()
  for (let page = 1; ; page++) {
    const {data,error} = await auth.listUsers({page,perPage:100})
    if (error) throw new Error(`Falha ao listar contas: ${error.message}`)
    for (const pessoa of data.users) if (pessoa.email) contas.set(pessoa.email,pessoa.id)
    if (data.users.length < 100) break
  }

  const validados = []
  for (const item of lista) {
    const { nome, usuario } = item
    const email = emailDoUsuario(usuario)
    if (contas.has(email) && !codigos.has(usuario)) {
      throw new Error(`${usuario} já existe no Auth, mas não consta no arquivo de códigos`)
    }
    const {data:existente,error} = await cliente.from('pessoas').select('id,auth_id').eq('nome',nome).maybeSingle()
    if (error) throw new Error(`Falha ao consultar ${usuario}: ${error.message}`)
    if (existente?.auth_id && existente.auth_id !== contas.get(email)) {
      throw new Error(`Confira o vínculo de ${usuario} com o Auth`)
    }
    validados.push({ ...item, email, existente })
  }

  for (const {familia,nome,usuario,pagante,participa_das_proprias,isento_aluguel,conta,admin,email,existente} of validados) {
    const grupo = await cliente.from('familias').upsert({nome:familia},{onConflict:'nome'}).select('id').single()
    if (grupo.error) throw new Error(`Falha ao gravar família de ${usuario}: ${grupo.error.message}`)
    let auth_id = existente?.auth_id ?? null
    if (conta) {
      auth_id = contas.get(email)
      if (!auth_id) {
        let codigo = codigos.get(usuario)
        if (!codigo) {
          codigo = Array.from({length:8}, () => alfabeto[randomInt(alfabeto.length)]).join('')
          codigos.set(usuario,codigo)
          appendFileSync(caminho, `${usuario};${codigo}\n`, {
            flag: existsSync(caminho) ? 'a' : 'wx', mode: 0o600, flush: true
          })
        }
        const nova = await auth.createUser({email,password:codigo,email_confirm:true})
        if (nova.error) throw new Error(`Falha ao criar conta de ${usuario}: ${nova.error.message}`)
        auth_id = nova.data.user.id
      }
    }
    const pessoa = await cliente.from('pessoas').upsert({
      ...(existente && {id:existente.id}), nome, familia_id:grupo.data.id,
      pagante, participa_das_proprias, isento_aluguel, admin, auth_id
    })
    if (pessoa.error) throw new Error(`Falha ao vincular ${usuario}: ${pessoa.error.message}`)
  }
}

if (import.meta.main) {
  const [csv, administrador, saida] = process.argv.slice(2)
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
  if (!csv || !administrador || !saida || process.argv.length !== 5 || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY e informe CSV, administrador e arquivo de códigos.')
    process.exitCode = 1
  } else {
    try {
      const cliente = createClient(SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
      console.log(await criarContas(cliente,csv,administrador,saida))
    } catch (erro) {
      console.error(mensagemSegura(erro))
      process.exitCode = 1
    }
  }
}
