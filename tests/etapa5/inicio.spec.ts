import { expect, test, type Page } from '@playwright/test'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso, sairNaTela } from '../etapa4/supabase-falso.ts'

async function verificarMedidas320(page: Page) {
  return page.evaluate(() => {
    const rolagemOk = document.documentElement.scrollWidth <= document.documentElement.clientWidth
    const elementosTexto = [...document.querySelectorAll('body *')].filter(el => {
      const html = el as HTMLElement
      if (html.classList.contains('sr-only')) return false
      const estilo = getComputedStyle(html)
      if (estilo.display === 'none' || estilo.visibility === 'hidden') return false
      return [...html.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
    })
    const textosAbas = elementosTexto.filter(el => Boolean(el.closest('nav')))
    const textosForaAbas = elementosTexto.filter(el => !el.closest('nav'))
    const menorFonteAbas = textosAbas.length
      ? Math.min(...textosAbas.map(el => Number.parseFloat(getComputedStyle(el).fontSize)))
      : 16
    const menorFonteForaAbas = textosForaAbas.length
      ? Math.min(...textosForaAbas.map(el => Number.parseFloat(getComputedStyle(el).fontSize)))
      : 16

    const interativos = [
      ...document.querySelectorAll('button, a, input:not([hidden]):not(.sr-only), select, textarea'),
    ].filter(el => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
    const menorAlturaAlvo = Math.min(...interativos.map(el => el.getBoundingClientRect().height))
    const menorLarguraAlvo = Math.min(...interativos.map(el => el.getBoundingClientRect().width))

    const camposSemRotulo = [...document.querySelectorAll('input, select, textarea')].filter(el => {
      const id = el.getAttribute('id')
      return !id || !document.querySelector(`label[for="${id}"]`)
    }).length

    return {
      rolagemOk,
      menorFonteAbas,
      menorFonteForaAbas,
      menorAlturaAlvo,
      menorLarguraAlvo,
      camposSemRotulo,
    }
  })
}

test.describe('Tela Início e navegação por abas', () => {
  test('abre em Início, oculta Aprovar para não-administrador, mantém Lançar montada e exibe 5 abas em 320 px sem rolagem lateral', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      {
        id: '70000000-0000-4000-8000-000000000001',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        valor_centavos: 12000,
        data: '2026-12-24',
        descricao: 'Carvão churrasco',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T09:00:00.111111+00:00',
        atualizada_em: '2026-12-23T09:00:00.111111+00:00',
      },
      {
        id: '70000000-0000-4000-8000-000000000002',
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        valor_centavos: 8000,
        data: '2026-12-24',
        descricao: 'Guirlanda da porta',
        categoria: 'decoracao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T10:00:00.222222+00:00',
        atualizada_em: '2026-12-23T10:00:00.222222+00:00',
      },
    )

    await page.setViewportSize({ width: 320, height: 640 })

    // 1. Não-administrador (Bia): abre em Início, vê 4 abas e não vê Aprovar nem edição de aluguel
    await fazerLoginNaTela(page, 'bia')
    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    await expect(nav.getByRole('button', { name: 'Início' })).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('button', { name: 'Lançar' })).toBeVisible()
    await expect(nav.getByRole('button', { name: 'Despesas' })).toBeVisible()
    await expect(nav.getByRole('button', { name: 'Rateio' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Aprovar/i })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: /Aprovar/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /total do aluguel/i })).toHaveCount(0)

    // Ação rápida Digitar abre Lançar já no formulário, que permanece montada ao trocar de abas
    await page.getByRole('button', { name: 'Digitar' }).click()
    await page.getByLabel('Descrição').fill('Panetone artesanal')

    await nav.getByRole('button', { name: 'Início' }).click()
    await expect(page.getByRole('button', { name: 'Digitar' })).toBeVisible()
    await nav.getByRole('button', { name: 'Rateio' }).click()
    await expect(page.getByRole('heading', { name: 'Rateio' })).toBeVisible()
    await nav.getByRole('button', { name: 'Lançar' }).click()
    await expect(page.getByLabel('Descrição')).toHaveValue('Panetone artesanal')

    await sairNaTela(page)

    // 2. Administrador (Caio) em 320 px: 5 abas com contador de pendentes (2), >= 14 px nas abas, >= 16 px fora, alvo >= 44 px e sem rolagem lateral
    await fazerLoginNaTela(page, 'caio')
    const abas = page.locator('.item-menu:visible')
    const abaAprovar = abas.filter({ hasText: 'Aprovar' })
    await expect(abaAprovar).toBeVisible()
    await expect(abaAprovar).toContainText('2')

    for (const nomeAba of ['Início', 'Rateio', 'Aprovar'] as const) {
      await abas.filter({ hasText: nomeAba }).click()
      const medidas = await verificarMedidas320(page)
      expect(medidas.rolagemOk).toBe(true)
      expect(medidas.menorFonteAbas).toBeGreaterThanOrEqual(14)
      expect(medidas.menorFonteForaAbas).toBeGreaterThanOrEqual(16)
      expect(medidas.menorAlturaAlvo).toBeGreaterThanOrEqual(44)
      expect(medidas.menorLarguraAlvo).toBeGreaterThanOrEqual(44)
      expect(medidas.camposSemRotulo).toBe(0)
    }
  })

  test('mostra estados vazio e erro com Tentar de novo, totais, aluguel sem/com total e situação da família (a receber, a pagar, quite e sem pagantes)', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.falharListarDespesas = true

    await fazerLoginNaTela(page, 'caio')

    const tentarDeNovo = page.getByRole('button', { name: 'Tentar de novo' })
    await expect(tentarDeNovo).toBeVisible()

    // Recupera para estado vazio (sem despesas e sem total de aluguel)
    sb.falharListarDespesas = false
    await tentarDeNovo.click()
    await expect(page.getByText(/nenhuma despesa lançada/i)).toBeVisible()

    const painelAluguel = page.getByTestId('painel-aluguel')
    await expect(painelAluguel).toContainText('R$ 0,00')
    await expect(painelAluguel).not.toContainText(/falta/i)

    const painelFamilia = page.getByTestId('painel-minha-familia')
    await expect(painelFamilia).toContainText('Família Sol')
    await expect(painelFamilia).toContainText(/quite/i)

    // Adiciona despesas:
    // - Aluguel aprovado pago por Bia (Família Mar): R$ 1.500,00 (fica fora do rateio)
    // - Alimentação aprovada paga por Bia (Família Mar): R$ 1.500,00 (entra no rateio)
    // - Aluguel pendente pago por Duda: R$ 1.000,00 (não entra em aluguel pago nem aprovado)
    // - Alimentação recusada: R$ 500,00 (ignorada)
    // Pagantes: Bia (Mar), Caio (Sol), Duda (Sol) -> 3 pagantes -> cota do rateio R$ 500,00 cada.
    // Família Sol (Caio + Duda): custo R$ 1.000,00, pagou R$ 0,00 -> R$ 1.000,00 a pagar.
    // Família Mar (Bia): custo R$ 500,00, pagou R$ 1.500,00 -> R$ 1.000,00 a receber.
    sb.despesas.push(
      {
        id: '70000000-0000-4000-8000-000000000010',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        valor_centavos: 150_000,
        data: '2026-12-23',
        descricao: 'Sinal do aluguel',
        categoria: 'aluguel',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'aprovada',
        motivo_recusa: null,
        decidida_em: '2026-12-23T10:00:00Z',
        criada_em: '2026-12-23T10:00:00Z',
        atualizada_em: '2026-12-23T10:00:00Z',
      },
      {
        id: '70000000-0000-4000-8000-000000000013',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        valor_centavos: 150_000,
        data: '2026-12-23',
        descricao: 'Compras da ceia aprovadas',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'aprovada',
        motivo_recusa: null,
        decidida_em: '2026-12-23T10:30:00Z',
        criada_em: '2026-12-23T10:30:00Z',
        atualizada_em: '2026-12-23T10:30:00Z',
      },
      {
        id: '70000000-0000-4000-8000-000000000011',
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        valor_centavos: 100_000,
        data: '2026-12-24',
        descricao: 'Segunda parcela aluguel pendente',
        categoria: 'aluguel',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T11:00:00Z',
        atualizada_em: '2026-12-23T11:00:00Z',
      },
      {
        id: '70000000-0000-4000-8000-000000000012',
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        valor_centavos: 50_000,
        data: '2026-12-24',
        descricao: 'Item recusado',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'recusada',
        motivo_recusa: 'Duplicado',
        decidida_em: '2026-12-23T11:30:00Z',
        criada_em: '2026-12-23T11:20:00Z',
        atualizada_em: '2026-12-23T11:30:00Z',
      },
    )

    // Admin abre o campo de aluguel e digita; visibilitychange relê os dados sem apagar o texto digitado
    await page.getByRole('button', { name: 'Informar total do aluguel' }).click()
    const campoAluguel = page.getByLabel('Valor total do aluguel')
    await campoAluguel.fill('4.000,00')

    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    const painelTotais = page.getByTestId('painel-totais')
    await expect(painelTotais).toContainText('R$ 3.000,00')
    await expect(painelTotais).toContainText('R$ 1.000,00')
    await expect(campoAluguel).toHaveValue('4.000,00')
    await expect(painelFamilia).toContainText('R$ 1.000,00 a pagar')

    // Salva total do aluguel R$ 4.000,00 e depois altera para R$ 4.500,00
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(painelAluguel).toContainText('R$ 1.500,00')
    await expect(painelAluguel).toContainText('R$ 4.000,00')
    await expect(painelAluguel).toContainText('R$ 2.500,00')

    await page.getByRole('button', { name: 'Alterar total do aluguel' }).click()
    await page.getByLabel('Valor total do aluguel').fill('4500,00')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(painelAluguel).toContainText('R$ 4.500,00')
    await expect(painelAluguel).toContainText('R$ 3.000,00')
    expect(sb.configuracao[0]!.aluguel_total_centavos).toBe(450_000)

    // Entra como Bia (Família Mar) -> vê R$ 1.000,00 a receber
    await sairNaTela(page)
    await fazerLoginNaTela(page, 'bia')
    await expect(page.getByTestId('painel-minha-familia')).toContainText('Família Mar')
    await expect(page.getByTestId('painel-minha-familia')).toContainText('R$ 1.000,00 a receber')

    // Se não houver nenhum pagante cadastrado, Início avisa em vez de quebrar
    for (const p of sb.pessoas) p.pagante = false
    await page.getByRole('navigation').getByRole('button', { name: 'Despesas' }).click()
    await page.getByRole('navigation').getByRole('button', { name: 'Início' }).click()
    await expect(page.getByTestId('painel-minha-familia')).toContainText(/não há pagantes/i)
  })
})
