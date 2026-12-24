import { expect, test, type Page } from '@playwright/test'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso } from '../etapa4/supabase-falso.ts'

const abrirPainel = (page: Page) =>
  page.locator('.item-menu:visible').filter({ hasText: 'Painel' }).click()
const avatarDe = (page: Page, nome: string) =>
  page.getByRole('list', { name: 'Pessoas' }).locator('button', { hasText: nome }).locator('.avatar')
const borda = (page: Page, nome: string) =>
  avatarDe(page, nome).evaluate(el => {
    const c = getComputedStyle(el)
    return { cor: c.borderTopColor, largura: parseFloat(c.borderTopWidth), raio: c.borderRadius }
  })

for (const colorScheme of ['light', 'dark'] as const) {
  test(`desenho em círculo com a borda da cor da família (${colorScheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await page.emulateMedia({ colorScheme })
    const s = await instalarSupabaseFalso(page)
    s.pessoasComDesenho.push(IDS.pessoaCaio, IDS.pessoaDuda, IDS.pessoaBia)
    await fazerLoginNaTela(page, 'caio')

    // O desenho aparece também no topo e no Perfil, com a mesma borda.
    await expect(page.locator('.botao-avatar .avatar img')).toBeVisible()
    await abrirPainel(page)
    await expect(avatarDe(page, 'Caio').locator('img')).toBeVisible()
    await expect(avatarDe(page, 'Bia').locator('img')).toBeVisible()
    // Quem não tem desenho continua com as iniciais.
    await expect(avatarDe(page, 'Enzo')).toHaveText('EM')

    const [caio, duda, bia, enzo] = await Promise.all(
      ['Caio', 'Duda', 'Bia', 'Enzo'].map(n => borda(page, n)),
    )
    expect(caio).toEqual(duda)
    expect(bia).toEqual(enzo)
    expect(caio!.cor).not.toBe(bia!.cor)
    expect(caio!.raio).toBe('50%')
    expect(caio!.largura).toBeGreaterThanOrEqual(3)
    expect(
      await page.locator('.botao-avatar .avatar').evaluate(el => getComputedStyle(el).borderTopColor),
    ).toBe(caio!.cor)

    await page.locator('.botao-avatar').click()
    await expect(page.locator('.perfil .avatar-grande img')).toBeVisible()
  })
}

test('se a imagem não carregar, voltam as iniciais e o app segue normal', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.pessoasComDesenho.push(IDS.pessoaCaio)
  s.falharImagemDesenho = true
  await fazerLoginNaTela(page, 'caio')
  await abrirPainel(page)
  await expect(avatarDe(page, 'Caio')).toHaveText('CL')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
