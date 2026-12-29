import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { banco, entrar, id, preparar, sql } from './ambiente'

const inserir = (campos = '', valores = '') => sql(`insert into despesas
  (id,pago_por_id,valor_centavos,data,descricao,categoria,tipo_documento${campos})
  values ('${id(20)}','${id(14)}',500,'2026-12-24','Pão','alimentacao','sem_comprovante'${valores})
  returning *`)
const editar = (campos: string, filtro = '') => sql(`update despesas set ${campos}
  where id='${id(20)}' ${filtro} returning *`)
const apagar = () => sql('delete from despesas returning id')
const caminho = (n: number) => `${id(n)}/${id(30)}.jpg`
const enviar = (nome: string) => sql(`insert into storage.objects(bucket_id,name) values ('comprovantes','${nome}')`)
const anexar = (n: number) => editar(`tipo_documento='nota', anexo_path='${caminho(n)}'`)
const remover = () => sql('delete from storage.objects returning name')
const recusa = "situacao='recusada', motivo_recusa='Conferir'"
const aprovar = "situacao='aprovada'"

beforeAll(preparar, 30000)
afterAll(async () => { await banco.close() })
beforeEach(async () => {
  await banco.exec('begin')
  await entrar(1)
  return async () => { await banco.exec('rollback') }
})

for (const tabela of ['familias','pessoas','despesas','configuracao']) {
  it(`anon sem privilégios em ${tabela}`, async () => {
    await banco.exec('set role anon')
    await expect(sql(`select * from ${tabela}`)).rejects.toMatchObject({ code: '42501' })
  })
  it(`só vinculados leem ${tabela}`, async () => {
    await inserir()
    await entrar(3)
    expect((await sql(`select * from ${tabela}`)).length).toBeGreaterThan(0)
    await entrar(4)
    expect(await sql(`select * from ${tabela}`)).toEqual([])
  })
}

