import { expect, test, type Page } from '@playwright/test'
import {
  criarPngFicticio,
  fazerLoginNaTela,
  IDS,
  instalarSupabaseFalso,
  sairNaTela,
  type DespesaLinha,
} from '../etapa4/supabase-falso.ts'

const abaMenu = (page: Page, nome: string) =>
  page.locator('.item-menu:visible').filter({ hasText: nome })

function novaDespesa(parcial: Partial<DespesaLinha> & { id: string; descricao: string }): DespesaLinha {
  return {
    autor_id: IDS.pessoaBia,
    pago_por_id: IDS.pessoaBia,
    valor_centavos: 10_000,
    data: '2026-12-23',
    categoria: 'alimentacao',
    tipo_documento: 'sem_comprovante',
    anexo_path: null,
    situacao: 'aprovada',
    motivo_recusa: null,
    decidida_em: '2026-12-23T10:00:00Z',
    criada_em: '2026-12-23T10:00:00Z',
    atualizada_em: '2026-12-23T10:00:00Z',
    ...parcial,
  }
}

test.describe('Melhorias Etapa 5 (Blocos 1 a 6)', () => {
  test('Bloco 1: aluguel fora do rateio em Início, Painel e Rateio, seção Aluguel por família e famílias vazias ocultas', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)

    // Família sem nenhuma pessoa não deve aparecer em nenhuma tela
    sb.familias.push({ id: '10000000-0000-4000-8000-000000000099', nome: 'Família Brisa Vazia' })

    sb.despesas.push(
      novaDespesa({
        id: 'a1000000-0000-4000-8000-000000000001',
        descricao: 'Sinal aluguel Bia',
        categoria: 'aluguel',
        valor_centavos: 120_000,
        pago_por_id: IDS.pessoaBia,
      }),
      novaDespesa({
        id: 'a1000000-0000-4000-8000-000000000002',
        descricao: 'Parcela aluguel Caio',
        categoria: 'aluguel',
        valor_centavos: 50_000,
        autor_id: IDS.pessoaCaio,
        pago_por_id: IDS.pessoaCaio,
      }),
      novaDespesa({
        id: 'a1000000-0000-4000-8000-000000000003',
        descricao: 'Parcela aluguel Duda pendente',
        categoria: 'aluguel',
        valor_centavos: 40_000,
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        situacao: 'pendente',
        decidida_em: null,
      }),
      novaDespesa({
        id: 'a1000000-0000-4000-8000-000000000004',
        descricao: 'Ceia mercado',
        categoria: 'alimentacao',
        valor_centavos: 30_000,
        pago_por_id: IDS.pessoaBia,
      }),
      novaDespesa({
        id: 'a1000000-0000-4000-8000-000000000005',
        descricao: 'Passeio barco pendente',
        categoria: 'lazer',
        valor_centavos: 9_000,
        autor_id: IDS.pessoaCaio,
        pago_por_id: IDS.pessoaCaio,
        situacao: 'pendente',
        decidida_em: null,
      }),
    )

    await fazerLoginNaTela(page, 'bia')

    // Início sem total do aluguel configurado: saldo da família é das despesas sem o aluguel (R$ 200,00 a receber)
    const cardMinhaFamilia = page.getByTestId('painel-minha-familia')
    await expect(cardMinhaFamilia).toContainText('R$ 200,00')
    await expect(cardMinhaFamilia).toContainText(/sem o aluguel/i)
    await expect(page.locator('main')).not.toContainText('Família Brisa Vazia')

    // Rateio sem total do aluguel: avisa que administrador precisa informar o total no Início
    await abaMenu(page, 'Rateio').click()
    const secaoAluguel = page.getByTestId('secao-aluguel')
    await expect(secaoAluguel).toBeVisible()
    await expect(secaoAluguel).toContainText(/administrador.*Início/i)
    await expect(page.getByText(/Total aprovado no rateio, sem o aluguel/i)).toBeVisible()
    await expect(page.getByTestId('aviso-pendente')).toContainText('R$ 90,00')
    await expect(page.getByTestId('aviso-pendente')).not.toContainText('R$ 490,00')
    await expect(page.locator('main')).not.toContainText('Família Brisa Vazia')

    // Configura total do aluguel = R$ 3.000,00
    sb.configuracao[0]!.aluguel_total_centavos = 300_000
    await abaMenu(page, 'Início').click()

    // Cartão do aluguel no Início mostra linha da minha família (Família Mar: devido 1.000, pago 1.200, Quitou)
    const cardAluguelInicio = page.getByTestId('painel-aluguel')
    await expect(cardAluguelInicio).toContainText('R$ 1.000,00')
    await expect(cardAluguelInicio).toContainText('R$ 1.200,00')
    await expect(cardAluguelInicio).toContainText('Quitou')

    // Rateio com total do aluguel no celular (cartões) e no computador (tabela acessível "Aluguel por família")
    await abaMenu(page, 'Rateio').click()
    await expect(secaoAluguel).toContainText('R$ 3.000,00')
    await expect(secaoAluguel).toContainText('R$ 1.000,00')
    await expect(secaoAluguel).toContainText('Quitou')
    await expect(secaoAluguel).toContainText('Pagou R$ 200,00 a mais')
    await expect(secaoAluguel).toContainText('Falta R$ 1.500,00')
    await expect(secaoAluguel).toContainText('R$ 400,00 aguardando aprovação')

    await page.setViewportSize({ width: 1280, height: 800 })
    const tabelaAluguel = page.getByRole('table', { name: 'Aluguel por família' })
    await expect(tabelaAluguel).toBeVisible()
    await expect(tabelaAluguel).toContainText('Pagou R$ 200,00 a mais')
    await expect(tabelaAluguel).toContainText('R$ 400,00 aguardando aprovação')
    await expect(page.getByRole('table', { name: 'Por família', exact: true })).toBeVisible()

    // Painel: visão Família (cartão do aluguel da família + Já pagou sem aluguel) e Individual (Cota do aluguel + Já pagou sem aluguel)
    await abaMenu(page, 'Painel').click()
    await page.getByRole('button', { name: 'Família', exact: true }).click()
    await expect(page.getByLabel('Escolher família').locator('option')).not.toContainText(['Família Brisa Vazia'])
    await page.getByLabel('Escolher família').selectOption({ label: 'Família Sol' })
    await expect(page.getByTestId('painel-destaque')).toContainText('R$ 200,00')
    await expect(page.getByTestId('painel-destaque')).toContainText('Já pagou: R$ 0,00')
    const cardAluguelFamilia = page.getByTestId('painel-aluguel-familia')
    await expect(cardAluguelFamilia).toContainText('R$ 2.000,00')
    await expect(cardAluguelFamilia).toContainText('R$ 500,00')
    await expect(cardAluguelFamilia).toContainText('Falta R$ 1.500,00')

    await page.getByRole('button', { name: 'Individual', exact: true }).click()
    await page.getByLabel('Escolher pessoa').selectOption({ value: IDS.pessoaBia })
    await expect(page.getByTestId('painel-destaque')).toContainText('R$ 200,00')
    await expect(page.getByTestId('painel-destaque')).toContainText('Já pagou: R$ 300,00')
    await expect(page.getByTestId('painel-pessoa')).toContainText('Cota do aluguel')
    await expect(page.getByTestId('painel-pessoa')).toContainText('R$ 1.000,00')
  })

  test('Bloco 2: indicador Carregando de três pontinhos e validação simultânea de todos os campos inválidos com foco e limpeza individual', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    const anexoInicial = `${IDS.authCaio}/50000000-0000-4000-8000-000000000777.jpg`
    sb.arquivos.set(anexoInicial, { caminho: anexoInicial, contentType: 'image/jpeg', bytes: Buffer.from('foto') })
    sb.despesas.push(
      novaDespesa({
        id: 'b2000000-0000-4000-8000-000000000001',
        autor_id: IDS.pessoaCaio,
        pago_por_id: IDS.pessoaCaio,
        descricao: 'Despesa aprovada com foto',
        tipo_documento: 'nota',
        anexo_path: anexoInicial,
        situacao: 'aprovada',
      }),
      novaDespesa({
        id: 'b2000000-0000-4000-8000-000000000002',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        descricao: 'Despesa pendente na fila',
        situacao: 'pendente',
        decidida_em: null,
      }),
    )

    let liberarLeitura!: () => void
    sb.aoLerComprovante = () =>
      new Promise(resolve => {
        liberarLeitura = () =>
          resolve({
            corpo: {
              tipoDocumento: null,
              valorCentavos: null,
              data: null,
              descricao: null,
              categoria: null,
            },
          })
      })

    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Lançar').click()

    // Indicador Carregando durante leitura do comprovante
    await page.locator('#entrada-arquivo-lancar').setInputFiles({
      name: 'cupom.png',
      mimeType: 'image/png',
      buffer: criarPngFicticio(200, 200),
    })
    await expect(page.getByTestId('carregando')).toBeVisible()
    await expect(page.getByTestId('carregando')).toHaveAttribute('aria-hidden', 'true')
    await expect(page.getByRole('status')).toContainText(/Lendo comprovante/i)
    await expect.poll(() => typeof liberarLeitura).toBe('function')
    liberarLeitura()

    // Formulário vazio com anexo: data, descrição, tipo de documento e os campos do item inválidos ao mesmo tempo!
    await expect(page.getByLabel('Valor')).toBeVisible()
    await page.getByRole('button', { name: 'Enviar', exact: true }).click()

    // Apenas um role="alert" geral com a primeira mensagem
    const alertas = page.getByRole('alert')
    await expect(alertas).toHaveCount(1)
    await expect(alertas).toContainText(/data/i)

    // Foco foi para o primeiro campo inválido (Data)
    await expect(page.getByLabel('Data')).toBeFocused()

    for (const rotulo of ['Data', 'Descrição', 'Tipo de documento', 'Produto', 'Valor', 'Categoria']) {
      const campo = page.getByLabel(rotulo)
      await expect(campo).toHaveAttribute('aria-invalid', 'true')
      await expect(campo).toHaveCSS('border-top-width', '2px')
      const descId = await campo.getAttribute('aria-describedby')
      expect(descId).toBeTruthy()
    }

    // Corrigir Valor limpa só a marca de Valor; os outros continuam inválidos
    await page.getByLabel('Valor').fill('42,50')
    await expect(page.getByLabel('Valor')).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Descrição')).toHaveAttribute('aria-invalid', 'true')

    await page.getByRole('button', { name: 'Cancelar' }).click()

    // Motivo da recusa em Aprovar.tsx
    await abaMenu(page, 'Aprovar').click()
    const cardAprovar = page.getByTestId('item-aprovar').first()
    await cardAprovar.getByRole('button', { name: 'Recusar' }).click()
    await cardAprovar.getByRole('button', { name: 'Confirmar recusa' }).click()
    const motivoAprovar = cardAprovar.getByLabel('Motivo da recusa')
    await expect(motivoAprovar).toHaveAttribute('aria-invalid', 'true')
    await expect(motivoAprovar).toBeFocused()
    await motivoAprovar.fill('Motivo válido')
    await expect(motivoAprovar).not.toHaveAttribute('aria-invalid', 'true')

    // Edição, troca de comprovante com Carregando e recusa em Despesas.tsx
    await abaMenu(page, 'Despesas').click()
    await page.getByText('Despesa aprovada com foto').click()

    let avisarUpdate1!: () => void
    const chegouUpdate1 = new Promise<void>(r => {
      avisarUpdate1 = r
    })
    let liberarUpdate1!: () => void
    sb.aguardarAntesDeUpdateDespesa = () => {
      avisarUpdate1()
      return new Promise(resolve => {
        liberarUpdate1 = resolve
      })
    }
    await page.locator('input[data-testid="entrada-trocar-comprovante"]').setInputFiles({
      name: 'troca.png',
      mimeType: 'image/png',
      buffer: criarPngFicticio(150, 150),
    })
    await expect(page.getByRole('button', { name: 'Trocando comprovante...' })).toBeVisible()
    await expect(page.getByTestId('carregando')).toBeVisible()
    await chegouUpdate1
    liberarUpdate1()
    sb.aguardarAntesDeUpdateDespesa = null
    await expect(page.getByRole('button', { name: 'Trocar comprovante' })).toBeVisible()

    // Validação múltipla e Carregando ao salvar edição com arquivo novo em Despesas.tsx
    await page.getByRole('button', { name: 'Editar' }).click()
    await page.getByLabel('Valor').fill('')
    await page.getByLabel('Descrição').fill('')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByLabel('Valor')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Descrição')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Descrição')).toBeFocused()
    await page.getByLabel('Valor').fill('110,00')
    await expect(page.getByLabel('Valor')).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Descrição')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Descrição').fill('Despesa aprovada com foto')

    await page.locator('#entrada-comprovante-edicao').setInputFiles({
      name: 'edicao-nova.png',
      mimeType: 'image/png',
      buffer: criarPngFicticio(120, 120),
    })
    let avisarUpdate2!: () => void
    const chegouUpdate2 = new Promise<void>(r => {
      avisarUpdate2 = r
    })
    let liberarUpdate2!: () => void
    sb.aguardarAntesDeUpdateDespesa = () => {
      avisarUpdate2()
      return new Promise(resolve => {
        liberarUpdate2 = resolve
      })
    }
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByRole('button', { name: 'Salvando...' })).toBeVisible()
    await expect(page.getByTestId('carregando')).toBeVisible()
    await chegouUpdate2
    liberarUpdate2()
    sb.aguardarAntesDeUpdateDespesa = null
    await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible()

    // Motivo da recusa em Despesas.tsx
    await page.getByRole('button', { name: 'Recusar' }).click()
    await page.getByRole('button', { name: 'Confirmar recusa' }).click()
    const motivoDespesa = page.getByLabel('Motivo da recusa')
    await expect(motivoDespesa).toHaveAttribute('aria-invalid', 'true')
    await expect(motivoDespesa).toBeFocused()
    await motivoDespesa.fill('Corrigiu')
    await expect(motivoDespesa).not.toHaveAttribute('aria-invalid', 'true')
    await page.getByRole('button', { name: 'Cancelar' }).click()
  })

  test('Bloco 3: layout de 3 linhas em Despesas, masculino em ROTULO_SITUACAO, ordem por data (inclusive após editar), ícones/tamanhos dos botões e árvore nos cartões verdes', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      novaDespesa({
        id: 'c3000000-0000-4000-8000-000000000001',
        descricao: 'Compra antiga lançada por último',
        data: '2026-12-20',
        criada_em: '2026-12-23T15:00:00Z',
        atualizada_em: '2026-12-23T15:00:00Z',
        situacao: 'aprovada',
      }),
      novaDespesa({
        id: 'c3000000-0000-4000-8000-000000000002',
        descricao: 'Compra recente lançada primeiro',
        data: '2026-12-24',
        criada_em: '2026-12-23T08:00:00Z',
        atualizada_em: '2026-12-23T08:00:00Z',
        situacao: 'recusada',
        motivo_recusa: 'Duplicada',
      }),
    )

    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto('/')
    // Árvore no cartão verde de Entrar
    await expect(page.locator('.cartao-destaque svg[data-icone="arvore"]')).toBeVisible()

    await fazerLoginNaTela(page, 'caio')
    // Árvore na marca do cabeçalho e no cartão verde do Início
    await expect(page.locator('header .marca svg[data-icone="arvore"]')).toBeVisible()
    await expect(page.locator('.cartao-destaque svg[data-icone="arvore"]')).toBeVisible()

    // Últimas despesas no Início mantém ordem de criada_em (a de 15:00 vem antes da de 08:00) e usa masculino
    const ultimas = page.getByTestId('painel-ultimas').getByRole('listitem')
    await expect(ultimas.nth(0)).toContainText('Compra antiga lançada por último')
    await expect(ultimas.nth(0)).toContainText('Aprovado')
    await expect(ultimas.nth(1)).toContainText('Recusado')

    // Em Despesas, ordena por data do comprovante (24/12 antes de 20/12)
    await abaMenu(page, 'Despesas').click()
    const itens = page.getByTestId('item-despesa')
    await expect(itens.nth(0)).toContainText('Compra recente lançada primeiro')
    await expect(itens.nth(1)).toContainText('Compra antiga lançada por último')

    // Verifica ordem vertical das 3 linhas no item: linha 1 (data/cat/pagador) < linha 2 (valor + selo lado a lado) < linha 3 (descrição)
    const geometriaItem = await itens.nth(0).evaluate(el => {
      const l1 = el.querySelector('[data-linha="1"]')!.getBoundingClientRect()
      const l2 = el.querySelector('[data-linha="2"]')!.getBoundingClientRect()
      const l3 = el.querySelector('[data-linha="3"]')!.getBoundingClientRect()
      const rValor = el.querySelector('.item-valor')!.getBoundingClientRect()
      const rSelo = el.querySelector('.selo-situacao')!.getBoundingClientRect()
      return {
        ordemOk: l1.top < l2.top && l2.top < l3.top,
        aoLado:
          Math.abs(rValor.top + rValor.height / 2 - (rSelo.top + rSelo.height / 2)) < 8 &&
          rSelo.left > rValor.left,
      }
    })
    expect(geometriaItem.ordemOk).toBe(true)
    expect(geometriaItem.aoLado).toBe(true)

    // Editar data reordena a lista imediatamente
    await itens.nth(1).click()
    await page.getByRole('button', { name: 'Editar' }).click()
    await page.getByLabel('Data').fill('2026-12-26')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await page.getByRole('button', { name: 'Voltar para lista' }).click()
    await expect(itens.nth(0)).toContainText('Compra antiga lançada por último')

    // Filtros em grade 2x2 no celular: mesma largura e altura e um ícone SVG cada
    const medidasFiltros320 = await page.locator('.filtros .botao-filtro').evaluateAll(botoes =>
      botoes.map(b => {
        const r = b.getBoundingClientRect()
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          y: Math.round(r.top),
          temIcone: Boolean(b.querySelector('svg[aria-hidden="true"]')),
        }
      }),
    )
    expect(medidasFiltros320).toHaveLength(4)
    expect(medidasFiltros320.every(m => m.temIcone)).toBe(true)
    expect(new Set(medidasFiltros320.map(m => m.w)).size).toBe(1)
    expect(new Set(medidasFiltros320.map(m => m.h)).size).toBe(1)
    expect(medidasFiltros320[0]!.y).toBe(medidasFiltros320[1]!.y)
    expect(medidasFiltros320[2]!.y).toBeGreaterThan(medidasFiltros320[0]!.y)

    // No computador largo (1440 px), filtros cabem em 4 colunas na mesma linha
    await page.setViewportSize({ width: 1440, height: 800 })
    const ys1440 = await page
      .locator('.filtros .botao-filtro')
      .evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().top)))
    expect(new Set(ys1440).size).toBe(1)
  })

  test('Bloco 4: gráficos SVG no Painel (linha monótona sem passar abaixo de zero, ponto único, barras verticais com cor fixa claro/escuro, rosca vazia/única/múltipla e seletor deslizante)', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.configuracao[0]!.aluguel_total_centavos = 300_000

    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Painel').click()

    // Sem despesas: anel cinza na rosca
    await expect(page.getByTestId('anel-vazio')).toBeVisible()

    // Com um único dia e uma única situação: ponto único visível e anel completo
    sb.despesas.push(
      novaDespesa({
        id: 'd4000000-0000-4000-8000-000000000002',
        descricao: 'Feira',
        categoria: 'alimentacao',
        valor_centavos: 40_000,
        data: '2026-12-20',
      }),
    )
    await abaMenu(page, 'Início').click()
    await abaMenu(page, 'Painel').click()
    await expect(page.locator('[data-ponto-unico="true"]')).toBeVisible()
    await expect(page.locator('circle[data-fatia="aprovada"]')).toBeVisible()

    // Com vários dias (com zeros no meio: 21, 22, 23/12) e várias situações
    sb.despesas.push(
      novaDespesa({
        id: 'd4000000-0000-4000-8000-000000000001',
        descricao: 'Aluguel inicial',
        categoria: 'aluguel',
        valor_centavos: 100_000,
        data: '2026-12-18',
      }),
      novaDespesa({
        id: 'd4000000-0000-4000-8000-000000000003',
        descricao: 'Luzes',
        categoria: 'decoracao',
        valor_centavos: 15_000,
        data: '2026-12-24',
        situacao: 'pendente',
        decidida_em: null,
      }),
    )
    await abaMenu(page, 'Início').click()
    await abaMenu(page, 'Painel').click()

    // Seletor deslizante muda transform
    const indicador = page.locator('.seletor-visao .indicador-seletor')
    await expect(indicador).toBeVisible()
    const tCasa = await indicador.evaluate(el => getComputedStyle(el).transform)
    await page.getByRole('button', { name: 'Família', exact: true }).click()
    await page.waitForTimeout(350)
    const tFamilia = await indicador.evaluate(el => getComputedStyle(el).transform)
    expect(tFamilia).not.toBe(tCasa)
    await page.getByRole('button', { name: 'Casa', exact: true }).click()

    // Rosca de situação com total no centro e fatias separadas
    const cardSituacao = page.getByTestId('painel-situacao')
    await expect(cardSituacao).toContainText('R$ 1.550,00')
    await expect(cardSituacao.locator('path[data-fatia]')).toHaveCount(2)

    // Curva cúbica monótona: todos os números Y da curva ficam entre yTopo e yBase (142), nunca abaixo de zero!
    const cardDias = page.getByTestId('painel-dias')
    await expect(cardDias).toContainText('Gastos por dia, sem o aluguel')
    const dLinha = await cardDias.locator('[data-linha-dias="true"]').getAttribute('d')
    expect(dLinha).toContain('C')
    const coords = (dLinha!.match(/[\d.]+/g) ?? []).map(Number)
    const ys = coords.filter((_, idx) => idx % 2 === 1)
    expect(Math.max(...ys)).toBeLessThanOrEqual(142.01)

    // Clique/ponteiro e setas do teclado mostram o dia mais próximo
    const graficoDias = cardDias.locator('[data-testid="grafico-dias"]')
    await graficoDias.scrollIntoViewIfNeeded()
    const boxGrafico = (await graficoDias.boundingBox())!
    await graficoDias.click({ position: { x: boxGrafico.width - 14, y: 60 } })
    await expect(cardDias.getByTestId('dia-ativo')).toContainText('24/12/2026')
    await expect(cardDias.getByTestId('dia-ativo')).toContainText('R$ 150,00')

    await graficoDias.focus()
    await page.keyboard.press('Home')
    await expect(cardDias.getByTestId('dia-ativo')).toContainText('20/12/2026')
    await expect(cardDias.getByTestId('dia-ativo')).toContainText('R$ 400,00')
    await page.keyboard.press('ArrowRight')
    await expect(cardDias.getByTestId('dia-ativo')).toContainText('21/12/2026')
    await expect(cardDias.getByTestId('dia-ativo')).toContainText('R$ 0,00')

    const btnIncluir = cardDias.getByRole('button', { name: 'Incluir aluguel' })
    await expect(btnIncluir).toHaveAttribute('aria-pressed', 'false')
    await btnIncluir.click()
    await expect(btnIncluir).toHaveAttribute('aria-pressed', 'true')
    await expect(cardDias).toContainText('Gastos por dia, com o aluguel')

    // Barras verticais de categorias: <= 24 px e cor fixa no escuro (#338ced) e no claro (#257de0)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro')
    const cardCat = page.getByTestId('painel-categorias')
    const barrasEscuro = await cardCat.locator('[data-barra-categoria]').evaluateAll(els =>
      els.map(el => ({
        cat: el.getAttribute('data-barra-categoria'),
        w: el.getBoundingClientRect().width,
        fill: getComputedStyle(el).fill,
      })),
    )
    expect(barrasEscuro).toHaveLength(3)
    expect(barrasEscuro.every(b => b.w > 0 && b.w <= 24.5)).toBe(true)
    expect(barrasEscuro.find(b => b.cat === 'aluguel')!.fill).toBe('rgb(51, 140, 237)')
    expect(barrasEscuro.find(b => b.cat === 'alimentacao')!.fill).toBe('rgb(231, 102, 36)')

    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')
    const fillClaro = await cardCat
      .locator('[data-barra-categoria="aluguel"]')
      .evaluate(el => getComputedStyle(el).fill)
    expect(fillClaro).toBe('rgb(37, 125, 224)')
  })

  test('Bloco 5 e Bloco 6: barra do aluguel anima ao abrir sem reiniciar em background; tema Aparelho/Claro/Escuro no Perfil e menu lateral persiste após sair, preserva digitação e resiste a falha de storage', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.configuracao[0]!.aluguel_total_centavos = 400_000
    sb.despesas.push(
      novaDespesa({
        id: 'e5000000-0000-4000-8000-000000000001',
        descricao: 'Aluguel metade',
        categoria: 'aluguel',
        valor_centavos: 200_000,
      }),
    )

    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')

    // Padrão 'aparelho' acompanha colorScheme ao vivo e ajusta meta theme-color
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f2f4f8')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#080b14')

    await fazerLoginNaTela(page, 'bia')

    // Barra do aluguel termina exatamente em 200000 e visibilitychange não reinicia para 0
    const barra = page.getByRole('progressbar', { name: 'Aluguel pago' })
    await expect(barra).toHaveAttribute('value', '200000', { timeout: 3000 })
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(Number(await barra.getAttribute('value'))).toBe(200_000)

    // Troca de tema no Perfil no celular
    await page.getByRole('button', { name: 'Abrir perfil' }).click()
    await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Claro' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')

    // Trocar de tema no menu lateral do computador não perde texto digitado em Lançar
    await page.setViewportSize({ width: 1280, height: 800 })
    await abaMenu(page, 'Lançar').click()
    await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
    await page.getByLabel('Descrição').fill('Panetone trufado em digitação')

    const grupoTemaMenu = page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('group', { name: 'Tema' })
    await grupoTemaMenu.getByRole('button', { name: 'Escuro' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro')
    await grupoTemaMenu.getByRole('button', { name: 'Claro' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')
    await expect(page.getByLabel('Descrição')).toHaveValue('Panetone trufado em digitação')

    // Sair da conta NÃO apaga a escolha de tema ('natal-tema' = 'claro')
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('button', { name: 'Sair' }).click()
    await expect(page.getByLabel('Usuário')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')

    // Recarregar já abre em 'claro' pelo script do index.html mesmo com aparelho em 'dark'
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')

    // localStorage indisponível não pode quebrar o app
    const ctxBloqueado = await page.context().browser()!.newContext({ colorScheme: 'light' })
    const pagBloqueada = await ctxBloqueado.newPage()
    await pagBloqueada.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Storage bloqueado', 'SecurityError')
        },
      })
    })
    await pagBloqueada.goto('/')
    await expect(pagBloqueada.locator('html')).toHaveAttribute('data-tema', 'claro')
    await expect(pagBloqueada.getByRole('heading', { name: 'Natal 2026' })).toBeVisible()
    await ctxBloqueado.close()
  })
})

