import { expect, test, type Page } from '@playwright/test'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso, sairNaTela } from '../etapa4/supabase-falso.ts'

const irPara = (page: Page, nome: string) =>
  page.locator('.item-menu:visible').filter({ hasText: nome }).click()
const compra = (extra = {}) => ({
  id: crypto.randomUUID(), autor_id: IDS.pessoaBia, pago_por_id: IDS.pessoaBia, valor_centavos: 900, data: '2026-12-24',
  descricao: 'Mercado', categoria: 'alimentacao' as const,
  itens: [{ nome: 'Pão', quantidade: 3, unidade: 'un' as const, unitarioCentavos: 300, totalCentavos: 900, categoria: 'alimentacao' as const }],
  tipo_documento: 'sem_comprovante' as const, anexo_path: null, situacao: 'aprovada' as const, motivo_recusa: null, decidida_em: null,
  criada_em: '2026-12-24T10:00:00Z', atualizada_em: '2026-12-24T10:00:00Z', ...extra,
})

test('administrador interrompe e libera; os outros não lançam nesse intervalo', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page, 'caio')
  await irPara(page, 'Aprovar')
  await page.getByRole('button', { name: 'Interromper lançamentos' }).click()
  await expect(page.getByRole('button', { name: 'Liberar lançamentos' })).toBeVisible()
  expect(s.configuracao[0]!.lancamentos_abertos).toBe(false)
  await irPara(page, 'Lançar')
  await expect(page.getByRole('button', { name: 'Digitar sem comprovante' })).toBeVisible()
  await sairNaTela(page)

  await fazerLoginNaTela(page, 'bia')
  await expect(page.getByText('interrompeu os lançamentos').filter({ visible: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tirar foto' })).toHaveCount(0)
  await irPara(page, 'Lançar')
  await expect(page.getByText('interrompeu os lançamentos').filter({ visible: true })).toBeVisible()

  s.configuracao[0]!.lancamentos_abertos = true
  await irPara(page, 'Despesas')
  await irPara(page, 'Lançar')
  await expect(page.getByRole('button', { name: 'Digitar sem comprovante' })).toBeVisible()
})

test('quem estava preenchendo recebe o aviso e não perde o que digitou', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await irPara(page, 'Lançar')
  await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
  await page.getByLabel('Data').fill('2026-12-24')
  await page.getByLabel('Descrição').fill('Feira')
  await page.getByLabel('Produto').fill('Batata')
  await page.getByLabel('Quantidade').fill('1')
  await page.getByLabel('Valor de cada').fill('9,98')
  await page.getByLabel('Categoria').selectOption('alimentacao')
  s.configuracao[0]!.lancamentos_abertos = false
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('interrompeu os lançamentos')
  await expect(page.getByLabel('Produto')).toHaveValue('Batata')
  expect(s.despesas).toHaveLength(0)
})

for (const largura of [320, 1280]) {
  test(`relatório completo em ${largura} px`, async ({ page }) => {
    const s = await instalarSupabaseFalso(page)
    s.configuracao[0]!.aluguel_total_centavos = 1000
    s.pessoas.find(p => p.id === IDS.pessoaDuda)!.isento_aluguel = true
    s.despesas.push(
      compra(),
      compra({ descricao: 'Gelo', data: '2026-12-25', situacao: 'pendente' }),
      compra({ categoria: 'aluguel', itens: null, valor_centavos: 500, descricao: 'Parcela' }),
    )
    await page.setViewportSize({ width: largura, height: 800 })
    await fazerLoginNaTela(page, 'caio')
    await irPara(page, 'Aprovar')
    await page.getByRole('button', { name: 'Gerar relatório' }).click()

    await expect(page.getByTestId('relatorio-pendentes')).toContainText('R$ 9,00 em despesas')
    const resumo = page.getByTestId('relatorio-resumo')
    await expect(resumo).toContainText('Pessoas na casa4')
    await expect(resumo).toContainText('Pagantes do aluguel2')
    await expect(resumo).toContainText('Pagantes das despesas3')
    await expect(resumo).toContainText('Paga só as despesasDuda Nunes')
    await expect(page.getByTestId('relatorio-aluguel')).toContainText('Falta pagarR$ 5,00')
    const dias = page.getByTestId('relatorio-dias')
    await expect(dias).toContainText('Comprado por Bia Araújo · Sem comprovante')
    await expect(dias.getByRole('row', { name: /Pão/ })).toContainText('3 un')
    await expect(dias).not.toContainText('Gelo')
    await expect(page.getByTestId('relatorio-individual').getByRole('row', { name: /Bia/ })).toContainText('6,00 a receber')
    await expect(page.getByTestId('relatorio-familias')).toContainText('Família Mar')
    await expect(page.locator('.relatorio')).not.toContainText('paga para')
    await expect(page.getByTestId('relatorio-acordo')).toContainText('ainda não foi pedida')
    await expect(page.getByRole('button', { name: 'Aprovar contas' })).toHaveCount(0)
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(sobra).toBeLessThanOrEqual(0)

    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('button', { name: 'Salvar em PDF ou imprimir' })).toBeHidden()
    await expect(page.getByRole('navigation')).toBeHidden()
    await expect(resumo).toBeVisible()
  })
}

