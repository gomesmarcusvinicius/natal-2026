import { expect, test } from '@playwright/test'
import {
  criarPdfFicticio,
  criarPngFicticio,
  fazerLoginNaTela,
  IDS,
  instalarSupabaseFalso,
  lerDimensoesJpeg,
  type RespostaLeituraSimulada,
} from './supabase-falso.ts'

test.describe('Tela Lançar', () => {
  test('oferece câmera, arquivo e digitar; converte foto para JPEG até 1600 px e envia PDF até 5 MB direto', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()

    await expect(page.getByRole('button', { name: 'Tirar foto' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Escolher arquivo' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Digitar sem comprovante' })).toBeVisible()

    const inputCamera = page.locator('input[type="file"][capture="environment"]')
    await expect(inputCamera).toHaveAttribute('accept', 'image/*')

    const inputArquivo = page.locator('input[type="file"]:not([capture])')
    await expect(inputArquivo).toHaveAttribute('accept', 'image/*,application/pdf')

    // Foto 2400x1200 com orientação EXIF 6 (90° em pé) deve virar JPEG 800x1600 em comprovantes/<auth_id>/<uuid>.jpg
    const pngGrandeOrientado = criarPngFicticio(2400, 1200, 6)
    await inputCamera.setInputFiles({
      name: 'cupom.png',
      mimeType: 'image/png',
      buffer: pngGrandeOrientado,
    })

    await expect(page.getByLabel('Descrição')).toHaveValue('Padaria da Praia')
    expect(sb.arquivosEnviados).toHaveLength(1)
    const fotoEnviada = sb.arquivosEnviados[0]!
    expect(fotoEnviada.caminho).toMatch(new RegExp(`^${IDS.authBia}/[0-9a-f-]+\\.jpg$`))
    expect(fotoEnviada.contentType).toBe('image/jpeg')
    expect(lerDimensoesJpeg(fotoEnviada.bytes)).toEqual({ largura: 800, altura: 1600 })
    expect(sb.leiturasSolicitadas).toEqual([fotoEnviada.caminho])

    // Desistir depois de enviar o arquivo apaga o arquivo do storage
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(page.getByRole('button', { name: 'Escolher arquivo' })).toBeVisible()
    expect(sb.arquivosApagados).toEqual([fotoEnviada.caminho])

    // PDF acima de 5 MB é recusado sem enviar
    const pdfGigante = criarPdfFicticio(5_242_881)
    await inputArquivo.setInputFiles({
      name: 'grande.pdf',
      mimeType: 'application/pdf',
      buffer: pdfGigante,
    })
    await expect(page.getByRole('alert')).toContainText('5 MB')
    expect(sb.arquivosEnviados).toHaveLength(1)

    // PDF até 5 MB passa direto sem alterar bytes
    const pdfValido = criarPdfFicticio(1024)
    await inputArquivo.setInputFiles({
      name: 'comprovante.pdf',
      mimeType: 'application/pdf',
      buffer: pdfValido,
    })
    await expect(page.getByLabel('Descrição')).toHaveValue('Padaria da Praia')
    expect(sb.arquivosEnviados).toHaveLength(2)
    const pdfEnviado = sb.arquivosEnviados[1]!
    expect(pdfEnviado.caminho).toMatch(new RegExp(`^${IDS.authBia}/[0-9a-f-]+\\.pdf$`))
    expect(pdfEnviado.bytes.equals(pdfValido)).toBe(true)
  })

  test('Pix sem categoria exige escolha; lista todas as pessoas começando em quem logou; avisa data fora da faixa sem impedir', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.aoLerComprovante = async () => ({
      corpo: {
        tipoDocumento: 'pix',
        valorCentavos: 123456,
        data: '2026-10-15',
        descricao: 'Mercado Saquarema',
        categoria: null,
      },
    })

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
    await page.locator('input[type="file"][capture="environment"]').setInputFiles({
      name: 'pix.png',
      mimeType: 'image/png',
      buffer: criarPngFicticio(400, 400),
    })

    // O Pix não diz se foi compra ou aluguel
    await expect(page.getByLabel('Tipo de gasto')).toHaveValue('')

    const selectQuemPagou = page.getByLabel('Quem pagou')
    await expect(selectQuemPagou).toHaveValue(IDS.pessoaBia)
    const opcoesPessoas = await selectQuemPagou.locator('option').allTextContents()
    expect(opcoesPessoas).toEqual(
      expect.arrayContaining(['Bia Araújo', 'Caio Lima', 'Duda Nunes', 'Enzo Mar']),
    )

    // Data anterior a 01/11/2026 mostra aviso para conferir
    await expect(page.getByText(/01\/11\/2026/)).toBeVisible()

    await page.getByRole('button', { name: 'Enviar' }).click()
    await expect(page.getByRole('alert')).toContainText(/compra ou aluguel/i)
    await page.getByLabel('Tipo de gasto').selectOption('compra')

    // Categoria vazia impede o envio
    const selectCategoria = page.getByLabel('Categoria')
    await expect(selectCategoria).toHaveValue('')
    await page.getByRole('button', { name: 'Enviar' }).click()
    await expect(page.getByRole('alert')).toContainText(/categoria/i)
    expect(sb.despesas).toHaveLength(0)

    // Data no futuro também mostra aviso sem impedir envio
    await page.getByLabel('Data').fill('2027-01-10')
    await expect(page.getByText(/futuro/i)).toBeVisible()

    await selectCategoria.selectOption('alimentacao')
    await selectQuemPagou.selectOption(IDS.pessoaEnzo)
    await page.getByRole('button', { name: 'Enviar' }).click()

    await expect.poll(() => sb.despesas.length).toBe(1)
    expect(sb.despesas[0]).toMatchObject({
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaEnzo,
      valor_centavos: 123456,
      data: '2027-01-10',
      descricao: 'Mercado Saquarema',
      categoria: 'alimentacao',
      tipo_documento: 'pix',
      situacao: 'pendente',
    })
  })

  test('erro na leitura ou demora acima de 1 minuto abre formulário com aviso', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-23T15:00:00Z') })
    const sb = await instalarSupabaseFalso(page)
    sb.aoLerComprovante = async () => ({ status: 502, erro: 'Não consegui ler o comprovante.' })

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
    await page.locator('input[type="file"]:not([capture])').setInputFiles({
      name: 'falha.pdf',
      mimeType: 'application/pdf',
      buffer: criarPdfFicticio(300),
    })

    await expect(page.getByLabel('Descrição')).toBeVisible()
    await expect(page.getByText(/Não consegui ler|manualmente|preencha/i)).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar' }).click()

    // Agora leitura que demora mais de 1 minuto
    sb.aoLerComprovante = () => new Promise<RespostaLeituraSimulada>(() => {})
    await page.locator('input[type="file"]:not([capture])').setInputFiles({
      name: 'lento.pdf',
      mimeType: 'application/pdf',
      buffer: criarPdfFicticio(300),
    })

    await expect(page.getByRole('button', { name: 'Preencher sem esperar' })).toBeVisible()
    await page.clock.runFor(75_500)

    await expect(page.getByLabel('Descrição')).toBeVisible()
    await expect(page.getByText(/demorou mais de 1 minuto/i)).toBeVisible()
  })

  test('ignora resposta atrasada da leitura depois que a pessoa toca em Preencher sem esperar', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    let resolverLeitura!: (valor: RespostaLeituraSimulada) => void
    sb.aoLerComprovante = () =>
      new Promise<RespostaLeituraSimulada>(resolve => {
        resolverLeitura = resolve
      })

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
    await page.locator('input[type="file"]:not([capture])').setInputFiles({
      name: 'atrasado.pdf',
      mimeType: 'application/pdf',
      buffer: criarPdfFicticio(300),
    })

    await page.getByRole('button', { name: 'Preencher sem esperar' }).click()
    await page.getByLabel('Descrição').fill('Gelo digitado manualmente')
    await page.getByLabel('Valor').fill('35,00')

    // Agora a resposta atrasada chega do servidor e deve ser ignorada
    resolverLeitura({
      corpo: {
        tipoDocumento: 'nota',
        valorCentavos: 99900,
        data: '2026-12-24',
        descricao: 'Resposta atrasada que não pode sobrescrever',
        categoria: 'lazer',
      },
    })

    await page.waitForTimeout(100)
    await expect(page.getByLabel('Descrição')).toHaveValue('Gelo digitado manualmente')
    await expect(page.getByLabel('Valor')).toHaveValue('35,00')
    await expect(page.getByLabel('Categoria')).toHaveValue('')
  })

  test('avisa duplicidade mostrando descrição, valor, data e quem lançou, com Voltar e Enviar mesmo assim', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      {
        id: '40000000-0000-4000-8000-000000000001',
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        valor_centavos: 8500,
        data: '2026-12-24',
        descricao: 'Peixaria Itaúna',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T10:00:00Z',
        atualizada_em: '2026-12-23T10:00:00Z',
      },
      {
        id: '40000000-0000-4000-8000-000000000002',
        autor_id: IDS.pessoaCaio,
        pago_por_id: IDS.pessoaCaio,
        valor_centavos: 8500,
        data: '2026-12-25',
        descricao: 'Recusada não conta como duplicada',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'recusada',
        motivo_recusa: 'Errada',
        decidida_em: '2026-12-23T10:05:00Z',
        criada_em: '2026-12-23T10:05:00Z',
        atualizada_em: '2026-12-23T10:05:00Z',
      },
    )

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
    await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
    await page.getByLabel('Valor').fill('85,00')
    await page.getByLabel('Data').fill('2026-12-25')
    await page.getByLabel('Descrição').fill('Peixaria no Pix')
    await page.getByLabel('Produto').fill('Item de teste')
    await page.getByLabel('Categoria').selectOption('alimentacao')
    await page.getByRole('button', { name: 'Enviar' }).click()

    await expect(page.getByText('Peixaria Itaúna')).toBeVisible()
    await expect(page.getByText('R$ 85,00 em 24/12/2026')).toBeVisible()
    await expect(page.getByText('24/12/2026')).toBeVisible()
    await expect(page.getByText('Lançado por: Duda Nunes')).toBeVisible()
    await expect(page.getByText('Recusada não conta como duplicada')).toHaveCount(0)

    await page.getByRole('button', { name: 'Voltar' }).click()
    expect(sb.despesas).toHaveLength(2)
    await expect(page.getByLabel('Descrição')).toHaveValue('Peixaria no Pix')

    await page.getByRole('button', { name: 'Enviar' }).click()
    await page.getByRole('button', { name: 'Enviar mesmo assim' }).click()
    await expect.poll(() => sb.despesas.length).toBe(3)
  })

  test('toque duplo cria uma só despesa, queda de rede mantém dados e repetição 23505 conta como sucesso', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    let avisarChegada!: () => void
    const insertChegou = new Promise<void>(resolve => {
      avisarChegada = resolve
    })
    let liberarInsert!: () => void
    sb.aguardarAntesDeInsert = () => {
      avisarChegada()
      return new Promise<void>(resolve => {
        liberarInsert = resolve
      })
    }

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
    await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
    await page.getByLabel('Valor').fill('89,90')
    await page.getByLabel('Data').fill('2026-12-23')
    await page.getByLabel('Descrição').fill('Compras da ceia')
    await page.getByLabel('Produto').fill('Item de teste')
    await page.getByLabel('Categoria').selectOption('alimentacao')

    let idTentativa = ''
    page.on('request', req => {
      if (req.method() === 'POST' && req.url().includes('/rest/v1/despesas') && !idTentativa) {
        const corpo = JSON.parse(req.postData() ?? '{}') as { id?: string }
        if (corpo.id) idTentativa = corpo.id
      }
    })

    // Queda de rede na primeira tentativa preserva os dados e o mesmo id do formulário
    sb.falharInsertDespesaRede = true
    const botaoSubmit = page.locator('button[type="submit"]')
    await botaoSubmit.click()
    await insertChegou
    await expect(botaoSubmit).toBeDisabled()
    liberarInsert()

    await expect(page.getByRole('alert')).toBeVisible()
    await expect(botaoSubmit).toBeEnabled()
    await expect(page.getByLabel('Descrição')).toHaveValue('Compras da ceia')
    await expect(page.getByLabel('Valor')).toHaveValue('89,90')
    expect(sb.despesas).toHaveLength(0)

    // Se o servidor já tinha gravado o mesmo id e responde 23505 na repetição, atualiza e conta como sucesso
    sb.despesas.push({
      id: idTentativa,
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaBia,
      valor_centavos: 8990,
      data: '2026-12-23',
      descricao: 'Compras da ceia',
      categoria: 'alimentacao',
      tipo_documento: 'sem_comprovante',
      anexo_path: null,
      situacao: 'pendente',
      motivo_recusa: null,
      decidida_em: null,
      criada_em: '2026-12-23T12:00:00Z',
      atualizada_em: '2026-12-23T12:00:00Z',
    })
    sb.aguardarAntesDeInsert = null
    sb.falharInsertDespesaRede = false
    sb.forcar23505NoProximoInsert = true
    await botaoSubmit.click()

    // Navega para Despesas após sucesso sem erro
    await expect(page.getByRole('button', { name: 'Todas' })).toBeVisible()

    // Agora testa toque duplo simultâneo no botão Enviar em novo lançamento
    await page.getByRole('button', { name: 'Lançar' }).click()
    await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
    await page.getByLabel('Valor').fill('1234.56')
    await page.getByLabel('Data').fill('2026-12-23')
    await page.getByLabel('Descrição').fill('Carvão e bebidas')
    await page.getByLabel('Produto').fill('Item de teste')
    await page.getByLabel('Categoria').selectOption('alimentacao')

    await page.getByRole('button', { name: 'Enviar' }).evaluate(el => {
      const btn = el as HTMLButtonElement
      btn.click()
      btn.click()
    })

    await expect.poll(() => sb.despesas.length).toBe(2)
    expect(sb.despesas[1]!.valor_centavos).toBe(123456)
  })
})
