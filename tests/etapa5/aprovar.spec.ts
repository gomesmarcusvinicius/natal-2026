import { expect, test, type Page } from '@playwright/test'
import {
  criarPngFicticio,
  fazerLoginNaTela,
  IDS,
  instalarSupabaseFalso,
  type DespesaLinha,
} from '../etapa4/supabase-falso.ts'

function criarPendentesParaFila(): DespesaLinha[] {
  const anexoNota = `${IDS.authBia}/50000000-0000-4000-8000-000000000101.jpg`
  return [
    {
      id: '80000000-0000-4000-8000-000000000002',
      autor_id: IDS.pessoaDuda,
      pago_por_id: IDS.pessoaEnzo,
      valor_centavos: 9200,
      data: '2026-12-25',
      descricao: 'Mais nova na fila',
      categoria: 'decoracao',
      tipo_documento: 'sem_comprovante',
      anexo_path: null,
      situacao: 'pendente',
      motivo_recusa: null,
      decidida_em: null,
      criada_em: '2026-12-23T11:30:00.654321+00:00',
      atualizada_em: '2026-12-23T11:30:00.654321+00:00',
    },
    {
      id: '80000000-0000-4000-8000-000000000001',
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaBia,
      valor_centavos: 18500,
      data: '2026-12-24',
      descricao: 'Mais antiga na fila',
      categoria: 'alimentacao',
      tipo_documento: 'nota',
      anexo_path: anexoNota,
      situacao: 'pendente',
      motivo_recusa: null,
      decidida_em: null,
      criada_em: '2026-12-23T08:15:00.123456+00:00',
      atualizada_em: '2026-12-23T08:15:00.123456+00:00',
    },
    {
      id: '80000000-0000-4000-8000-000000000003',
      autor_id: IDS.pessoaCaio,
      pago_por_id: IDS.pessoaCaio,
      valor_centavos: 18500,
      data: '2026-12-25',
      descricao: 'Compra já aprovada parecida',
      categoria: 'alimentacao',
      tipo_documento: 'sem_comprovante',
      anexo_path: null,
      situacao: 'aprovada',
      motivo_recusa: null,
      decidida_em: '2026-12-23T07:00:00.000000+00:00',
      criada_em: '2026-12-23T07:00:00.000000+00:00',
      atualizada_em: '2026-12-23T07:00:00.000000+00:00',
    },
    {
      id: '80000000-0000-4000-8000-000000000004',
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaBia,
      valor_centavos: 9200,
      data: '2026-12-25',
      descricao: 'Recusada não gera alerta de parecida',
      categoria: 'decoracao',
      tipo_documento: 'sem_comprovante',
      anexo_path: null,
      situacao: 'recusada',
      motivo_recusa: 'Errada',
      decidida_em: '2026-12-23T07:30:00.000000+00:00',
      criada_em: '2026-12-23T07:30:00.000000+00:00',
      atualizada_em: '2026-12-23T07:30:00.000000+00:00',
    },
  ]
}

const abaAprovar = (page: Page) => page.locator('.item-menu:visible').filter({ hasText: 'Aprovar' })