for (const largura of [320, 375, 1280]) {
  test(`${largura} px: datas do gráfico não se encostam e tocar nele não desloca a tela`, async ({ page }) => {
    const s = await instalarSupabaseFalso(page)
    for (let dia = 5; dia <= 23; dia += dia < 18 ? 13 : 1) {
      const em = `2026-12-${String(dia).padStart(2, '0')}`
      s.despesas.push({
        id: crypto.randomUUID(), autor_id: IDS.pessoaBia, pago_por_id: IDS.pessoaBia, valor_centavos: dia * 1000,
        data: em, descricao: `Dia ${dia}`, categoria: dia === 5 ? 'aluguel' : 'alimentacao', tipo_documento: 'sem_comprovante',
        anexo_path: null, situacao: 'aprovada', motivo_recusa: null, decidida_em: null,
        criada_em: `${em}T10:00:00Z`, atualizada_em: `${em}T10:00:00Z`,
      })
    }
    await page.setViewportSize({ width: largura, height: 800 })
    await fazerLoginNaTela(page, 'bia')
    await page.locator('.item-menu:visible').filter({ hasText: 'Painel' }).click()
    const grafico = page.getByTestId('grafico-dias')
    for (const titulo of ['sem o aluguel', 'com o aluguel']) {
      await expect(page.getByRole('heading', { name: `Gastos por dia, ${titulo}` })).toBeVisible()
      const caixas = await grafico.locator('svg text').evaluateAll(ts =>
        ts.filter(t => /\d\d\/\d\d/.test(t.textContent!)).map(t => t.getBoundingClientRect()).map(r => [r.left, r.right]),
      )
      expect(caixas.length).toBeGreaterThan(1)
      for (let i = 1; i < caixas.length; i++) expect(caixas[i]![0]! - caixas[i - 1]![1]!).toBeGreaterThanOrEqual(6)
      const antes = await grafico.evaluate(el => el.getBoundingClientRect().top + scrollY)
      await grafico.click()
      await expect(page.getByTestId('dia-ativo')).toBeVisible()
      expect(await grafico.evaluate(el => el.getBoundingClientRect().top + scrollY)).toBe(antes)
      await page.getByRole('button', { name: 'Incluir aluguel' }).click()
    }
  })
}
