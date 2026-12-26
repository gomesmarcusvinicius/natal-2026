import { expect, test, type Page } from '@playwright/test'
import { criarPngFicticio, fazerLoginNaTela, instalarSupabaseFalso, sairNaTela } from './supabase-falso.ts'
const png = { name: 'n.png', mimeType: 'image/png', buffer: criarPngFicticio(300, 400) }
async function comFoto(page: Page) {
  await fazerLoginNaTela(page)
  await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
  await page.locator('#entrada-arquivo-lancar').setInputFiles(png)
  await expect(page.getByLabel('Valor')).toHaveValue('45,90')
}
test('A: trocar de aba durante o envio mantém o comprovante', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await comFoto(page)
  s.atrasoInsertMs = 1000
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Enviando...' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.getByRole('navigation').getByRole('button', { name: 'Despesas' }).click()
  await expect.poll(() => s.despesas.length).toBe(1)
  await page.waitForTimeout(300)
  expect(s.arquivos.has(s.despesas[0]!.anexo_path!)).toBe(true)
})
async function respostaPerdida(page: Page) {
  let n = 0
  await page.route('http://supabase.test/rest/v1/despesas*', async r => {
    if (r.request().method() === 'POST' && n++ === 0) {
      await page.evaluate(async ([u, h, b]) => { await fetch(u as string, { method: 'POST', headers: { ...(h as object), 'x-gravar': '1' }, body: b as string }) },
        [r.request().url() + (r.request().url().includes('?') ? '&' : '?') + 'x=1', { authorization: r.request().headers()['authorization'], 'content-type': 'application/json' }, r.request().postData()])
      return r.abort('failed')
    }
    return r.fallback()
  })
}
test('B: resposta perdida e nova tentativa não acusa duplicidade consigo mesma', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await comFoto(page); await respostaPerdida(page)
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  expect(s.despesas.length).toBe(1)
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await page.waitForTimeout(500)
  await expect(page.getByText('Já existe despesa parecida')).toHaveCount(0)
})
test('C: resposta perdida, valor corrigido e reenviado grava o valor corrigido', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await comFoto(page); await respostaPerdida(page)
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Valor').fill('99,00')
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await page.waitForTimeout(500)
  expect(s.despesas.map(d => d.valor_centavos)).toEqual([9900])
})
test('D: ir a Despesas e voltar mantém o que foi digitado', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
  await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
  await page.getByLabel('Descrição').fill('Gelo')
  const nav = page.getByRole('navigation')
  await nav.getByRole('button', { name: 'Despesas' }).click()
  await nav.getByRole('button', { name: 'Lançar' }).click()
  await expect(page.getByLabel('Descrição')).toHaveValue('Gelo', { timeout: 2000 })
})

test('E: falha no update em Trocar comprovante e na edição não apaga arquivo novo e só apaga antigo após confirmar', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  const anexoInicial = '20000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000010.jpg'
  s.arquivos.set(anexoInicial, {
    caminho: anexoInicial,
    contentType: 'image/jpeg',
    bytes: Buffer.from('inicial'),
  })
  s.despesas.push({
    id: '60000000-0000-4000-8000-000000000010',
    autor_id: '30000000-0000-4000-8000-000000000001',
    pago_por_id: '30000000-0000-4000-8000-000000000001',
    valor_centavos: 3200,
    data: '2026-12-23',
    descricao: 'Sorvete da tarde',
    categoria: 'alimentacao',
    tipo_documento: 'nota',
    anexo_path: anexoInicial,
    situacao: 'pendente',
    motivo_recusa: null,
    decidida_em: null,
    criada_em: '2026-12-23T08:00:00Z',
    atualizada_em: '2026-12-23T08:00:00Z',
  })

  await fazerLoginNaTela(page)
  await page.getByRole('navigation').getByRole('button', { name: 'Despesas' }).click()
  await page.getByText('Sorvete da tarde').click()

  // 1. Trocar comprovante: se o update falhar (ou perder resposta), nem o arquivo novo nem o antigo são apagados
  s.falharUpdateDespesa = true
  await page.locator('input[data-testid="entrada-trocar-comprovante"]').setInputFiles(png)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(s.arquivosEnviados).toHaveLength(1)
  const novoTrocaFalha = s.arquivosEnviados[0]!.caminho
  expect(s.arquivos.has(novoTrocaFalha)).toBe(true)
  expect(s.arquivos.has(anexoInicial)).toBe(true)

  // Quando o update de Trocar comprovante confirma, apaga o antigo e mantém o novo
  s.falharUpdateDespesa = false
  await page.locator('input[data-testid="entrada-trocar-comprovante"]').setInputFiles(png)
  await expect.poll(() => s.despesas[0]!.anexo_path).not.toBe(anexoInicial)
  const anexoAposTroca = s.despesas[0]!.anexo_path!
  await expect.poll(() => s.arquivos.has(anexoInicial)).toBe(false)
  expect(s.arquivos.has(anexoAposTroca)).toBe(true)

  // 2. Edição: se o update falhar, nem o arquivo novo nem o antigo são apagados
  await page.getByRole('button', { name: 'Editar' }).click()
  await page.locator('#entrada-comprovante-edicao').setInputFiles(png)
  s.falharUpdateDespesa = true
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  const novoEdicaoFalha = s.arquivosEnviados.at(-1)!.caminho
  expect(s.arquivos.has(novoEdicaoFalha)).toBe(true)
  expect(s.arquivos.has(anexoAposTroca)).toBe(true)

  // Quando o update na edição confirma, apaga o antigo e mantém o novo
  s.falharUpdateDespesa = false
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible()
  const anexoFinal = s.despesas[0]!.anexo_path!
  expect(s.arquivos.has(anexoFinal)).toBe(true)
  await expect.poll(() => s.arquivos.has(anexoAposTroca)).toBe(false)
})

