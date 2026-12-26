import { expect, test, type Page } from '@playwright/test'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso } from '../etapa4/supabase-falso.ts'

const abaMenu = (page: Page, nome: string) => page.locator('.item-menu:visible').filter({ hasText: nome })
const aluguelPago = (valor: number) => ({
  id: crypto.randomUUID(), autor_id: IDS.pessoaCaio, pago_por_id: IDS.pessoaCaio, valor_centavos: valor,
  data: '2026-12-10', descricao: 'Parte do aluguel', categoria: 'aluguel' as const, tipo_documento: 'pix' as const,
  anexo_path: null, situacao: 'aprovada' as const, motivo_recusa: null, decidida_em: null,
  criada_em: '2026-12-10T12:00:00Z', atualizada_em: '2026-12-10T12:00:00Z',
})

test('nome do app com a fonte de Natal e a árvore, e o resto em Google Sans', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await page.setViewportSize({ width: 320, height: 740 })
  const imagens: string[] = []
  page.on('response', r => { if (r.ok()) imagens.push(r.url()) })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Natal 2026' })).toBeVisible()
  await fazerLoginNaTela(page, 'caio')
  const nome = page.locator('header').getByRole('img', { name: 'Natal 2026' })
  await expect(nome).toBeVisible()
  // Cabe no celular mais estreito sem encolher a ponto de sumir.
  expect((await nome.boundingBox())!.width).toBeGreaterThan(80)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(imagens.some(u => /natal-2026.*\.svg/.test(u))).toBe(true)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check("16px 'Google Sans Variable'"))).toBe(true)
  expect(imagens.some(u => /google-sans-latin-wght.*\.woff2/.test(u))).toBe(true)
})

for (const [pago, rotulo, resto] of [
  [60_000, 'Falta pagar', 'R$ 1.400,00'],
  [200_000, 'Quitou', 'R$ 0,00'],
  [200_050, 'Quitou, pago a mais', 'R$ 0,50'],
] as const) {
  test(`aluguel da minha família em conta de subtração: ${rotulo}`, async ({ page }) => {
    const s = await instalarSupabaseFalso(page)
    s.configuracao[0]!.aluguel_total_centavos = 300_000
    // Três pagantes: cota de R$ 1.000,00; a Família Sol tem dois.
    s.pessoas.forEach(p => { p.pagante = p.familia_id === IDS.familiaSol || p.id === IDS.pessoaBia })
    s.despesas.push(aluguelPago(pago))
    await fazerLoginNaTela(page, 'caio')
    const linhas = page.getByTestId('aluguel-minha-familia').locator('dl > div')
    await expect(linhas).toHaveCount(3)
    await expect(linhas.nth(0)).toHaveText('DevidoR$ 2.000,00')
    await expect(linhas.nth(1).locator('dd')).toHaveText(/^−R\$ (600|2\.000),(00|50)$/)
    await expect(linhas.nth(2)).toHaveText(rotulo + resto)
    // Uma embaixo da outra, números alinhados à direita e a linha só antes do resultado.
    const m = await linhas.evaluateAll(ls => ls.map(l => ({
      y: l.getBoundingClientRect().top, d: Math.round(l.querySelector('dd')!.getBoundingClientRect().right),
      linha: parseFloat(getComputedStyle(l).borderTopWidth),
    })))
    expect(m[1]!.y).toBeGreaterThan(m[0]!.y)
    expect(m[2]!.y).toBeGreaterThan(m[1]!.y)
    expect(new Set(m.map(l => l.d)).size).toBe(1)
    expect(m.map(l => l.linha > 0)).toEqual([false, false, true])
  })
}

test('botão Enviar vira x vermelho com campo faltando, volta ao corrigir e vira check verde ao enviar', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page, 'caio')
  await abaMenu(page, 'Lançar').click()
  await page.getByRole('button', { name: 'Sem comprovante' }).click()
  const botao = page.locator('button[type="submit"]')
  const cor = () => botao.evaluate(b => getComputedStyle(b).backgroundColor)
  await expect(botao).toHaveText('Enviar')

  await botao.click()
  await expect(botao).toHaveAttribute('data-estado', 'falta')
  await expect(botao.locator('svg[data-icone="fechar"]')).toBeVisible()
  await expect.poll(cor).toBe('rgb(200, 30, 46)')
  await expect(botao).toHaveAccessibleName('Enviar')
  expect(s.despesas).toHaveLength(0)

  await page.getByLabel('Valor').fill('45,90')
  await page.getByLabel('Data').fill('2026-12-23')
  await page.getByLabel('Descrição').fill('Pão')
  await expect(botao).toHaveAttribute('data-estado', 'falta')
  await page.getByLabel('Produto').fill('Item de teste')
  await page.getByLabel('Categoria').selectOption('alimentacao')
  await expect(botao).toHaveText('Enviar')

  await botao.click()
  await expect(botao.locator('svg[data-icone="salvar"]')).toBeVisible()
  await expect.poll(cor).toBe('rgb(27, 127, 55)')
  expect(s.despesas).toHaveLength(1)
  await expect(page.getByRole('button', { name: 'Todas' })).toBeVisible()
})

test('se o envio falhar, o botão não vira check', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.falharInsertDespesaRede = true
  await fazerLoginNaTela(page, 'caio')
  await abaMenu(page, 'Lançar').click()
  await page.getByRole('button', { name: 'Sem comprovante' }).click()
  await page.getByLabel('Valor').fill('45,90')
  await page.getByLabel('Data').fill('2026-12-23')
  await page.getByLabel('Descrição').fill('Pão')
  await page.getByLabel('Produto').fill('Item de teste')
  await page.getByLabel('Categoria').selectOption('alimentacao')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('button[type="submit"]')).toHaveText('Enviar')
})
