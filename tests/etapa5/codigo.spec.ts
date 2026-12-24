import { expect, test, type Page } from '@playwright/test'
import { fazerLoginNaTela, instalarSupabaseFalso, sairNaTela } from '../etapa4/supabase-falso.ts'

async function abrir(page: Page) {
  await page.setViewportSize({ width: 320, height: 740 })
  const s = await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page, 'bia')
  await page.getByRole('button', { name: 'Abrir perfil' }).click()
  await page.getByRole('button', { name: 'Mudar código de acesso' }).click()
  return s
}
async function preencher(page: Page, atual: string, novo: string, repetido = novo) {
  await page.getByLabel('Código atual').fill(atual)
  await page.getByLabel('Novo código', { exact: true }).fill(novo)
  await page.getByLabel('Repita o novo código').fill(repetido)
  await page.getByRole('button', { name: 'Salvar novo código' }).click()
}
async function entrar(page: Page, codigo: string) {
  await page.getByLabel('Usuário').fill('Bia Araújo')
  await page.getByLabel('Código').fill(codigo)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

test('muda o código, continua dentro e só o novo passa a funcionar', async ({ page }) => {
  await abrir(page)
  await preencher(page, 'abcd 2345', 'praia2026')
  await expect(page.getByRole('status')).toContainText('Código alterado')
  await expect(page.getByRole('heading', { name: 'Bia Araújo' })).toBeVisible()
  await expect(page.getByLabel('Código atual')).toHaveCount(0)

  await sairNaTela(page)
  await entrar(page, 'ABCD2345')
  await expect(page.getByRole('alert')).toContainText('incorreto')
  await entrar(page, 'Praia 2026')
  await expect(page.getByRole('heading', { name: /Olá, Bia/ })).toBeVisible()
})

test('campos com erro, código atual errado e queda da internet não mudam nada', async ({ page }) => {
  const s = await abrir(page)
  await preencher(page, '', 'curto1', 'outro')
  await expect(page.getByText('Informe o código atual.')).toBeVisible()
  await expect(page.getByLabel('Código atual')).toBeFocused()
  await expect(page.getByText(/De 8 a 32/)).toBeVisible()
  await expect(page.getByText('Os dois códigos novos não são iguais.')).toBeVisible()
  await expect(page.locator('.form-codigo [aria-invalid="true"]')).toHaveCount(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  await preencher(page, 'ERRADO99', 'praia2026')
  await expect(page.getByRole('alert')).toHaveText('Código atual incorreto.')
  await expect(page.getByRole('heading', { name: 'Bia Araújo' })).toBeVisible()

  s.falharTrocaCodigo = true
  await preencher(page, 'ABCD2345', 'praia2026')
  await expect(page.getByRole('alert')).toContainText('conectar')
  await expect(page.getByLabel('Novo código', { exact: true })).toHaveValue('praia2026')

  await page.getByRole('button', { name: 'Cancelar' }).click()
  await sairNaTela(page)
  await entrar(page, 'ABCD2345')
  await expect(page.getByRole('heading', { name: /Olá, Bia/ })).toBeVisible()
})