test('F: gera link de 60 s no toque em Ver comprovante (mesmo após > 60 s no detalhe), abre diálogo na hora e permite tentar de novo se falhar', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-23T15:00:00Z') })
  const s = await instalarSupabaseFalso(page)
  const anexoPath = '20000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000020.jpg'
  const bytesFoto = criarPngFicticio(160, 160)
  s.despesas.push({
    id: '60000000-0000-4000-8000-000000000020',
    autor_id: '30000000-0000-4000-8000-000000000001',
    pago_por_id: '30000000-0000-4000-8000-000000000001',
    valor_centavos: 5800,
    data: '2026-12-23',
    descricao: 'Protetor solar',
    categoria: 'outros',
    tipo_documento: 'nota',
    anexo_path: anexoPath,
    situacao: 'pendente',
    motivo_recusa: null,
    decidida_em: null,
    criada_em: '2026-12-23T09:00:00Z',
    atualizada_em: '2026-12-23T09:00:00Z',
  })

  let falharSign = false
  let segurarSign: (() => Promise<void>) | null = null

  await page.route('http://supabase.test/storage/v1/object/sign/comprovantes/**', async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    if (segurarSign) await segurarSign()
    if (falharSign) {
      return route.fulfill({
        status: 500,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify({ error: 'Internal', message: 'Erro ao gerar link' }),
      })
    }
    const corpo = JSON.parse(route.request().postData() ?? '{}') as { expiresIn?: number }
    const expiresIn = corpo.expiresIn ?? 0
    const agora = await page.evaluate(() => Date.now())
    s.urlsAssinadas.push({ caminho: anexoPath, expiresIn })
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify({
        signedURL: `/object/sign/comprovantes/${anexoPath}?expira=${agora + expiresIn * 1000}`,
      }),
    })
  })

  await page.context().route('http://supabase.test/storage/v1/object/sign/comprovantes/**', async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    const expira = Number(new URL(route.request().url()).searchParams.get('expira') ?? '0')
    const agora = await page.evaluate(() => Date.now())
    if (agora > expira) {
      return route.fulfill({ status: 400, contentType: 'text/plain', body: 'Link expirado' })
    }
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'image/png' },
      body: bytesFoto,
    })
  })

  await fazerLoginNaTela(page)
  await page.getByRole('navigation').getByRole('button', { name: 'Despesas' }).click()
  await page.getByText('Protetor solar').click()
  await expect(page.getByText('Ver comprovante')).toBeVisible()

  // Fica com o detalhe aberto por mais de 60 s: nenhum link deve ter sido gerado ao abrir o detalhe
  await page.clock.runFor(65_000)
  expect(s.urlsAssinadas).toHaveLength(0)

  // Ao tocar em Ver comprovante, o diálogo abre na hora (antes de o sign responder) em carregando e depois exibe a foto
  let avisarSign!: () => void
  const signChegou = new Promise<void>(r => {
    avisarSign = r
  })
  let liberarSign!: () => void
  segurarSign = () => {
    avisarSign()
    return new Promise<void>(r => {
      liberarSign = r
    })
  }

  await page.getByText('Ver comprovante').click()
  const dialogo = page.locator('dialog[open]')
  await expect(dialogo).toBeVisible()
  await expect(dialogo.getByRole('status')).toBeVisible()
  await signChegou
  liberarSign()
  segurarSign = null

  await expect(dialogo.locator('img')).toBeVisible()
  expect(s.urlsAssinadas).toEqual([{ caminho: anexoPath, expiresIn: 60 }])
  await dialogo.getByRole('button', { name: 'Fechar' }).click()
  await expect(dialogo).toHaveCount(0)

  // Se a geração do link falhar, mostra erro com Tentar de novo dentro do diálogo
  falharSign = true
  await page.getByText('Ver comprovante').click()
  await expect(dialogo.getByRole('alert')).toBeVisible()
  await expect(dialogo.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
  await dialogo.getByRole('button', { name: 'Fechar' }).click()
})