test('relatório e fechamento são só do administrador', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await expect(page.getByRole('button', { name: 'Abrir perfil' }).or(page.getByText('Bia Araújo')).first()).toBeVisible()
  await expect(page.locator('.item-menu').filter({ hasText: 'Aprovar' })).toHaveCount(0)
})

test('pedido avisa cada pagante, e a resposta entra no relatório com data e hora', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push(compra({ situacao: 'pendente' }))
  await fazerLoginNaTela(page, 'caio')
  await irPara(page, 'Aprovar')
  const pedir = page.getByRole('button', { name: 'Pedir aprovação das contas' })
  await expect(pedir).toBeDisabled()
  await page.getByRole('button', { name: 'Aprovar', exact: true }).last().click()
  await pedir.click()
  await expect(page.getByTestId('fechamento')).toContainText('0 de 3 aprovaram')
  await expect(page.locator('.aviso-contas')).toBeVisible()
  await sairNaTela(page)

  await fazerLoginNaTela(page, 'duda')
  await page.getByRole('button', { name: 'Conferir e responder' }).click()
  await page.getByRole('button', { name: 'Não aprovar' }).click()
  await page.getByRole('button', { name: 'Enviar resposta' }).click()
  await expect(page.getByRole('alert')).toContainText('Escreva o que precisa ser corrigido')
  expect(s.assinaturas).toHaveLength(0)
  await page.getByLabel('O que precisa ser corrigido?').fill('Falta o gelo')
  await page.getByRole('button', { name: 'Enviar resposta' }).click()
  const quadro = page.getByTestId('relatorio-acordo')
  await expect(quadro.getByRole('row', { name: /Duda/ })).toContainText('Não aprovado em 29/12/2026 às 20:45. Motivo: Falta o gelo')
  await expect(page.getByRole('button', { name: 'Aprovar contas' })).toBeVisible()
  await sairNaTela(page)

  await fazerLoginNaTela(page, 'bia')
  await page.getByRole('button', { name: 'Conferir e responder' }).click()
  await page.getByRole('button', { name: 'Aprovar contas' }).click()
  await expect(quadro.getByRole('row', { name: /Bia/ })).toContainText('Assinado eletronicamente em 29/12/2026 às 20:45')
  await expect(quadro.getByRole('row', { name: /Caio/ })).toContainText('Aguardando resposta')
  await expect(page.getByRole('button', { name: 'Aprovar contas' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Voltar' }).click()
  await expect(page.locator('.aviso-contas')).toHaveCount(0)
})

test('se as contas mudaram enquanto a pessoa lia, a assinatura não vale', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.configuracao[0]!.aprovacao_pedida_em = '2026-12-29T23:00:00.123456+00:00'
  await fazerLoginNaTela(page)
  await page.getByRole('button', { name: 'Conferir e responder' }).click()
  await page.getByRole('button', { name: 'Aprovar contas' }).waitFor()
  s.configuracao[0]!.aprovacao_pedida_em = null
  await page.getByRole('button', { name: 'Aprovar contas' }).click()
  await expect(page.getByRole('alert')).toContainText('As contas mudaram')
  expect(s.assinaturas).toHaveLength(0)
})