it('bucket privado e funções protegidas do acesso público', async () => {
  expect(await sql(`select has_function_privilege('anon','privado.pessoa()','execute') as acesso`))
    .toEqual([{acesso:false}])
  expect(await sql(`select has_function_privilege('anon','privado.administrador()','execute') as acesso`))
    .toEqual([{acesso:false}])
  await banco.exec('set role service_role')
  expect(await sql("select public,file_size_limit,allowed_mime_types from storage.buckets where id='comprovantes'"))
    .toEqual([{public:false,file_size_limit:5242880,allowed_mime_types:['image/jpeg','application/pdf']}])
})
it('desenhos: bucket privado, só vinculados leem e ninguém envia, troca ou apaga pelo app', async () => {
  await banco.exec(`set role postgres; insert into storage.objects values ('avatares','${id(11)}.webp'); set role service_role`)
  expect(await sql("select public from storage.buckets where id='avatares'")).toEqual([{public:false}])
  const ler = () => sql("select name from storage.objects where bucket_id='avatares'")
  await entrar(3)
  expect(await ler()).toHaveLength(1)
  await entrar(4)
  expect(await ler()).toEqual([])
  await entrar(2)
  expect(await sql("update storage.objects set name='x' where bucket_id='avatares' returning name")).toEqual([])
  expect(await sql("delete from storage.objects where bucket_id='avatares' returning name")).toEqual([])
  await expect(sql("insert into storage.objects values ('avatares','x.webp')")).rejects.toMatchObject({code:'42501'})
})
it('sem vínculo não lança', async () => {
  await entrar(4)
  await expect(inserir()).rejects.toThrow()
})
it('forçar autor_id na inclusão não troca o autor', async () => {
  expect(await inserir(',autor_id',`,'${id(12)}'`)).toMatchObject([{autor_id:id(11),pago_por_id:id(14)}])
})
it('forçar situação na inclusão não aprova', async () => {
  expect(await inserir(',situacao',", 'aprovada'")).toMatchObject([{situacao:'pendente'}])
})
it('forçar decidida_em na inclusão não decide', async () => {
  expect(await inserir(',decidida_em',', now()')).toMatchObject([{decidida_em:null}])
})
for (const campo of [`autor_id='${id(12)}'`,aprovar,'decidida_em=now()',"criada_em=criada_em-interval '1 hour'"]) {
  it(`autor não forja ${campo}`, async () => {
    await inserir()
    await expect(editar(campo)).rejects.toThrow()
  })
}
it('administrador já lança aprovado', async () => {
  await entrar(2)
  expect(await inserir()).toMatchObject([{situacao:'aprovada',decidida_em:expect.any(Date)}])
})
it('terceiro não edita nem exclui', async () => {
  await inserir()
  await entrar(3)
  expect(await editar('valor_centavos=1')).toEqual([])
  expect(await apagar()).toEqual([])
})
it('autor edita e exclui pendente', async () => {
  await inserir()
  expect(await editar('valor_centavos=1')).toHaveLength(1)
  expect(await apagar()).toHaveLength(1)
})
it('aprovação com versão antiga não atinge valor editado na mesma transação', async () => {
  await inserir()
  await entrar(2)
  const [antes] = await sql('select atualizada_em::text as versao from despesas')
  await entrar(1)
  expect(await editar('valor_centavos=2')).toHaveLength(1)
  await entrar(2)
  expect(await editar(aprovar,`and atualizada_em='${antes!.versao}'`)).toEqual([])
  expect(await editar(aprovar)).toHaveLength(1)
})
it('aprovada só aceita edição e exclusão pelo administrador', async () => {
  await inserir()
  await entrar(2)
  await editar(aprovar)
  await entrar(1)
  expect(await editar('valor_centavos=3')).toEqual([])
  expect(await apagar()).toEqual([])
  await entrar(2)
  expect(await editar('valor_centavos=3')).toHaveLength(1)
  expect(await apagar()).toHaveLength(1)
})
it('recusa exige motivo', async () => {
  await inserir()
  await entrar(2)
  await expect(editar("situacao='recusada',motivo_recusa='  '")).rejects.toThrow()
})
it('aprovação pode ser revogada e correção do autor sempre reenvia', async () => {
  await inserir()
  await entrar(2)
  await editar(aprovar)
  expect(await editar(recusa)).toMatchObject([{situacao:'recusada',decidida_em:expect.any(Date)}])
  await entrar(1)
  expect(await editar("situacao='recusada',valor_centavos=4")).toMatchObject([
    {situacao:'pendente',motivo_recusa:null,decidida_em:null}
  ])
})
it('autor exclui recusada', async () => {
  await inserir()
  await entrar(2)
  await editar(recusa)
  await entrar(1)
  expect(await apagar()).toHaveLength(1)
})
for (const campo of ['valor_centavos=0',"descricao=' '","descricao=repeat('x',201)",
  "categoria='invalida'","tipo_documento='pix'",`anexo_path='${caminho(1)}'`,
  'pago_por_id=null',`pago_por_id='${id(99)}'`]) {
  it(`rejeita ${campo}`, async () => {
    await inserir()
    await expect(editar(campo)).rejects.toThrow()
  })
}
for (const comando of ["update familias set nome='Terra'",'update pessoas set pagante=false',
  'update configuracao set aluguel_total_centavos=100']) {
  it(`só administrador executa ${comando}`, async () => {
    expect(await sql(comando+' returning *')).toEqual([])
    await entrar(2)
    expect((await sql(comando+' returning *')).length).toBeGreaterThan(0)
  })
}
for (const campo of ['admin=false','auth_id=null']) {
  it(`nem administrador altera pessoas.${campo}`, async () => {
    await entrar(2)
    await expect(sql('update pessoas set '+campo)).rejects.toMatchObject({code:'42501'})
  })
}
it('service_role não cria segundo administrador', async () => {
  await banco.exec('set role service_role')
  await expect(sql(`update pessoas set admin=true where id='${id(11)}'`)).rejects.toMatchObject({code:'23505'})
})
it('configuração é única', async () => {
  await entrar(2)
  expect(await sql('select * from configuracao')).toMatchObject([{aluguel_total_centavos:null}])
  await expect(sql('insert into configuracao default values')).rejects.toThrow()
})
it('autor não aponta para pasta alheia', async () => {
  await inserir()
  await expect(anexar(2)).rejects.toThrow()
})
it('administrador pode anexar na pasta do autor ou na própria', async () => {
  await inserir()
  await entrar(2)
  expect(await anexar(1)).toHaveLength(1)
  expect(await anexar(2)).toHaveLength(1)
  await expect(anexar(3)).rejects.toThrow()
})
for (const nome of [caminho(3),id(1)+'/arquivo.jpg',caminho(1)+'.exe']) {
  it(`bloqueia envio para ${nome}`, async () => {
    await expect(enviar(nome)).rejects.toMatchObject({code:'42501'})
  })
}
it('sem vínculo não envia', async () => {
  await entrar(4)
  await expect(enviar(caminho(4))).rejects.toThrow()
})
it('autor lê e apaga anexo pendente, outros não', async () => {
  await inserir()
  await enviar(caminho(1))
  await anexar(1)
  for (const n of [3,4]) {
    await entrar(n)
    expect(await sql('select * from storage.objects')).toEqual([])
    expect(await remover()).toEqual([])
  }
  await entrar(1)
  expect(await sql('select * from storage.objects')).toHaveLength(1)
  expect(await remover()).toHaveLength(1)
})
it('autor lê e apaga anexo colocado pelo administrador em despesa pendente', async () => {
  await inserir()
  await entrar(2)
  await enviar(caminho(2))
  await anexar(2)
  await entrar(1)
  expect(await sql('select * from storage.objects')).toHaveLength(1)
  expect(await remover()).toHaveLength(1)
})
it('anon não lê nem envia comprovantes', async () => {
  await enviar(caminho(1))
  await banco.exec('set role anon')
  expect(await sql('select * from storage.objects')).toEqual([])
  await expect(enviar(caminho(2))).rejects.toMatchObject({code:'42501'})
})
it('após aprovação só administrador apaga o anexo', async () => {
  await inserir()
  await enviar(caminho(1))
  await anexar(1)
  await entrar(2)
  expect(await sql('select * from storage.objects')).toHaveLength(1)
  await editar(aprovar)
  await entrar(1)
  expect(await remover()).toEqual([])
  await entrar(2)
  expect(await remover()).toHaveLength(1)
})