test('G: cancelar após início de insert não apaga comprovante; 23505 com falha no update mostra erro; envio concluído em outra aba atualiza lista sem atrapalhar e reseta Lançar', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push({
    id: '60000000-0000-4000-8000-000000000099',
    autor_id: '30000000-0000-4000-8000-000000000001',
    pago_por_id: '30000000-0000-4000-8000-000000000001',
    valor_centavos: 1500,
    data: '2026-12-23',
    descricao: 'Água mineral',
    categoria: 'alimentacao',
    tipo_documento: 'sem_comprovante',
    anexo_path: null,
    situacao: 'pendente',
    motivo_recusa: null,
    decidida_em: null,
    criada_em: '2026-12-23T07:00:00Z',
    atualizada_em: '2026-12-23T07:00:00Z',
  })

  // 1. Resposta perdida -> 23505 com falha no update mostra erro; depois Cancelar NÃO apaga o comprovante
  await comFoto(page)
  await respostaPerdida(page)
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  const anexoGravado = s.despesas[1]!.anexo_path!

  s.falharUpdateDespesa = true
  await page.getByLabel('Valor').fill('55,00')
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  s.falharUpdateDespesa = false

  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('button', { name: 'Digitar sem comprovante' })).toBeVisible()
  expect(s.arquivos.has(anexoGravado)).toBe(true)

  // 2. Envio lento que termina enquanto a pessoa já trocou para Despesas (e abriu um detalhe):
  // não fecha o detalhe aberto, a lista de Despesas mostra a nova despesa e Lançar voltou à escolha inicial
  await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
  await page.getByLabel('Valor').fill('72,00')
  await page.getByLabel('Data').fill('2026-12-24')
  await page.getByLabel('Descrição').fill('Frutas tropicais')
  await page.getByLabel('Produto').fill('Item de teste')
  await page.getByLabel('Categoria').selectOption('alimentacao')

  s.atrasoInsertMs = 900
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Enviando...' })).toBeVisible()

  const nav = page.getByRole('navigation')
  await nav.getByRole('button', { name: 'Despesas' }).click()
  await page.getByText('Água mineral').click()
  await expect(page.getByRole('button', { name: 'Voltar para lista' })).toBeVisible()

  await expect.poll(() => s.despesas.some(d => d.descricao === 'Frutas tropicais')).toBe(true)
  // Continua no detalhe sem ser interrompida
  await expect(page.getByRole('heading', { name: 'Água mineral' })).toBeVisible()

  await page.getByRole('button', { name: 'Voltar para lista' }).click()
  await expect(page.getByText('Frutas tropicais')).toBeVisible()

  await nav.getByRole('button', { name: 'Lançar' }).click()
  await expect(page.getByRole('button', { name: 'Digitar sem comprovante' })).toBeVisible()
})

test('H: Sair sem internet apaga o acesso do aparelho', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.route('http://supabase.test/auth/v1/logout*', r => r.abort('failed'))
  await sairNaTela(page)
  await expect(page.getByLabel('Usuário')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Usuário')).toBeVisible()
})