test.describe('Tela Aprovar', () => {
  test('ordena da mais antiga à mais nova, exibe todos os dados, abre comprovante no toque, avisa duplicidade, aprova e exige motivo ao recusar', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.falharListarDespesas = true

    await fazerLoginNaTela(page, 'caio')
    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    await abaAprovar(page).click()

    // Erro e Tentar de novo
    const tentarDeNovo = page.getByRole('button', { name: 'Tentar de novo' })
    await expect(tentarDeNovo).toBeVisible()

    // Estado vazio
    sb.falharListarDespesas = false
    await tentarDeNovo.click()
    await expect(page.getByText(/nenhuma despesa pendente/i)).toBeVisible()

    // Carrega fila ao entrar novamente na aba
    const pendentesIniciais = criarPendentesParaFila()
    sb.despesas.push(...pendentesIniciais)
    const anexoPrimeira = pendentesIniciais.find(d => d.anexo_path)?.anexo_path
    if (anexoPrimeira) {
      sb.arquivos.set(anexoPrimeira, {
        caminho: anexoPrimeira,
        contentType: 'image/png',
        bytes: criarPngFicticio(200, 200),
      })
    }
    await nav.getByRole('button', { name: 'Início' }).click()
    await abaAprovar(page).click()
    await expect(abaAprovar(page)).toContainText('2')

    const cartoes = page.getByTestId('item-aprovar')
    await expect(cartoes).toHaveCount(2)

    // 1º cartão: mais antiga (08:15), com comprovante e aviso de despesa parecida (Compra já aprovada parecida)
    const primeiro = cartoes.nth(0)
    await expect(primeiro).toContainText('Mais antiga na fila')
    await expect(primeiro).toContainText('R$ 185,00')
    await expect(primeiro).toContainText('24/12/2026')
    await expect(primeiro).toContainText('Alimentação')
    await expect(primeiro).toContainText('Nota ou cupom')
    await expect(primeiro).toContainText('Bia Araújo')
    await expect(primeiro).toContainText('Compra já aprovada parecida')

    // 2º cartão: mais nova (11:30), sem comprovante, quem lançou != quem pagou, e recusada não gera aviso de parecida
    const segundo = cartoes.nth(1)
    await expect(segundo).toContainText('Mais nova na fila')
    await expect(segundo).toContainText('R$ 92,00')
    await expect(segundo).toContainText('25/12/2026')
    await expect(segundo).toContainText('Decoração')
    await expect(segundo).toContainText('Sem comprovante')
    await expect(segundo).toContainText('Duda Nunes')
    await expect(segundo).toContainText('Enzo Mar')
    await expect(segundo).not.toContainText('Recusada não gera alerta de parecida')
    await expect(segundo.getByRole('button', { name: 'Ver comprovante' })).toHaveCount(0)

    // Ver comprovante abre diálogo no toque com URL assinada de 60 s
    expect(sb.urlsAssinadas).toHaveLength(0)
    await primeiro.getByRole('button', { name: 'Ver comprovante' }).click()
    const dialogo = page.locator('dialog[open]')
    await expect(dialogo).toBeVisible()
    await expect.poll(() => sb.urlsAssinadas.length).toBe(1)
    expect(sb.urlsAssinadas[0]?.expiresIn).toBe(60)
    await expect(dialogo.locator('img')).toBeVisible()
    await dialogo.getByRole('button', { name: 'Fechar' }).click()
    await expect(dialogo).toHaveCount(0)

    // Aprovar o primeiro envia filtro exato com id, situacao=pendente e atualizada_em original
    await primeiro.getByRole('button', { name: 'Aprovar' }).click()
    await expect(cartoes).toHaveCount(1)
    await expect(abaAprovar(page)).toContainText('1')

    expect(sb.patchesDespesas).toHaveLength(1)
    const urlAprovacao = new URL(sb.patchesDespesas[0]!.url)
    expect(urlAprovacao.searchParams.get('id')).toBe('eq.80000000-0000-4000-8000-000000000001')
    expect(urlAprovacao.searchParams.get('situacao')).toBe('eq.pendente')
    expect(urlAprovacao.searchParams.get('atualizada_em')).toBe('eq.2026-12-23T08:15:00.123456+00:00')
    expect(sb.despesas.find(d => d.id === '80000000-0000-4000-8000-000000000001')?.situacao).toBe('aprovada')

    // Recusar o restante exige motivo não vazio e visibilitychange não apaga o motivo em digitação
    const restante = cartoes.nth(0)
    await restante.getByRole('button', { name: 'Recusar' }).click()
    await restante.getByRole('button', { name: 'Confirmar recusa' }).click()
    await expect(page.getByRole('alert')).toContainText(/motivo/i)
    expect(sb.patchesDespesas).toHaveLength(1)

    const campoMotivo = restante.getByLabel('Motivo da recusa')
    await campoMotivo.fill('   ')
    await restante.getByRole('button', { name: 'Confirmar recusa' }).click()
    await expect(page.getByRole('alert')).toContainText(/motivo/i)
    expect(sb.patchesDespesas).toHaveLength(1)

    await campoMotivo.fill('Faltou combinar antes com a casa')
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(campoMotivo).toHaveValue('Faltou combinar antes com a casa')

    await restante.getByRole('button', { name: 'Confirmar recusa' }).click()
    await expect(page.getByText(/nenhuma despesa pendente/i)).toBeVisible()
    await expect(abaAprovar(page)).toContainText('0')

    const recusadaBanco = sb.despesas.find(d => d.id === '80000000-0000-4000-8000-000000000002')!
    expect(recusadaBanco.situacao).toBe('recusada')
    expect(recusadaBanco.motivo_recusa).toBe('Faltou combinar antes com a casa')
  })

  test('protege contra edição ou exclusão concorrente pelo autor no intervalo, toque duplo e resposta perdida', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.despesas.push(
      {
        id: '80000000-0000-4000-8000-000000000010',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        valor_centavos: 5000,
        data: '2026-12-24',
        descricao: 'Gelo da praia',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T08:00:00.000111+00:00',
        atualizada_em: '2026-12-23T08:00:00.000111+00:00',
      },
      {
        id: '80000000-0000-4000-8000-000000000011',
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        valor_centavos: 7000,
        data: '2026-12-24',
        descricao: 'Velas natalinas',
        categoria: 'decoracao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T09:00:00.000222+00:00',
        atualizada_em: '2026-12-23T09:00:00.000222+00:00',
      },
    )

    await fazerLoginNaTela(page, 'caio')
    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    await abaAprovar(page).click()

    const cartoes = page.getByTestId('item-aprovar')
    await expect(cartoes).toHaveCount(2)
    await expect(cartoes.nth(0)).toContainText('R$ 50,00')

    // 1. Autor altera o valor (R$ 50,00 -> R$ 500,00) e atualizada_em muda antes do clique em Aprovar:
    // NADA é decidido, avisa que mudou e recarrega a fila com o valor novo ainda pendente!
    const despesaEditada = sb.despesas[0]!
    despesaEditada.valor_centavos = 50_000
    despesaEditada.atualizada_em = '2026-12-23T08:05:00.999999+00:00'

    await cartoes.nth(0).getByRole('button', { name: 'Aprovar' }).click()
    await expect(page.getByRole('alert')).toContainText(/alterada|mudou|removida/i)
    expect(despesaEditada.situacao).toBe('pendente')
    await expect(cartoes.nth(0)).toContainText('R$ 500,00')

    // 2. Autor exclui a segunda despesa no intervalo antes do clique em Aprovar:
    // avisa que mudou/foi removida e recarrega a fila sem ela
    sb.despesas.splice(1, 1)
    await cartoes.nth(1).getByRole('button', { name: 'Aprovar' }).click()
    await expect(page.getByRole('alert')).toContainText(/alterada|mudou|removida/i)
    await expect(cartoes).toHaveCount(1)

    // 3. Toque duplo e botões travados durante o envio: envia um só PATCH
    sb.patchesDespesas.length = 0
    let avisarPatch!: () => void
    const patchChegou = new Promise<void>(r => {
      avisarPatch = r
    })
    let liberarPatch!: () => void
    sb.aguardarAntesDeUpdateDespesa = () => {
      avisarPatch()
      return new Promise<void>(r => {
        liberarPatch = r
      })
    }

    const botaoAprovar = cartoes.nth(0).getByRole('button', { name: /^Aprova(r|ndo)/ })
    const botaoRecusar = cartoes.nth(0).getByRole('button', { name: 'Recusar' })
    await botaoAprovar.evaluate(el => {
      const b = el as HTMLButtonElement
      b.click()
      b.click()
    })
    await patchChegou
    await expect(botaoAprovar).toBeDisabled()
    await expect(botaoRecusar).toBeDisabled()
    expect(sb.patchesDespesas).toHaveLength(1)
    liberarPatch()
    sb.aguardarAntesDeUpdateDespesa = null

    await expect(page.getByText(/nenhuma despesa pendente/i)).toBeVisible()
    expect(sb.patchesDespesas).toHaveLength(1)
    expect(despesaEditada.situacao).toBe('aprovada')

    // 4. Resposta perdida após o banco já ter gravado a aprovação: ao recarregar mostra a situação verdadeira
    sb.despesas.push({
      id: '80000000-0000-4000-8000-000000000012',
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaBia,
      valor_centavos: 6400,
      data: '2026-12-25',
      descricao: 'Suco de uva',
      categoria: 'alimentacao',
      tipo_documento: 'sem_comprovante',
      anexo_path: null,
      situacao: 'pendente',
      motivo_recusa: null,
      decidida_em: null,
      criada_em: '2026-12-23T10:00:00.000333+00:00',
      atualizada_em: '2026-12-23T10:00:00.000333+00:00',
    })
    await nav.getByRole('button', { name: 'Início' }).click()
    await abaAprovar(page).click()
    await expect(cartoes).toHaveCount(1)

    let abortarPrimeiraResposta = true
    await page.route('http://supabase.test/rest/v1/despesas*', async route => {
      if (route.request().method() === 'PATCH' && abortarPrimeiraResposta) {
        abortarPrimeiraResposta = false
        const alvo = sb.despesas.find(d => d.id === '80000000-0000-4000-8000-000000000012')!
        alvo.situacao = 'aprovada'
        alvo.decidida_em = '2026-12-23T12:10:00.000000+00:00'
        alvo.atualizada_em = '2026-12-23T12:10:00.000000+00:00'
        return route.abort('failed')
      }
      return route.fallback()
    })

    await cartoes.nth(0).getByRole('button', { name: 'Aprovar' }).click()
    await expect(page.getByRole('alert')).toBeVisible()

    await page.reload()
    await expect(abaAprovar(page)).toContainText('0')
    await abaAprovar(page).click()
    await expect(page.getByText(/nenhuma despesa pendente/i)).toBeVisible()
  })
})