it('somente o administrador pode ativar a participação nas próprias despesas', async () => {
  const alterar = `update pessoas set participa_das_proprias=true where id='${id(13)}' returning participa_das_proprias`
  await entrar(3)
  expect(await sql(alterar)).toEqual([])
  expect(await sql(`select participa_das_proprias from pessoas where id='${id(13)}'`))
    .toEqual([{ participa_das_proprias: false }])
  await entrar(2)
  expect(await sql(alterar)).toEqual([{ participa_das_proprias: true }])
})

it('o banco recusa pagante que também participa só das próprias', async () => {
  await entrar(2)
  await expect(sql(`update pessoas set participa_das_proprias=true where id='${id(11)}'`))
    .rejects.toMatchObject({ code: '23514' })
})

const item = (extra = {}) => ({ nome:'Pão', quantidade:2, unidade:'un', unitarioCentavos:250, totalCentavos:500,
  categoria:'alimentacao', ...extra })
const comItens = (itens: unknown) => editar(`itens='${JSON.stringify(itens)}'`)
it('itens fecham com o valor e editar devolve para aprovação', async () => {
  await inserir()
  await entrar(2)
  await editar(aprovar)
  await editar(recusa)
  await entrar(1)
  expect(await comItens([item({totalCentavos:300}), item({totalCentavos:200,categoria:'higiene'})]))
    .toMatchObject([{situacao:'pendente',valor_centavos:500}])
  await expect(editar('valor_centavos=501')).rejects.toMatchObject({code:'23514'})
})
it('aluguel não tem itens', async () => {
  await inserir()
  await comItens([item()])
  await expect(editar("categoria='aluguel'")).rejects.toMatchObject({code:'23514'})
})
it.each([[[]], [{}], [[item({totalCentavos:499})]], [[item({nome:' '})]], [[item({quantidade:0})]],
  [[item({categoria:'aluguel'})]], [[item({categoria:null})]], [[item({unidade:'x'})]],
  [[item({totalCentavos:600}), item({totalCentavos:-100})]], [[{nome:'Pão'}]], [['Pão']]])(
  'rejeita itens inválidos (caso %#)', async itens => {
    await inserir()
    await expect(comItens(itens)).rejects.toThrow()
  })

