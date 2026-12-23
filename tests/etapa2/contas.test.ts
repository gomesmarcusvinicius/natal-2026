import { beforeEach, expect, it, vi } from 'vitest'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import type { SupabaseClient } from '@supabase/supabase-js'
import { criarContas } from '../../scripts/criar-contas'
import { normalizarUsuario, emailDoUsuario } from '../../src/usuario'

const arquivos = vi.hoisted(() => ({ csv: '', codigos: '' }))
vi.mock('node:fs', () => ({
  realpathSync: (p: string) => p,
  existsSync: () => Boolean(arquivos.codigos),
  readFileSync: (p: string) => p === 'lista.csv' ? Buffer.from(arquivos.csv,'latin1') : arquivos.codigos,
  appendFileSync: (_: string, linha: string) => { arquivos.codigos += linha }
}))

const cabecalho = 'Família;Nome;Pagante;Lançar despesa'
const destino = resolve('..','codigos.txt')
const familias = new Map()
const pessoas = new Map()
const users: { email: string, id: string }[] = []
const criar = vi.fn(async ({ email,password }: {email:string,password:string}) => {
  expect(/^[A-HJKMNP-Z2-9]{8}$/.test(password)).toBe(true)
  expect(arquivos.codigos.includes(email.split('@')[0]+';'+password)).toBe(true)
  const user = { email,id:String(users.length+1) }
  users.push(user)
  return {data:{user}}
})
const cliente = {
  auth:{admin:{listUsers: async () => ({data:{users}}),createUser:criar}},
  from(tabela:string) {
    const mapa = tabela === 'familias' ? familias : pessoas
    return {
      select: () => ({eq: (_: string,nome: string) => ({maybeSingle: async () => ({data:mapa.get(nome)})})}),
      upsert(linha: {nome:string}) {
        const data = {id:String(mapa.size+1),...mapa.get(linha.nome),...linha}
        mapa.set(linha.nome,data)
        return {select: () => ({single: async () => ({data})})}
      }
    }
  }
} as unknown as SupabaseClient
const rodar = (admin='ceuazul',saida=destino) => criarContas(cliente,'lista.csv',admin,saida)

beforeEach(() => {
  arquivos.csv = cabecalho+'\r\nLua;Céu Azul;Sim;Sim\r\nLua;Flor;Não;Não\r\nMar;Sol;Não;Sim'
  arquivos.codigos = ''
  familias.clear()
  pessoas.clear()
  users.length = 0
  criar.mockClear()
})
it('normaliza usuário e e-mail interno', () => {
  expect(normalizarUsuario(' CÉU Azul ')).toBe('ceuazul')
  expect(emailDoUsuario(' CÉU Azul ')).toMatch(/^ceuazul@.+\..+$/)
})
it('importa Windows-1252 e repete sem duplicar nem trocar códigos', async () => {
  const totais = 'Famílias: 2, pessoas: 3, contas: 2'
  expect(await rodar()).toBe(totais)
  const original = arquivos.codigos
  expect(await rodar()).toBe(totais)
  expect(arquivos.codigos === original).toBe(true)
  expect(criar).toHaveBeenCalledTimes(2)
  expect(familias.size).toBe(2)
  expect(pessoas.size).toBe(3)
  expect(pessoas.get('Céu Azul')).toMatchObject({admin:true,pagante:true,auth_id:'1'})
  expect(pessoas.get('Flor')).toMatchObject({admin:false,pagante:false,auth_id:null})
  expect(pessoas.get('Sol')).toMatchObject({admin:false,pagante:false,auth_id:'2'})
})
it('interrompe antes de gravar se falta o código de uma conta do Auth', async () => {
  users.push({email:emailDoUsuario('sol'),id:'3'})
  await expect(rodar()).rejects.toThrow(/sol.*Auth.*arquivo de códigos/i)
  expect(familias.size + pessoas.size + arquivos.codigos.length).toBe(0)
  expect(criar).not.toHaveBeenCalled()
})
it('mostra a etapa e a causa do Supabase sem revelar senha ou chave', async () => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','chave-ficticia')
  try {
    arquivos.codigos = 'ceuazul;ABCDEFGH\n'
    criar.mockResolvedValueOnce({error:{message:'recusado ABCDEFGH chave-ficticia'}} as never)
    await expect(rodar()).rejects.toThrow(/^Falha ao criar conta.*recusado \[oculto\] \[oculto\]$/)
  } finally {
    vi.unstubAllEnvs()
  }
})
it('exibe o erro de validação no terminal', () => {
  const resultado = spawnSync(process.execPath,['scripts/criar-contas.ts','tsconfig.json','sol',destino],{
    encoding:'utf8',env:{...process.env,SUPABASE_URL:'https://teste.invalid',SUPABASE_SERVICE_ROLE_KEY:'ficticia'}
  })
  expect(resultado.status).toBe(1)
  expect(resultado.stderr.trim()).toBe('Cabeçalho inválido')
})
it('confere todos os vínculos antes da primeira gravação', async () => {
  pessoas.set('Sol',{id:'3',auth_id:'outra'})
  await expect(rodar()).rejects.toThrow()
  expect(familias.size + users.length + arquivos.codigos.length).toBe(0)
})
it('retoma após falha no Auth com o código já salvo', async () => {
  criar.mockRejectedValueOnce(new Error('interrupção'))
  await expect(rodar()).rejects.toThrow()
  expect(/^ceuazul;.{8}\r?\n$/.test(arquivos.codigos)).toBe(true)
  await rodar()
  expect(criar.mock.calls[1]?.[0].password === criar.mock.calls[0]?.[0].password).toBe(true)
})
for (const caso of ['Lua;CeuAzul;Sim;Não','Lua;Rio;Talvez;Sim','Lua;Rio;Sim;N','cabeçalho','destino','admin']) {
  it(`valida antes de gravar — ${caso}`, async () => {
    if (caso.includes(';')) arquivos.csv += '\n'+caso
    if (caso==='cabeçalho') arquivos.csv = arquivos.csv.replace('Nome','Outro')
    await expect(rodar(caso==='admin'?'flor':undefined,caso==='destino'?resolve('saida.txt'):destino)).rejects.toThrow()
    expect(familias.size+pessoas.size+users.length).toBe(0)
    expect(arquivos.codigos).toBe('')
  })
}

it('importa Sim, Não e Próprias e limpa a marca ao mudar para Sim', async () => {
  arquivos.csv = arquivos.csv.replace('Sol;Não', 'Sol;Próprias')
  await rodar()
  expect(pessoas.get('Céu Azul')).toMatchObject({ pagante: true, participa_das_proprias: false })
  expect(pessoas.get('Flor')).toMatchObject({ pagante: false, participa_das_proprias: false })
  expect(pessoas.get('Sol')).toMatchObject({ pagante: false, participa_das_proprias: true })
  arquivos.csv = arquivos.csv.replace('Sol;Próprias', 'Sol;Sim')
  await rodar()
  expect(pessoas.get('Sol')).toMatchObject({ pagante: true, participa_das_proprias: false })
})
