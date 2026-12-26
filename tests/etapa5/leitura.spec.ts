import { expect, test, type Page } from '@playwright/test'
import {
  criarPngFicticio,
  fazerLoginNaTela,
  IDS,
  instalarSupabaseFalso,
  type LeituraResposta,
} from '../etapa4/supabase-falso.ts'

const png = { name: 'n.png', mimeType: 'image/png', buffer: criarPngFicticio(300, 400) }
const PAGADOR = 'No comprovante: Pix enviado por ENZO MAR DE SOUZA. Confira quem pagou.'
const SOMADOS = 'Somamos só os itens marcados à mão na nota. Confira o valor.'
const SEM_SOMA = 'Há itens marcados à mão, mas não deu para somar. Preencha o valor.'

const base: LeituraResposta = {
  tipoDocumento: 'nota',
  valorCentavos: 7350,
  data: '2026-12-14',
  descricao: 'Mercado',
  categoria: 'alimentacao',
  pagador: null,
  somenteMarcados: false,
}

const irPara = (page: Page, nome: string) =>
  page.getByRole('navigation').getByRole('button', { name: nome }).click()

test('avisa quem enviou o Pix e os itens marcados, sem escolher a pessoa, e limpa no lançamento seguinte', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  let corpo: LeituraResposta = { ...base, tipoDocumento: 'pix', pagador: 'ENZO MAR DE SOUZA' }
  s.aoLerComprovante = async () => ({ corpo })
  await fazerLoginNaTela(page)
  await irPara(page, 'Lançar')
  const enviarFoto = () => page.locator('#entrada-arquivo-lancar').setInputFiles(png)
  const cancelar = () => page.getByRole('button', { name: 'Cancelar' }).click()

  await enviarFoto()
  await expect(page.getByText(PAGADOR)).toBeVisible()
  await expect(page.getByLabel('Quem pagou')).toHaveValue(IDS.pessoaBia)
  await expect(page.getByLabel('Quem pagou')).toHaveAccessibleDescription(PAGADOR)
  await cancelar()

  corpo = { ...base, somenteMarcados: true }
  await enviarFoto()
  await expect(page.getByText(SOMADOS)).toBeVisible()
  await expect(page.getByLabel('Valor')).toHaveValue('73,50')
  await expect(page.getByText(PAGADOR)).toHaveCount(0)
  await cancelar()

  corpo = { ...base, valorCentavos: null, somenteMarcados: true }
  await enviarFoto()
  await expect(page.getByText(SEM_SOMA)).toBeVisible()
  await expect(page.getByLabel('Valor')).toHaveValue('')
  await cancelar()

  await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
  await expect(page.getByLabel('Valor')).toBeVisible()
  await expect(page.getByText(/marcados à mão|Pix enviado por/)).toHaveCount(0)
})

test('aluguel do mesmo valor: não avisa com pagadores diferentes, avisa com o mesmo, ao lançar e ao editar', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  const aluguel = {
    autor_id: IDS.pessoaBia,
    valor_centavos: 4100,
    data: '2026-12-15',
    categoria: 'aluguel' as const,
    tipo_documento: 'sem_comprovante' as const,
    anexo_path: null,
    situacao: 'pendente' as const,
    motivo_recusa: null,
    decidida_em: null,
    criada_em: '2026-12-15T10:00:00Z',
    atualizada_em: '2026-12-15T10:00:00Z',
  }
  s.despesas.push({ ...aluguel, id: crypto.randomUUID(), pago_por_id: IDS.pessoaDuda, descricao: 'Parcela Duda' })
  await fazerLoginNaTela(page)
  await irPara(page, 'Lançar')
  const aviso = page.getByRole('region', { name: 'Aviso de possível duplicidade' })

  await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
  await page.getByLabel('Tipo de gasto').selectOption('aluguel')
  await page.getByLabel('Valor').fill('41,00')
  await page.getByLabel('Data').fill('2026-12-15')
  await page.getByLabel('Descrição').fill('Parcela Bia')
  await page.getByLabel('Quem pagou').selectOption(IDS.pessoaDuda)
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(aviso).toBeVisible()

  // Trocar quem pagou desfaz o aviso antigo e permite enviar normalmente
  await page.getByLabel('Quem pagou').selectOption(IDS.pessoaBia)
  await expect(aviso).toHaveCount(0)
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect.poll(() => s.despesas.length).toBe(2)

  await page.getByText('Parcela Bia').click()
  await page.getByRole('button', { name: 'Editar', exact: true }).click()
  await page.getByLabel('Quem pagou').selectOption(IDS.pessoaDuda)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(aviso).toBeVisible()
  await page.getByLabel('Quem pagou').selectOption(IDS.pessoaBia)
  await expect(aviso).toHaveCount(0)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Parcela Bia' })).toBeVisible()
})
