import { expect, test, type Page } from '@playwright/test'
import {
  criarPdfFicticio,
  criarPngFicticio,
  fazerLoginNaTela,
  IDS,
  instalarSupabaseFalso,
  sairNaTela,
  type DespesaLinha,
} from '../etapa4/supabase-falso.ts'

const abaMenu = (page: Page, nome: string) =>
  page.locator('.item-menu:visible').filter({ hasText: nome })

function criarDespesaTeste(parcial: Partial<DespesaLinha> & { id: string; descricao: string }): DespesaLinha {
  return {
    autor_id: IDS.pessoaBia,
    pago_por_id: IDS.pessoaBia,
    valor_centavos: 5000,
    data: '2026-12-23',
    categoria: 'alimentacao',
    tipo_documento: 'sem_comprovante',
    anexo_path: null,
    situacao: 'pendente',
    motivo_recusa: null,
    decidida_em: null,
    criada_em: '2026-12-23T10:00:00.000000+00:00',
    atualizada_em: '2026-12-23T10:00:00.000000+00:00',
    ...parcial,
  }
}

test.describe('Revisão Etapa 5', () => {
  test('1. Comprovante em <dialog> nativo: foto com zoom, PDF com renovação antes de 60 s, erro/tentar de novo pedindo novo link e Esc/Fechar preservando motivo', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-23T15:00:00Z') })
    const sb = await instalarSupabaseFalso(page)

    const caminhoFoto = `${IDS.authBia}/50000000-0000-4000-8000-000000000901.jpg`
    const caminhoPdf = `${IDS.authBia}/50000000-0000-4000-8000-000000000902.pdf`
    const bytesFotoGrande = criarPngFicticio(1200, 1600)
    const bytesPdf = criarPdfFicticio(512)

    sb.arquivos.set(caminhoFoto, { caminho: caminhoFoto, contentType: 'image/png', bytes: bytesFotoGrande })
    sb.arquivos.set(caminhoPdf, { caminho: caminhoPdf, contentType: 'application/pdf', bytes: bytesPdf })

    sb.despesas.push(
      criarDespesaTeste({
        id: '91000000-0000-4000-8000-000000000001',
        descricao: 'Ceia com foto grande',
        tipo_documento: 'nota',
        anexo_path: caminhoFoto,
        situacao: 'pendente',
        criada_em: '2026-12-23T08:00:00Z',
        atualizada_em: '2026-12-23T08:00:00Z',
      }),
      criarDespesaTeste({
        id: '91000000-0000-4000-8000-000000000002',
        descricao: 'Reserva em PDF',
        tipo_documento: 'pix',
        anexo_path: caminhoPdf,
        situacao: 'aprovada',
        decidida_em: '2026-12-23T09:00:00Z',
        criada_em: '2026-12-23T09:00:00Z',
        atualizada_em: '2026-12-23T09:00:00Z',
      }),
    )

    let seqToken = 0
    let falharSign = false
    let falharProximaImagem = false
    let segurarSign: (() => Promise<void>) | null = null

    await page.route('http://supabase.test/storage/v1/object/sign/comprovantes/**', async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      if (segurarSign) await segurarSign()
      if (falharSign) {
        return route.fulfill({
          status: 500,
          headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
          body: JSON.stringify({ error: 'Internal', message: 'Falha ao assinar' }),
        })
      }
      const caminho = decodeURIComponent(
        new URL(route.request().url()).pathname.replace('/storage/v1/object/sign/comprovantes/', ''),
      )
      const corpo = JSON.parse(route.request().postData() ?? '{}') as { expiresIn?: number }
      const tok = ++seqToken
      sb.urlsAssinadas.push({ caminho, expiresIn: corpo.expiresIn ?? 0 })
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify({
          signedURL: `/object/sign/comprovantes/${caminho}?tok=${tok}`,
        }),
      })
    })

    await page.context().route('http://supabase.test/storage/v1/object/sign/comprovantes/**', async route => {
      if (route.request().method() !== 'GET') return route.fallback()
      if (falharProximaImagem) {
        falharProximaImagem = false
        return route.fulfill({ status: 403, contentType: 'text/plain', body: 'Expirado' })
      }
      const caminho = decodeURIComponent(
        new URL(route.request().url()).pathname.replace('/storage/v1/object/sign/comprovantes/', ''),
      )
      const arq = sb.arquivos.get(caminho)
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': arq?.contentType ?? 'application/octet-stream' },
        body: arq?.bytes ?? Buffer.from('ok'),
      })
    })

    let abriuPopup = false
    page.on('popup', () => {
      abriuPopup = true
    })

    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Aprovar').click()

    const card = page.getByTestId('item-aprovar').first()
    await card.getByRole('button', { name: 'Recusar' }).click()
    const campoMotivo = card.getByLabel('Motivo da recusa')
    await campoMotivo.fill('Valor diferente do cupom fiscal')

    // Segura o sign para conferir estado de carregando e botão Fechar visível dentro do <dialog>
    let avisarSign!: () => void
    const signChegou = new Promise<void>(resolve => {
      avisarSign = resolve
    })
    let liberarSign!: () => void
    segurarSign = () => {
      avisarSign()
      return new Promise<void>(resolve => {
        liberarSign = resolve
      })
    }
    falharSign = true

    await card.getByRole('button', { name: 'Ver comprovante' }).click()
    const dialogo = page.locator('dialog[open]')
    await expect(dialogo).toBeVisible()
    await expect(dialogo.getByRole('button', { name: 'Fechar' })).toBeVisible()
    await expect(dialogo.getByRole('status')).toBeVisible()

    await signChegou
    liberarSign()
    segurarSign = null

    // Falha no sign exibe erro e Tentar de novo
    await expect(dialogo.getByRole('alert')).toBeVisible()
    const tentarDeNovo = dialogo.getByRole('button', { name: 'Tentar de novo' })
    await expect(tentarDeNovo).toBeVisible()

    // Agora sign funciona, mas o carregamento da imagem falha (ex.: link expirado); Tentar de novo pede OUTRO link
    falharSign = false
    falharProximaImagem = true
    await tentarDeNovo.click()
    await expect(dialogo.getByRole('alert')).toContainText(/imagem/i)
    const qtdLinksAntesRetryImagem = sb.urlsAssinadas.length
    expect(qtdLinksAntesRetryImagem).toBe(1)

    await dialogo.getByRole('button', { name: 'Tentar de novo' }).click()
    const img = dialogo.locator('img')
    await expect(img).toBeVisible()
    expect(sb.urlsAssinadas.length).toBe(qtdLinksAntesRetryImagem + 1)
    expect(sb.urlsAssinadas.at(-1)?.expiresIn).toBe(60)
    expect(abriuPopup).toBe(false)

    // Inicialmente cabe na tela; tocar na foto alterna para tamanho real (1200 px) com rolagem e Fechar visível
    const larguraAjustada = await img.evaluate(el => el.getBoundingClientRect().width)
    expect(larguraAjustada).toBeLessThan(375)

    await img.click()
    const larguraReal = await img.evaluate(el => el.getBoundingClientRect().width)
    expect(larguraReal).toBeGreaterThanOrEqual(1190)
    await expect(dialogo.getByRole('button', { name: 'Fechar' })).toBeVisible()

    await img.click()
    const larguraVoltou = await img.evaluate(el => el.getBoundingClientRect().width)
    expect(larguraVoltou).toBeLessThan(375)

    // Esc fecha o diálogo e mantém a mesma tela com o motivo de recusa digitado
    await page.keyboard.press('Escape')
    await expect(dialogo).toHaveCount(0)
    await expect(campoMotivo).toHaveValue('Valor diferente do cupom fiscal')

    // Em Despesas, comprovante PDF mostra link "Abrir PDF" (_blank, noopener noreferrer) e renova antes de 60 s
    await abaMenu(page, 'Despesas').click()
    await page.getByText('Reserva em PDF').click()
    const signsAntesPdf = sb.urlsAssinadas.length

    await page.getByRole('button', { name: 'Ver comprovante' }).click()
    await expect(dialogo).toBeVisible()
    const linkPdf = dialogo.getByRole('link', { name: 'Abrir PDF' })
    await expect(linkPdf).toBeVisible()
    await expect(linkPdf).toHaveAttribute('target', '_blank')
    await expect(linkPdf).toHaveAttribute('rel', /noopener/)
    await expect(linkPdf).toHaveAttribute('rel', /noreferrer/)
    const hrefInicial = await linkPdf.getAttribute('href')
    expect(sb.urlsAssinadas.length).toBe(signsAntesPdf + 1)

    // Antes de vencer os 60 s, renova automaticamente o link do PDF
    await page.clock.runFor(50_000)
    await expect.poll(() => sb.urlsAssinadas.length).toBeGreaterThan(signsAntesPdf + 1)
    const hrefRenovado = await linkPdf.getAttribute('href')
    expect(hrefRenovado).not.toBe(hrefInicial)

    await dialogo.getByRole('button', { name: 'Fechar' }).click()
    await expect(dialogo).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Reserva em PDF' })).toBeVisible()
  })

  test('2. estilo.css e formulários: select com chevron SVG, input date com Escolha a data sem duplicar e Tipo de documento sem anexo desabilitado', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      criarDespesaTeste({
        id: '92000000-0000-4000-8000-000000000001',
        descricao: 'Pão francês',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
      }),
    )

    await fazerLoginNaTela(page, 'bia')
    await abaMenu(page, 'Lançar').click()
    await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()

    // Todos os select visíveis têm appearance: none e ícone SVG
    const selects = page.locator('select:visible')
    const qtdSelects = await selects.count()
    expect(qtdSelects).toBeGreaterThanOrEqual(2)
    for (let i = 0; i < qtdSelects; i++) {
      const info = await selects.nth(i).evaluate(el => {
        const cs = getComputedStyle(el)
        return { appearance: cs.appearance, bg: cs.backgroundImage }
      })
      expect(info.appearance).toBe('none')
      expect(info.bg).toContain('svg')
    }

    // Input date vazio: alinhado à esquerda, altura >= 44 px, mostra "Escolha a data" e esconde texto nativo quando sem foco
    const campoData = page.getByLabel('Data')
    const estiloDataVazia = await campoData.evaluate(el => {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return { textAlign: cs.textAlign, height: r.height, color: cs.color }
    })
    expect(['left', 'start']).toContain(estiloDataVazia.textAlign)
    expect(estiloDataVazia.height).toBeGreaterThanOrEqual(44)
    expect(estiloDataVazia.color).toBe('rgba(0, 0, 0, 0)')
    await expect(page.getByText('Escolha a data')).toBeVisible()

    await campoData.fill('2026-12-24')
    await expect(page.getByText('Escolha a data')).toHaveCount(0)

    // Tipo de documento sem anexo: desabilitado (ou texto fixo)
    const campoTipo = page.getByLabel('Tipo de documento')
    await expect(campoTipo).toBeDisabled()

    // Também na edição de despesa sem comprovante em Despesas
    await abaMenu(page, 'Despesas').click()
    await page.getByText('Pão francês').click()
    await page.getByRole('button', { name: 'Editar' }).click()
    await expect(page.getByRole('textbox', { name: 'Tipo de documento' })).toBeDisabled()
  })

  test('3. Ações rápidas do Início: Tirar foto e Escolher arquivo abrem seletor com formulário vazio e avisam sem apagar quando há rascunho', async ({ page }) => {
    await instalarSupabaseFalso(page)
    await fazerLoginNaTela(page, 'bia')

    // Abre Digitar mas não preenche nada -> voltar ao Início e tocar em Tirar foto / Escolher arquivo deve abrir o seletor
    await page.getByRole('button', { name: 'Digitar' }).click()
    await expect(page.getByLabel('Descrição')).toHaveValue('')

    await abaMenu(page, 'Início').click()
    const chooserFoto = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Tirar foto' }).click()
    await chooserFoto

    await abaMenu(page, 'Início').click()
    await page.getByRole('button', { name: 'Digitar' }).click()
    await abaMenu(page, 'Início').click()
    const chooserArquivo = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Escolher arquivo' }).click()
    await chooserArquivo

    // Agora com rascunho preenchido: não apaga nada e mostra aviso no topo
    await abaMenu(page, 'Início').click()
    await page.getByRole('button', { name: 'Digitar' }).click()
    await page.getByLabel('Descrição').fill('Farofa da ceia')

    await abaMenu(page, 'Início').click()
    await page.getByRole('button', { name: 'Tirar foto' }).click()
    await expect(page.getByLabel('Descrição')).toHaveValue('Farofa da ceia')
    await expect(
      page.getByText('Você tem um lançamento em andamento. Envie ou cancele para usar outro comprovante.'),
    ).toBeVisible()
  })

  test('4. Computador: coluna do detalhe/edição tem altura máxima da janela e rolagem própria para alcançar Salvar com lista longa', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    for (let i = 1; i <= 18; i++) {
      const seg = String(i).padStart(2, '0')
      sb.despesas.push(
        criarDespesaTeste({
          id: `94000000-0000-4000-8000-0000000000${seg}`,
          descricao: `Item da lista longa ${i}`,
          criada_em: `2026-12-23T10:${seg}:00Z`,
          atualizada_em: `2026-12-23T10:${seg}:00Z`,
        }),
      )
    }

    await page.setViewportSize({ width: 1280, height: 600 })
    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Despesas').click()

    await page.getByTestId('item-despesa').first().click()
    await page.getByRole('button', { name: 'Editar' }).click()

    const colunaDetalhe = page.locator('.lista-e-detalhe > :last-child')
    const medidas = await colunaDetalhe.evaluate(el => {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return {
        overflowY: cs.overflowY,
        altura: r.height,
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
      }
    })

    expect(medidas.overflowY).toBe('auto')
    expect(medidas.altura).toBeLessThanOrEqual(600)
    expect(medidas.scrollHeight).toBeGreaterThan(medidas.clientHeight)

    await colunaDetalhe.evaluate(el => {
      el.scrollTop = el.scrollHeight
    })
    const salvarBox = await page.getByRole('button', { name: 'Salvar' }).boundingBox()
    expect(salvarBox!.y + salvarBox!.height).toBeLessThanOrEqual(600)
  })

  test('5. Rolagem ao topo ao trocar de aba, abrir detalhe no celular e mostrar avisoTopo em Aprovar; restaura posição da lista ao voltar', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    for (let i = 1; i <= 16; i++) {
      const seg = String(i).padStart(2, '0')
      sb.despesas.push(
        criarDespesaTeste({
          id: `95000000-0000-4000-8000-0000000000${seg}`,
          descricao: `Compra número ${i}`,
          situacao: 'pendente',
          criada_em: `2026-12-23T09:${seg}:00Z`,
          atualizada_em: `2026-12-23T09:${seg}:00Z`,
        }),
      )
    }

    await page.setViewportSize({ width: 375, height: 667 })
    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Despesas').click()
    await expect(page.getByTestId('item-despesa')).toHaveCount(16)

    // Rola a lista no celular e troca de aba -> volta ao topo
    await page.evaluate(() => window.scrollTo(0, 450))
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300)
    await abaMenu(page, 'Rateio').click()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

    // Em Despesas no celular: rola até ~420 px, abre detalhe -> vai ao topo; volta para lista -> restaura ~420 px
    await abaMenu(page, 'Despesas').click()
    await expect(page.getByTestId('item-despesa')).toHaveCount(16)
    await page.evaluate(() => window.scrollTo(0, 420))
    const posAntes = await page.evaluate(() => window.scrollY)
    expect(posAntes).toBeGreaterThan(300)

    await page.getByTestId('item-despesa').nth(3).click()
    await expect(page.getByRole('button', { name: 'Voltar para lista' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

    await page.getByRole('button', { name: 'Voltar para lista' }).click()
    await expect(page.getByTestId('item-despesa')).toHaveCount(16)
    const posDepois = await page.evaluate(() => window.scrollY)
    expect(Math.abs(posDepois - posAntes)).toBeLessThanOrEqual(4)

    // Em Aprovar: rola para baixo e provoca avisoTopo de concorrência -> rola ao topo para mostrar o aviso
    await abaMenu(page, 'Aprovar').click()
    const cartoes = page.getByTestId('item-aprovar')
    await expect(cartoes).toHaveCount(16)
    await page.evaluate(() => window.scrollTo(0, 600))
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(350)

    sb.despesas[3]!.atualizada_em = '2026-12-23T11:59:59Z'
    await cartoes.nth(3).getByRole('button', { name: 'Aprovar' }).click()
    await expect(page.getByRole('alert')).toContainText(/mudou/i)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('6. Painel: primeiro nome >= 14 px dentro do botão em Casa, nome lido uma vez nas visões, avatar grande volta à visão de origem e mantém 44/84/144 px', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.pessoas.push({
      id: '30000000-0000-4000-8000-000000000099',
      auth_id: null,
      nome: 'Maximiliano-Cristóvão Magalhães',
      familia_id: IDS.familiaMar,
      pagante: false,
      participa_das_proprias: false,
      admin: false,
    })

    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Painel').click()

    const listaPessoas = page.getByRole('list', { name: 'Pessoas' })
    const botaoBia = listaPessoas.locator('button').filter({ hasText: 'Bia' }).first()
    await expect(botaoBia).toBeVisible()
    await expect(botaoBia).toContainText('Bia')
    await expect(botaoBia).not.toContainText('Araújo')

    const infoCasa = await botaoBia.evaluate(btn => {
      const avatar = btn.querySelector('.avatar') as HTMLElement
      const texto = btn.querySelector('.avatar-nome') as HTMLElement | null
      const csAvatar = getComputedStyle(avatar)
      const csTexto = getComputedStyle(texto ?? btn)
      return {
        larguraAvatar: avatar.getBoundingClientRect().width,
        transicao: csAvatar.transition,
        fonteNome: Number.parseFloat(csTexto.fontSize),
        temTitle: btn.hasAttribute('title'),
        irmaosForaBotao: btn.parentElement ? btn.parentElement.children.length - 1 : -1,
      }
    })
    expect(infoCasa.larguraAvatar).toBe(44)
    expect(infoCasa.transicao).toContain('width')
    expect(infoCasa.fonteNome).toBeGreaterThanOrEqual(14)
    expect(infoCasa.temTitle).toBe(false)
    expect(infoCasa.irmaosForaBotao).toBe(0)

    // Veio de Casa -> tocar no avatar abre Individual (144 px, nome completo dentro do botão) -> tocar no avatar grande volta para Casa
    await botaoBia.click()
    await expect(page.getByRole('button', { name: 'Individual', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(botaoBia).toContainText('Bia Araújo')
    await expect.poll(async () => (await botaoBia.locator('.avatar').boundingBox())!.width).toBe(144)

    await botaoBia.click()
    await expect(page.getByRole('button', { name: 'Casa', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await botaoBia.locator('.avatar').boundingBox())!.width).toBe(44)

    // Veio de Família (84 px) -> tocar no avatar abre Individual (144 px) -> tocar no avatar grande volta para Família
    await page.getByRole('button', { name: 'Família', exact: true }).click()
    await page.getByLabel('Escolher família').selectOption({ label: 'Família Mar' })
    await expect(botaoBia).toContainText('Bia Araújo')
    await expect.poll(async () => (await botaoBia.locator('.avatar').boundingBox())!.width).toBe(84)

    await botaoBia.click()
    await expect(page.getByRole('button', { name: 'Individual', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await botaoBia.locator('.avatar').boundingBox())!.width).toBe(144)

    await botaoBia.click()
    await expect(page.getByRole('button', { name: 'Família', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await botaoBia.locator('.avatar').boundingBox())!.width).toBe(84)
  })

  test('7. Despesas/dados: administrador pode Recusar despesa já aprovada com motivo obrigatório e proteção por atualizada_em; não-admin não vê', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      criarDespesaTeste({
        id: '97000000-0000-4000-8000-000000000001',
        descricao: 'Churrasco aprovado por engano',
        valor_centavos: 18000,
        situacao: 'aprovada',
        decidida_em: '2026-12-23T10:00:00.000000+00:00',
        atualizada_em: '2026-12-23T10:00:00.000000+00:00',
      }),
    )

    // Não-admin (autora Bia) não vê botão Recusar
    await fazerLoginNaTela(page, 'bia')
    await abaMenu(page, 'Despesas').click()
    await page.getByText('Churrasco aprovado por engano').click()
    await expect(page.getByRole('button', { name: 'Recusar' })).toHaveCount(0)
    await sairNaTela(page)

    // Admin (Caio) vê Recusar, motivo é obrigatório e atualizada_em protege contra alteração concorrente
    await fazerLoginNaTela(page, 'caio')
    await abaMenu(page, 'Despesas').click()
    await page.getByText('Churrasco aprovado por engano').click()

    await page.getByRole('button', { name: 'Recusar' }).click()
    await page.getByRole('button', { name: 'Confirmar recusa' }).click()
    await expect(page.getByRole('alert')).toContainText(/motivo/i)
    expect(sb.patchesDespesas).toHaveLength(0)

    // Concorrência: despesa mudou no banco enquanto analisava -> não recusa e recarrega
    sb.despesas[0]!.valor_centavos = 25000
    sb.despesas[0]!.atualizada_em = '2026-12-23T10:30:00.000000+00:00'

    await page.getByLabel('Motivo da recusa').fill('Lançada em duplicidade')
    await page.getByRole('button', { name: 'Confirmar recusa' }).click()

    expect(sb.patchesDespesas).toHaveLength(1)
    const paramsPrimeira = new URL(sb.patchesDespesas[0]!.url).searchParams
    expect(paramsPrimeira.get('situacao')).toBe('eq.aprovada')
    expect(paramsPrimeira.get('atualizada_em')).toBe('eq.2026-12-23T10:00:00.000000+00:00')
    expect(sb.despesas[0]!.situacao).toBe('aprovada')
    await expect(page.getByRole('alert')).toContainText(/mudou/i)
    await expect(page.getByText('R$ 250,00')).toBeVisible()

    // Agora com versão atualizada, confirma a recusa
    await page.getByRole('button', { name: 'Recusar' }).click()
    await page.getByLabel('Motivo da recusa').fill('Lançada em duplicidade')
    await page.getByRole('button', { name: 'Confirmar recusa' }).click()

    await expect(page.getByText('Motivo da recusa: Lançada em duplicidade')).toBeVisible()
    expect(sb.despesas[0]!.situacao).toBe('recusada')
    expect(sb.despesas[0]!.motivo_recusa).toBe('Lançada em duplicidade')
  })

  test('8. App/estilo: esconde contador visual 0 em Aprovar mantendo leitor de tela, .marca sem quebra em 320 px e Lançar ativo no menu lateral', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)

    await page.setViewportSize({ width: 320, height: 640 })
    await fazerLoginNaTela(page, 'caio')

    const botaoAprovarTopo = abaMenu(page, 'Aprovar')
    await expect(botaoAprovarTopo).toBeVisible()
    // Contador visual oculto quando 0, mas presente para leitor de tela
    await expect(botaoAprovarTopo.locator('.contador-menu:visible')).toHaveCount(0)
    await expect(botaoAprovarTopo).toHaveAccessibleName(/0 pendentes/i)

    // Mesmo com pendentes visíveis em 320 px, .marca não quebra linha e "+" continua saindo da barra com legenda Lançar
    for (let i = 1; i <= 12; i++) {
      sb.despesas.push(
        criarDespesaTeste({
          id: `98000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
          descricao: `Pendente ${i}`,
        }),
      )
    }
    await abaMenu(page, 'Painel').click()
    await expect(botaoAprovarTopo.locator('.contador-menu:visible')).toHaveText(/^12\b/)

    const marcaTopo = page.locator('header .marca')
    const alturaMarca = (await marcaTopo.boundingBox())!.height
    expect(alturaMarca).toBeLessThanOrEqual(32)

    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    const lancarCelular = nav.getByRole('button', { name: 'Lançar' })
    await expect(lancarCelular).toContainText('Lançar')
    const navBox = (await nav.boundingBox())!
    const iconeLancarBox = (await lancarCelular.locator('svg').boundingBox())!
    expect(iconeLancarBox.y).toBeLessThan(navBox.y)

    // No computador, Lançar do menu lateral tem indicação visual de aba atual
    await page.setViewportSize({ width: 1280, height: 800 })
    const lancarLateral = nav.getByRole('button', { name: 'Lançar' })
    await expect(lancarLateral).not.toHaveAttribute('aria-current', 'page')
    const estiloInativo = await lancarLateral.evaluate(el => {
      const cs = getComputedStyle(el)
      return { bg: cs.backgroundColor, cor: cs.color }
    })

    await lancarLateral.click()
    await expect(lancarLateral).toHaveAttribute('aria-current', 'page')
    const estiloAtivo = await lancarLateral.evaluate(el => {
      const cs = getComputedStyle(el)
      return { bg: cs.backgroundColor, cor: cs.color }
    })
    expect(estiloAtivo).not.toEqual(estiloInativo)
  })

  test('9. Início: cada linha de Últimas despesas é botão que abre aquela despesa em Despesas e janela bloqueia dragover/drop fora de Lançar', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      criarDespesaTeste({
        id: '99000000-0000-4000-8000-000000000001',
        descricao: 'Abacaxi da sobremesa',
        criada_em: '2026-12-23T09:00:00Z',
        atualizada_em: '2026-12-23T09:00:00Z',
      }),
      criarDespesaTeste({
        id: '99000000-0000-4000-8000-000000000002',
        descricao: 'Guirlanda iluminada',
        criada_em: '2026-12-23T10:00:00Z',
        atualizada_em: '2026-12-23T10:00:00Z',
      }),
    )

    await fazerLoginNaTela(page, 'bia')

    // Bloqueia dragover e drop na janela fora da área de Lançar
    const bloqueouFora = await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.items.add(new File(['conteudo'], 'nota.pdf', { type: 'application/pdf' }))
      const evOver = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })
      const evDrop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
      document.body.dispatchEvent(evOver)
      document.body.dispatchEvent(evDrop)
      return { overCancelado: evOver.defaultPrevented, dropCancelado: evDrop.defaultPrevented }
    })
    expect(bloqueouFora).toEqual({ overCancelado: true, dropCancelado: true })
    expect(sb.arquivosEnviados).toHaveLength(0)

    // Cada linha de Últimas despesas é um botão e abre Despesas já naquela despesa
    const ultimas = page.getByTestId('painel-ultimas')
    const botoesLinhas = ultimas.getByRole('listitem').getByRole('button')
    await expect(botoesLinhas).toHaveCount(2)

    await botoesLinhas.filter({ hasText: 'Abacaxi da sobremesa' }).click()
    await expect(page.getByRole('heading', { name: 'Abacaxi da sobremesa' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Voltar para lista' })).toBeVisible()
  })
})

test('depois de cancelar um rascunho, as ações rápidas do Início voltam a funcionar', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await page.getByRole('button', { name: 'Digitar' }).click()
  await page.getByLabel('Descrição').fill('Desisti deste')
  await page.getByRole('button', { name: 'Cancelar' }).click()
  const inicio = page.getByRole('navigation').getByRole('button', { name: 'Início' })
  await inicio.click()
  const seletor = page.waitForEvent('filechooser', { timeout: 3000 })
  await page.getByRole('button', { name: 'Tirar foto' }).click()
  await seletor
  await inicio.click()
  await page.getByRole('button', { name: 'Digitar' }).click()
  await expect(page.getByLabel('Descrição')).toHaveValue('')
})

test('renovar a sessão no meio da leitura não joga a tela para o topo', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await page.setViewportSize({ width: 375, height: 400 })
  await fazerLoginNaTela(page)
  await expect(page.getByRole('button', { name: 'Digitar' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 200))
  // Outra aba do navegador avisa que a sessão foi renovada
  await page.evaluate(() => {
    const canal = new BroadcastChannel('natal-sessao')
    canal.postMessage({ event: 'TOKEN_REFRESHED', session: JSON.parse(localStorage.getItem('natal-sessao')!) })
  })
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.scrollY)).toBe(200)
})
