import { expect, test, type Page } from '@playwright/test'
import { criarPngFicticio, fazerLoginNaTela, IDS, instalarSupabaseFalso } from '../etapa4/supabase-falso.ts'

const irPara = (page: Page, nome: string) =>
  page.getByRole('navigation').getByRole('button', { name: nome }).click()
const png = { name: 'n.png', mimeType: 'image/png', buffer: criarPngFicticio(300, 400) }

test('sem comprovante: pede item por item, soma sozinho e grava a categoria de cada um', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await irPara(page, 'Lançar')
  await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
  await page.getByLabel('Data').fill('2026-12-26')
  await page.getByLabel('Descrição').fill('Feira')
  const enviar = page.getByRole('button', { name: 'Enviar', exact: true })
  await enviar.click()
  await expect(page.getByRole('alert')).toContainText('Informe o produto')
  await expect(page.getByLabel('Produto')).toBeFocused()
  expect(s.despesas).toHaveLength(0)

  await page.getByLabel('Produto').fill('Batata')
  await page.getByLabel('Quantidade').fill('3,28')
  await page.getByLabel('Unidade').selectOption('kg')
  await page.getByLabel('Valor de cada').fill('9,98')
  await page.getByLabel('Categoria').selectOption('alimentacao')
  await page.getByRole('button', { name: 'Adicionar item' }).click()

  const segundo = page.getByRole('group', { name: 'Item 2' })
  await expect(segundo.getByLabel('Produto')).toBeFocused()
  await segundo.getByLabel('Produto').fill('Sabonete')
  await segundo.getByLabel('Quantidade').fill('2')
  await segundo.getByLabel('Valor de cada').fill('25,00')
  await segundo.getByLabel('Categoria').selectOption('higiene')
  await expect(page.getByRole('status', { name: 'Total dos itens' })).toContainText('82,73')
  await enviar.click()

  await expect.poll(() => s.despesas.length).toBe(1)
  expect(s.despesas[0]).toMatchObject({
    valor_centavos: 8273,
    categoria: 'higiene',
    tipo_documento: 'sem_comprovante',
    itens: [
      { nome: 'Batata', quantidade: 3.28, unidade: 'kg', unitarioCentavos: 998, totalCentavos: 3273, categoria: 'alimentacao' },
      { nome: 'Sabonete', quantidade: 2, unidade: 'un', unitarioCentavos: 2500, totalCentavos: 5000, categoria: 'higiene' },
    ],
  })
})

test('nota lida: confere, corrige e envia os itens; a lista junta compras iguais', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push({
    id: crypto.randomUUID(), autor_id: IDS.pessoaBia, pago_por_id: IDS.pessoaBia, valor_centavos: 1200,
    data: '2026-12-23', descricao: 'Mercadinho', categoria: 'bebidas',
    itens: [{ nome: 'Coca-Cola 2 L', quantidade: 1, unidade: 'un', unitarioCentavos: 1200, totalCentavos: 1200, categoria: 'bebidas' }],
    tipo_documento: 'sem_comprovante', anexo_path: null, situacao: 'aprovada', motivo_recusa: null,
    decidida_em: '2026-12-23T10:00:00Z', criada_em: '2026-12-23T10:00:00Z', atualizada_em: '2026-12-23T10:00:00Z',
  })
  s.aoLerComprovante = async () => ({
    corpo: {
      tipoDocumento: 'nota', valorCentavos: 2700, data: '2026-12-26', descricao: 'Mercado', categoria: 'alimentacao',
      pagador: null, somenteMarcados: false, ajusteCentavos: 0,
      itens: [
        { nome: 'Coca-Cola 2 L', impresso: 'REFRIG COCA 2L', quantidade: 2, unidade: 'un', unitarioCentavos: 1000, totalCentavos: 1900, categoria: 'bebidas' },
        { nome: 'Esponja', impresso: 'ESPONJA', quantidade: 1, unidade: 'un', unitarioCentavos: 800, totalCentavos: 800, categoria: null },
      ],
    },
  })
  await fazerLoginNaTela(page)
  await irPara(page, 'Lançar')
  await page.locator('#entrada-arquivo-lancar').setInputFiles(png)
  await expect(page.getByText('Itens comprados (2)')).toBeVisible()
  await expect(page.getByText('igual ao total da nota')).toBeVisible()
  await expect(page.getByText('desconto R$ 1,00')).toBeVisible()

  // Item sem categoria abre sozinho ao tentar enviar
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  const esponja = page.getByRole('group', { name: 'Item 2' })
  await expect(esponja.getByLabel('Categoria')).toBeFocused()
  await esponja.getByLabel('Categoria').selectOption('limpeza')
  await esponja.getByLabel('Valor de cada').fill('9,00')
  await expect(page.getByText(/A nota diz R\$ 27,00 e os itens somam R\$ 28,00/)).toBeVisible()
  await esponja.getByLabel('Valor de cada').fill('8,00')
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect.poll(() => s.despesas.length).toBe(2)
  expect(s.despesas[1]).toMatchObject({ valor_centavos: 2700, categoria: 'bebidas' })

  await expect(page.getByText('Bebidas e mais 1')).toBeVisible()
  await page.getByRole('button', { name: 'Por item' }).click()
  const linha = page.getByTestId('linha-item').filter({ hasText: 'Coca-Cola' })
  await expect(linha).toContainText('2 compras')
  await expect(linha.getByRole('cell')).toHaveText([/Coca-Cola/, '3', 'un', '10,00 a 12,00', '10,33', '31,00'])
  await linha.getByRole('button').click()
  await expect(page.getByText('Na nota: REFRIG COCA 2L')).toBeVisible()
  await expect(page.getByText('Total (2 itens)')).toBeVisible()
  await page.getByRole('button', { name: 'Limpeza' }).click()
  await expect(page.getByTestId('linha-item')).toHaveCount(1)
})

