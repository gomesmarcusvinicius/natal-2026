import { expect, test } from '@playwright/test'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso } from '../etapa4/supabase-falso.ts'

test('Painel: visões, avatares que mudam de tamanho, perfil da pessoa, situações, dias e previsão', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.configuracao[0]!.aluguel_total_centavos = 400_000
  const linhas = [
    ['Aluguel', 100_000, 'aluguel', 'aprovada', '2026-12-05', IDS.pessoaBia],
    ['Ceia', 40_000, 'alimentacao', 'aprovada', '2026-12-20', IDS.pessoaBia],
    ['Carvão', 6_000, 'alimentacao', 'pendente', '2026-12-20', IDS.pessoaBia],
    ['Gelo', 2_000, 'alimentacao', 'recusada', '2026-12-20', IDS.pessoaBia],
    ['Churrasco', 70_000, 'alimentacao', 'aprovada', '2026-12-24', IDS.pessoaDuda],
  ] as const
  linhas.forEach(([descricao, valor_centavos, categoria, situacao, data, pessoa], i) => {
    const em = `2026-12-20T1${i}:00:00Z`
    s.despesas.push({ id: crypto.randomUUID(), autor_id: pessoa, pago_por_id: pessoa, valor_centavos, data, descricao, categoria,
      tipo_documento: 'sem_comprovante', anexo_path: null, situacao, motivo_recusa: situacao === 'recusada' ? 'Sem nota' : null,
      decidida_em: null, criada_em: em, atualizada_em: em })
  })
  await fazerLoginNaTela(page, 'caio')
  await page.clock.setFixedTime(new Date('2026-12-25T12:00:00-03:00'))
  await page.locator('.item-menu:visible').filter({ hasText: 'Painel' }).click()

  // Casa: total, situações, dia de maior gasto e previsão
  const destaque = page.getByTestId('painel-destaque')
  await expect(destaque).toContainText('R$ 2.160,00')
  await expect(page.getByTestId('painel-situacao').getByRole('listitem')).toHaveText([
    /Aprovado.*3 despesas.*2\.100,00/, /Pendente.*1 despesa.*60,00/, /Recusado.*1 despesa.*20,00/,
  ])
  const dias = page.getByTestId('painel-dias')
  await expect(dias).toContainText('O dia em que mais gastamos foi 24/12')
  await expect(dias.getByRole('listitem')).toHaveText([/20\/12.*460,00/, /24\/12.*maior gasto.*700,00/])
  await expect(page.getByTestId('painel-categorias').getByRole('listitem')).toHaveText([/Alimentação.*1\.160,00/, /Aluguel.*1\.000,00/])
  // 4.000 de aluguel + 1.160 já lançados + 350 por dia em dois dias
  await expect(page.getByTestId('painel-previsao')).toContainText('R$ 5.860,00')
  await expect(page.getByTestId('painel-previsao')).toContainText('média de R$ 350,00 por dia')

  // Tocar no avatar abre o perfil, e a foto cresce
  const avatar = page.getByRole('list', { name: 'Pessoas' }).locator('button', { hasText: 'Bia' }).locator('.avatar')
  const lado = async () => (await avatar.boundingBox())!.width
  await expect.poll(lado).toBe(44)
  await page.getByRole('button', { name: 'Ver perfil de Bia Araújo' }).click()
  await expect(page.getByRole('button', { name: 'Individual', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(lado).toBe(144)
  await expect(destaque).toContainText('R$ 33,33 a receber')
  await expect(destaque).toContainText('Parte na divisão: R$ 366,67')
  const pessoa = page.getByTestId('painel-pessoa')
  await expect(pessoa).toContainText('3 despesas · R$ 1.460,00')
  await expect(pessoa).toContainText('R$ 1.400,00')
  await expect(pessoa).toContainText('R$ 60,00')

  // Trocar de pessoa pela lista (Duda pagou R$ 700,00 de alimentação; cota sem aluguel R$ 366,66 -> R$ 333,34 a receber)
  await page.getByLabel('Escolher pessoa').selectOption({ value: IDS.pessoaDuda })
  await expect(destaque).toContainText('R$ 333,34 a receber')

  // Família: tamanho médio, só quem é da família, saldo da família sem aluguel
  await page.getByRole('button', { name: 'Família', exact: true }).click()
  await expect(destaque).toContainText('Família Sol')
  await expect(destaque).toContainText('R$ 33,33 a pagar')
  await page.getByLabel('Escolher família').selectOption({ label: 'Família Mar' })
  await expect.poll(lado).toBe(84)
  await expect(destaque).toContainText('R$ 33,33 a receber')
  await page.getByRole('button', { name: 'Casa', exact: true }).click()
  await expect.poll(lado).toBe(44)
})