it('com lançamentos interrompidos só o administrador inclui, e quem já lançou ainda corrige', async () => {
  const mudar = (abertos: boolean) =>
    sql(`update configuracao set lancamentos_abertos=${abertos} returning lancamentos_abertos`)
  await inserir()
  expect(await mudar(false)).toEqual([])
  await entrar(2)
  expect(await mudar(false)).toEqual([{lancamentos_abertos:false}])
  await entrar(1)
  expect(await editar("descricao='Pão doce'")).toHaveLength(1)
  await apagar()
  await banco.exec('savepoint antes')
  await expect(inserir()).rejects.toMatchObject({code:'42501'})
  await banco.exec('rollback to antes')
  await entrar(2)
  expect(await inserir()).toMatchObject([{situacao:'aprovada'}])
  await apagar()
  await mudar(true)
  await entrar(1)
  expect(await inserir()).toHaveLength(1)
})

const rodada = async () => (await sql('select aprovacao_pedida_em::text as r from configuracao'))[0]!.r as string | null
const responder = (r: string | null, aprova: boolean, motivo = '') =>
  sql(`select responder_contas('${r}',${aprova},'${motivo}')`)
const recusado = async (acao: () => Promise<unknown>, erro: object) => {
  await banco.exec('savepoint antes')
  await expect(acao()).rejects.toMatchObject(erro)
  await banco.exec('rollback to antes')
}
async function pedir() {
  await inserir()
  await entrar(2)
  await editar(aprovar)
  await sql('select pedir_aprovacao()')
  return rodada()
}

it('só o administrador pede a aprovação, sem pendentes, e o pedido interrompe os lançamentos', async () => {
  await inserir()
  await recusado(() => sql('select pedir_aprovacao()'), {message:'Somente o administrador pede a aprovação'})
  await entrar(2)
  await recusado(() => sql('select pedir_aprovacao()'), {message:'Há despesas pendentes'})
  await editar(aprovar)
  await sql('select pedir_aprovacao()')
  expect(await rodada()).not.toBeNull()
  expect(await sql('select lancamentos_abertos from configuracao')).toEqual([{lancamentos_abertos:false}])
})
it('cada pagante assina por si; recusa exige motivo e pode virar aprovação, mas aprovação é final', async () => {
  const r = await pedir()
  await entrar(1)
  await recusado(() => responder(r,false,' '), {code:'23514'})
  await responder(r,false,'Falta o gelo')
  expect(await sql('select pessoa_id,aprovou,motivo from assinaturas')).toEqual([{pessoa_id:id(11),aprovou:false,motivo:'Falta o gelo'}])
  await responder(r,true)
  expect(await sql('select aprovou,motivo from assinaturas')).toEqual([{aprovou:true,motivo:null}])
  await recusado(() => responder(r,false,'Mudei'), {message:'Resposta não aceita'})
  await entrar(3)
  await recusado(() => responder(r,true), {message:'Resposta não aceita'})
})
it('ninguém grava ou apaga assinatura nem data do pedido por fora', async () => {
  const r = await pedir()
  await recusado(() => sql(`insert into assinaturas(pessoa_id,pedida_em,aprovou) values ('${id(11)}','${r}',true)`), {code:'42501'})
  await recusado(() => sql('delete from assinaturas'), {code:'42501'})
  await recusado(() => sql('update configuracao set aprovacao_pedida_em=now()'), {code:'42501'})
  await entrar(4)
  expect(await sql('select * from assinaturas')).toEqual([])
  await recusado(() => responder(r,true), {message:'Resposta não aceita'})
})
it.each([['editar',"descricao='Outro'"],['recusar',recusa],['apagar','']])(
  'mudança em conta aprovada encerra a rodada: %s', async (_nome, campos) => {
    const r = await pedir()
    await (campos ? editar(campos) : apagar())
    expect(await rodada()).toBeNull()
    await entrar(1)
    await recusado(() => responder(r,true), {code:'P0002'})
  })
it('mudar o aluguel encerra a rodada; mexer nos lançamentos e em pendentes não', async () => {
  await pedir()
  await sql('update configuracao set lancamentos_abertos=true')
  await entrar(1)
  await sql(`insert into despesas (id,pago_por_id,valor_centavos,data,descricao,categoria,tipo_documento)
    values ('${id(21)}','${id(11)}',100,'2026-12-24','Gelo','bebidas','sem_comprovante')`)
  expect(await rodada()).not.toBeNull()
  await entrar(2)
  await sql('update configuracao set aluguel_total_centavos=5')
  expect(await rodada()).toBeNull()
})
