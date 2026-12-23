import type Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, expectTypeOf, test, vi } from 'vitest'
import { packages } from '../../package-lock.json'
import { imports } from '../../supabase/functions/ler-comprovante/deno.json'
import { atender } from '../../supabase/functions/ler-comprovante/leitura'

const caminho = '00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg'
const nota = { tipoDocumento: 'nota', valor: '1.234,56', data: '2024-02-29', descricao: 'Mercado Lua', categoria: 'alimentacao' }
const jpeg = new Blob([new Uint8Array([255,216,255,224])])

test('Deno usa as versões do package-lock e resolve os subcaminhos do SDK', () => {
  const sdk = packages['node_modules/@anthropic-ai/sdk'].version
  expect(imports).toEqual({
    '@anthropic-ai/sdk': `npm:@anthropic-ai/sdk@${sdk}`,
    '@anthropic-ai/sdk/': `npm:/@anthropic-ai/sdk@${sdk}/`,
    zod: `npm:zod@${packages['node_modules/zod'].version}`,
    '@supabase/supabase-js': `npm:@supabase/supabase-js@${packages['node_modules/@supabase/supabase-js'].version}`,
  })
})

test('aceita os clientes instalados', () => {
  expectTypeOf<{ supabase: SupabaseClient; client: Anthropic }>().toExtend<Parameters<typeof atender>[1]>()
})

function simular(saida: unknown = nota, arquivo = jpeg) {
  const getUser = vi.fn().mockResolvedValue({ data: { user: {} } })
  const download = vi.fn().mockResolvedValue({ data: arquivo })
  const rpc = vi.fn().mockResolvedValue({ data: true })
  const parse = vi.fn(async (pedido, _opcoes) => ({
    stop_reason: 'end_turn',
    parsed_output: pedido.output_config.format.parse(JSON.stringify(saida)),
  }))
  const supabase = { auth: { getUser }, storage: { from: () => ({ download }) }, rpc }
  async function chamar(body = JSON.stringify({ caminho }), method = 'POST') {
    const r = await atender(new Request('https://teste.invalid', { method, body: method === 'POST' ? body : null }),
      { supabase, client: { messages: { parse } } })
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*')
    if (!r.ok) expect(await r.clone().json()).toEqual({ erro: expect.any(String) })
    return r
  }
  return { chamar, getUser, download, rpc, parse }
}

