import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { banco, entrar, preparar, sql } from '../etapa2/ambiente'

beforeAll(async () => {
  await preparar()
  await banco.exec('reset role')
  await banco.exec(readFileSync('supabase/migrations/0002_leituras.sql', 'utf8'))
  await banco.exec(readFileSync('supabase/migrations/0003_leituras_admin.sql', 'utf8'))
}, 30000)
afterAll(async () => { await banco.close() })

const registrar = async () => (await sql('select registrar_leitura() as ok'))[0]?.ok

test('limita por pessoa e dia de São Paulo', async () => {
  await entrar(1)
  const respostas = await Promise.all(Array.from({ length: 31 }, registrar))
  expect(respostas.filter(Boolean)).toHaveLength(30)
  expect(await registrar()).toBe(false)
  await entrar(2)
  const admin = await Promise.all(Array.from({ length: 151 }, registrar))
  expect(admin.filter(Boolean)).toHaveLength(150)
  expect(await registrar()).toBe(false)
  await entrar(4)
  expect(await registrar()).toBe(false)
  await banco.exec('reset role')
  expect(await sql(`select quantidade from leituras
    where dia = (now() at time zone 'America/Sao_Paulo')::date order by quantidade`))
    .toEqual([{ quantidade: 30 }, { quantidade: 150 }])
  await expect(sql('update leituras set quantidade = 151')).rejects.toThrow(/check constraint/)
  await banco.exec('update leituras set dia = dia - 1')
  await entrar(1)
  expect(await registrar()).toBe(true)
})

test('bloqueia acesso direto e execução anônima', async () => {
  for (const papel of ['authenticated', 'anon']) {
    await banco.exec('set role ' + papel)
    for (const comando of ['select * from leituras', 'delete from leituras', 'update leituras set quantidade=1',
      'insert into leituras default values']) {
      await expect(sql(comando)).rejects.toThrow(/permission denied/)
    }
  }
  await expect(registrar()).rejects.toThrow(/permission denied/)
})