test('administrador vê os itens antes de aprovar', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  s.despesas.push({
    id: crypto.randomUUID(), autor_id: IDS.pessoaBia, pago_por_id: IDS.pessoaBia, valor_centavos: 600,
    data: '2026-12-26', descricao: 'Padaria', categoria: 'alimentacao',
    itens: [{ nome: 'Pão francês', quantidade: 0.4, unidade: 'kg', unitarioCentavos: 1500, totalCentavos: 600, categoria: 'alimentacao' }],
    tipo_documento: 'sem_comprovante', anexo_path: null, situacao: 'pendente', motivo_recusa: null,
    decidida_em: null, criada_em: '2026-12-26T10:00:00Z', atualizada_em: '2026-12-26T10:00:00Z',
  })
  await fazerLoginNaTela(page, 'caio')
  await page.locator('.item-menu:visible').filter({ hasText: 'Aprovar' }).click()
  await expect(page.getByTestId('item-aprovar')).toContainText('Pão francês')
  await expect(page.getByTestId('item-aprovar')).toContainText('0,4 kg × R$ 15,00')
})

test('filtro de família usa quem pagou, vale por nota e por item e soma com a situação', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  const nova = (descricao: string, pago_por_id: string, categoria: 'bebidas' | 'limpeza', situacao: 'aprovada' | 'pendente') =>
    s.despesas.push({
      id: crypto.randomUUID(), autor_id: IDS.pessoaBia, pago_por_id, valor_centavos: 500, data: '2026-12-26',
      descricao, categoria, itens: [{ nome: `Item ${descricao}`, quantidade: 1, unidade: 'un', unitarioCentavos: 500, totalCentavos: 500, categoria }],
      tipo_documento: 'sem_comprovante', anexo_path: null, situacao, motivo_recusa: null, decidida_em: null,
      criada_em: '2026-12-26T10:00:00Z', atualizada_em: '2026-12-26T10:00:00Z',
    })
  nova('Suco', IDS.pessoaBia, 'bebidas', 'aprovada')
  nova('Gelo', IDS.pessoaBia, 'bebidas', 'pendente')
  nova('Balde', IDS.pessoaCaio, 'limpeza', 'aprovada')
  await fazerLoginNaTela(page)
  await irPara(page, 'Despesas')
  const familia = page.getByLabel('Família de quem pagou')
  const notas = page.getByTestId('item-despesa')
  await expect(notas).toHaveCount(3)

  // Balde foi lançado pela Bia, mas pago pelo Caio, de outra família
  await familia.selectOption(IDS.familiaSol)
  await expect(notas).toHaveText([/Balde/])
  await familia.selectOption(IDS.familiaMar)
  await expect(notas).toHaveCount(2)
  await page.getByRole('button', { name: 'Pendentes' }).click()
  await expect(notas).toHaveText([/Gelo/])

  await page.getByRole('button', { name: 'Por item' }).click()
  const itens = page.getByTestId('linha-item')
  await expect(itens).toHaveCount(2)
  await page.getByRole('button', { name: 'Bebidas' }).click()
  await familia.selectOption(IDS.familiaSol)
  await expect(itens).toHaveText([/Item Balde/])
  await expect(page.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true')
  // A categoria escolhida volta a valer quando existe de novo
  await familia.selectOption('')
  await expect(itens).toHaveCount(2)
})