test('nota em JPEG, somente após validar a sessão, baixar e contar', async () => {
  const { chamar, getUser, download, rpc, parse } = simular()
  expect(await (await chamar()).json()).toEqual({ tipoDocumento: 'nota', valorCentavos: 123456,
    data: nota.data, descricao: nota.descricao, categoria: nota.categoria, pagador: null, somenteMarcados: false })
  expect(getUser).toHaveBeenCalledBefore(download)
  expect(download).toHaveBeenCalledWith(caminho)
  expect(download).toHaveBeenCalledBefore(rpc)
  expect(rpc).toHaveBeenCalledWith('registrar_leitura')
  expect(rpc).toHaveBeenCalledBefore(parse)
  const [pedido, opcoes] = parse.mock.calls[0]!
  expect(pedido).toMatchObject({ model: 'claude-opus-5-6', max_tokens: 4000,
    output_config: { effort: 'medium', format: { type: 'json_schema' } } })
  expect(opcoes).toMatchObject({ maxRetries: 1, signal: expect.any(AbortSignal) })
  expect(pedido.messages[0].content[0]).toEqual({ type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/4A==' } })
})

test('Pix sem categoria, PDF identificado pelos bytes mesmo com extensão jpg', async () => {
  const { chamar, parse } = simular({ ...nota, tipoDocumento: 'pix', categoria: null }, new Blob(['%PDF-1.7']))
  expect(await (await chamar()).json()).toMatchObject({ tipoDocumento: 'pix', categoria: null })
  expect(parse.mock.calls[0]![0].messages[0].content[0]).toMatchObject({
    type: 'document', source: { media_type: 'application/pdf', data: 'JVBERi0xLjc=' } })
})

test.each([['1234.56', 123456], ['1234,56', 123456], ['0,01', 1], ['21474836,47', 2147483647],
  ['R$ 45,90', 4590], ['R$45,90', 4590], ['R$\u00a050', 5000], ['R$ 50', 5000],
  ['50', 5000], ['1.234', 123400], ['1,234.56', null], ['total R$ 50', null], ['R$ 50 reais', null],
  ['21474836,48', null], ['0,00', null], ['-1,00', null], ['1.23,45', null]] as const)(
  'converte %s e descarta campos inválidos', async (valor, valorCentavos) => {
    const { chamar } = simular({ ...nota, valor, descricao: ' ', categoria: 'outros', data: '2026-02-29' })
    expect(await (await chamar()).json()).toEqual({ tipoDocumento: 'nota', valorCentavos,
      descricao: null, categoria: null, data: null, pagador: null, somenteMarcados: false })
  })

test('preserva os primeiros 200 caracteres da descrição e descarta categoria desconhecida', async () => {
  const descricao = 'x'.repeat(199) + '🎄'
  const { chamar } = simular({ ...nota, descricao: descricao + 'y', categoria: 'inventada' })
  expect(await (await chamar()).json()).toMatchObject({ descricao, categoria: null })
})

test('ilegível admite todos os campos nulos', async () => {
  const { chamar } = simular({ tipoDocumento: null, valor: null, descricao: null, categoria: null, data: null })
  expect(await (await chamar()).json()).toEqual({ tipoDocumento: null, valorCentavos: null,
    descricao: null, categoria: null, data: null, pagador: null, somenteMarcados: false })
})

test.each([
  ['pix', '  Lua Azul  ', 'Lua Azul'],
  ['pix', 'x'.repeat(199) + '🌙y', 'x'.repeat(199) + '🌙'],
  ['pix', '  ', null], ['pix', 42, null], ['nota', 'Lua Azul', null],
] as const)('valida pagador de %s (caso %#)', async (tipoDocumento, pagador, esperado) => {
  const { chamar } = simular({ ...nota, tipoDocumento, pagador })
  expect(await (await chamar()).json()).toMatchObject({ pagador: esperado })
})

test.each([
  ['50', ['R$ 12,01', '2.99'], 1500, true],
  ['50', ['25', '25'], 5000, true],
  ['50', ['25', '25,01'], null, true],
  ['50', ['25', '?'], null, true],
  [null, ['1.234,56'], 123456, true],
  [null, ['21474836,47', '0,01'], null, true],
  ['50', [], 5000, false], ['50', '25', 5000, false], ['50', ['25', 3], 5000, false],
] as const)('calcula itens marcados (caso %#)', async (valor, valoresMarcados, valorCentavos, somenteMarcados) => {
  const { chamar } = simular({ ...nota, valor, valoresMarcados })
  const leitura = await (await chamar()).json()
  expect(leitura).toMatchObject({ valorCentavos, somenteMarcados })
  expect(leitura).not.toHaveProperty('valoresMarcados')
})

test('método e corpo antes da sessão, caminho depois', async () => {
  const { chamar, getUser, download } = simular()
  expect((await chamar('', 'OPTIONS')).ok).toBe(true)
  expect((await chamar('', 'GET')).status).toBe(405)
  expect((await chamar('{')).status).toBe(400)
  expect((await chamar('{}')).status).toBe(400)
  expect(getUser).not.toHaveBeenCalled()
  getUser.mockResolvedValueOnce({ data: { user: null } })
  expect((await chamar('{"caminho":"../x"}')).status).toBe(401)
  expect((await chamar('{"caminho":"../x"}')).status).toBe(400)
  expect(download).not.toHaveBeenCalled()
})

test('arquivo alheio, assinatura inválida e excesso de tamanho não consomem cota', async () => {
  const { chamar, download, rpc, parse } = simular()
  download.mockResolvedValueOnce({ error: {}, data: null })
    .mockResolvedValueOnce({ data: new Blob(['falso'], { type: 'image/jpeg' }) })
    .mockResolvedValueOnce({ data: new Blob([jpeg, new Uint8Array(5242880)]) })
  for (const status of [403, 415, 413]) expect((await chamar()).status).toBe(status)
  expect(rpc).not.toHaveBeenCalled()
  expect(parse).not.toHaveBeenCalled()
})

test('31ª leitura ou erro do banco impede chamada à IA', async () => {
  const { chamar, rpc, parse } = simular()
  rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ error: {} })
  const resposta = await chamar()
  expect(resposta.status).toBe(429)
  expect(await resposta.json()).toEqual({ erro: 'Limite de leituras de hoje atingido.' })
  expect((await chamar()).status).toBeGreaterThanOrEqual(500)
  expect(parse).not.toHaveBeenCalled()
})

test('recusa, limite, esquema, JSON e rede sem expor detalhes', async () => {
  const { chamar, parse } = simular()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    for (const motivo of ['refusal', 'max_tokens']) parse.mockResolvedValueOnce({ stop_reason: motivo, parsed_output: nota })
    parse.mockResolvedValueOnce({ stop_reason: 'end_turn', parsed_output: null })
      .mockRejectedValueOnce(new SyntaxError(caminho)).mockRejectedValueOnce(new Error(caminho))
    for (let i = 0; i < 5; i++) {
      const r = await chamar()
      expect(r.ok).toBe(false)
      expect(await r.text()).not.toContain(caminho)
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain(caminho)
  } finally { log.mockRestore() }
})
