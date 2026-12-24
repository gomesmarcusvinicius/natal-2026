import { expect, test, type Page } from '@playwright/test'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso, sairNaTela } from '../etapa4/supabase-falso.ts'

const menu = (page: Page, nome: string) => page.locator('.item-menu:visible').filter({ hasText: nome })
const despesa = (descricao: string) => ({
  id: crypto.randomUUID(), autor_id: IDS.pessoaBia, pago_por_id: IDS.pessoaBia, valor_centavos: 5_000,
  data: '2026-12-23', descricao, categoria: 'alimentacao' as const, tipo_documento: 'sem_comprovante' as const,
  anexo_path: null, situacao: 'pendente' as const, motivo_recusa: null, decidida_em: null,
  criada_em: '2026-12-23T12:00:00Z', atualizada_em: '2026-12-23T12:00:00Z',
})

/** Segura as buscas de dados até soltar, como uma internet muito lenta. */
async function rede(page: Page) {
  let presa = false
  let soltar = () => {}
  let espera = Promise.resolve()
  await page.route(/\/rest\/v1\//, async rota => {
    if (presa && rota.request().method() === 'GET') {
      // O servidor responde com o que tinha quando o pedido chegou.
      const url = rota.request().url()
      const lista = url.includes('/despesas') ? JSON.stringify(estadoDespesas()) : null
      await espera
      if (lista) return rota.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: lista })
    }
    return rota.fallback()
  })
  let estadoDespesas: () => unknown = () => []
  return {
    prender(despesas: () => unknown) {
      estadoDespesas = despesas
      presa = true
      espera = new Promise<void>(r => { soltar = r })
    },
    soltar() { presa = false; soltar() },
  }
}

test('com a internet parada, as telas já carregadas abrem na hora e depois se atualizam', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push(despesa('Pão'))
  const r = await rede(page)
  await fazerLoginNaTela(page, 'caio')
  await expect(page.getByTestId('painel-ultimas')).toContainText('Pão')

  s.despesas.push(despesa('Queijo'))
  r.prender(() => s.despesas)
  for (const [aba, titulo] of [['Painel', 'Painel'], ['Rateio', 'Rateio'], ['Aprovar', 'Aprovar despesas'], ['Início', 'Olá, Caio Lima']] as const) {
    await menu(page, aba).first().click()
    await expect(page.getByRole('heading', { name: titulo, exact: true })).toBeVisible({ timeout: 1000 })
  }
  await menu(page, 'Despesas').click()
  await expect(page.getByTestId('item-despesa')).toHaveCount(1, { timeout: 1000 })
  r.soltar()
  await expect(page.getByTestId('item-despesa')).toHaveCount(2)
})

test('lista pedida antes de aprovar não desfaz a aprovação', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push(despesa('Pão'))
  const r = await rede(page)
  await fazerLoginNaTela(page, 'caio')
  await expect(page.getByTestId('painel-ultimas')).toContainText('Pão')
  r.prender(() => s.despesas)
  await menu(page, 'Aprovar').first().click()
  await page.getByRole('button', { name: 'Aprovar', exact: true }).last().click()
  await expect(page.getByText('Pão')).toHaveCount(0)
  r.soltar()
  await page.waitForTimeout(400)
  await expect(page.getByText('Pão')).toHaveCount(0)
  await menu(page, 'Início').click()
  await expect(page.getByTestId('painel-ultimas')).toContainText('Aprovado')
})

test('se a atualização falhar, mostra os últimos dados com aviso; sair apaga a memória', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push(despesa('Pão'))
  await fazerLoginNaTela(page, 'caio')
  await expect(page.getByTestId('painel-ultimas')).toContainText('Pão')
  s.falharListarDespesas = true
  for (const aba of ['Painel', 'Rateio', 'Aprovar', 'Despesas', 'Início']) {
    await menu(page, aba).first().click()
    await expect(page.getByText('Estes são os últimos dados carregados.')).toBeVisible()
  }
  await page.setViewportSize({ width: 375, height: 800 })
  await page.getByRole('button', { name: 'Abrir perfil' }).click()
  await sairNaTela(page)
  await fazerLoginNaTela(page, 'bia')
  await expect(page.getByText('Não foi possível carregar as despesas.')).toBeVisible()
  await expect(page.getByText('Pão')).toHaveCount(0)
})
