import { expect, test } from '@playwright/test'
import {
  criarPdfFicticio,
  criarPngFicticio,
  fazerLoginNaTela,
  IDS,
  instalarSupabaseFalso,
  type DespesaLinha,
  sairNaTela,
} from './supabase-falso.ts'

function criarDespesasIniciais(): DespesaLinha[] {
  const anexoBiaPendente = `${IDS.authBia}/50000000-0000-4000-8000-000000000001.jpg`
  const anexoBiaRecusada = `${IDS.authBia}/50000000-0000-4000-8000-000000000002.pdf`
  const anexoBiaAprovada = `${IDS.authBia}/50000000-0000-4000-8000-000000000003.jpg`
  return [
    {
      id: '60000000-0000-4000-8000-000000000001',
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaBia,
      valor_centavos: 4000,
      data: '2026-12-23',
      descricao: 'Mais antiga pendente',
      categoria: 'alimentacao',
      tipo_documento: 'nota',
      anexo_path: anexoBiaPendente,
      situacao: 'pendente',
      motivo_recusa: null,
      decidida_em: null,
      criada_em: '2026-12-23T08:00:00Z',
      atualizada_em: '2026-12-23T08:00:00Z',
    },
    {
      id: '60000000-0000-4000-8000-000000000002',
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaEnzo,
      valor_centavos: 9500,
      data: '2026-12-23',
      descricao: 'Intermediária recusada',
      categoria: 'decoracao',
      tipo_documento: 'pix',
      anexo_path: anexoBiaRecusada,
      situacao: 'recusada',
      motivo_recusa: 'Comprovante cortado na metade',
      decidida_em: '2026-12-23T09:30:00Z',
      criada_em: '2026-12-23T09:00:00Z',
      atualizada_em: '2026-12-23T09:30:00Z',
    },
    {
      id: '60000000-0000-4000-8000-000000000003',
      autor_id: IDS.pessoaBia,
      pago_por_id: IDS.pessoaBia,
      valor_centavos: 15000,
      data: '2026-12-23',
      descricao: 'Mais nova aprovada',
      categoria: 'lazer',
      tipo_documento: 'nota',
      anexo_path: anexoBiaAprovada,
      situacao: 'aprovada',
      motivo_recusa: null,
      decidida_em: '2026-12-23T10:05:00Z',
      criada_em: '2026-12-23T10:00:00Z',
      atualizada_em: '2026-12-23T10:05:00Z',
    },
  ]
}

test.describe('Tela Despesas', () => {
  test('lista da data mais antiga à mais nova, filtra por situação e trata estados vazio e erro com Tentar de novo', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.falharListarDespesas = true

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('button', { name: 'Despesas' }).click()

    const tentarDeNovo = page.getByRole('button', { name: 'Tentar de novo' })
    await expect(tentarDeNovo).toBeVisible()

    // Lista vazia após recuperar
    sb.falharListarDespesas = false
    await tentarDeNovo.click()
    await expect(page.getByText(/nenhuma despesa/i)).toBeVisible()

    // Com despesas, ordena por data, da mais antiga à mais nova, e filtra
    sb.despesas.push(...criarDespesasIniciais())
    await page.getByRole('button', { name: 'Lançar' }).click()
    await page.getByRole('button', { name: 'Despesas' }).click()

    const itens = page.locator('[data-testid="item-despesa"]')
    await expect(itens).toHaveCount(3)
    await expect(itens.nth(0)).toContainText('Mais antiga pendente')
    await expect(itens.nth(1)).toContainText('Intermediária recusada')
    await expect(itens.nth(2)).toContainText('Mais nova aprovada')

    await page.getByRole('button', { name: 'Pendentes' }).click()
    await expect(itens).toHaveCount(1)
    await expect(itens.nth(0)).toContainText('Mais antiga pendente')

    await page.getByRole('button', { name: 'Aprovadas' }).click()
    await expect(itens).toHaveCount(1)
    await expect(itens.nth(0)).toContainText('Mais nova aprovada')

    await page.getByRole('button', { name: 'Recusadas' }).click()
    await expect(itens).toHaveCount(1)
    await expect(itens.nth(0)).toContainText('Intermediária recusada')

    await page.getByRole('button', { name: 'Todas' }).click()
    await expect(itens).toHaveCount(3)
  })

  test('controla permissões de comprovante e botões por situação e por perfil (autor, terceiro e administrador)', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    const iniciais = criarDespesasIniciais()
    sb.despesas.push(...iniciais)
    sb.arquivos.set(iniciais[0]!.anexo_path!, {
      caminho: iniciais[0]!.anexo_path!,
      contentType: 'image/png',
      bytes: criarPngFicticio(200, 200),
    })

    // 1. Terceiro (Duda): não vê link do comprovante nem botões de ação em nenhuma situação
    await fazerLoginNaTela(page, 'duda')
    await page.getByRole('button', { name: 'Despesas' }).click()

    for (const titulo of ['Mais antiga pendente', 'Intermediária recusada', 'Mais nova aprovada']) {
      await page.getByText(titulo).click()
      await expect(page.getByRole('link', { name: /comprovante/i })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Ver comprovante' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Corrigir e reenviar' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Trocar comprovante' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0)
      if (titulo === 'Intermediária recusada') {
        await expect(page.getByText('Comprovante cortado na metade')).toBeVisible()
      }
      await page.getByRole('button', { name: 'Voltar para lista' }).click()
    }
    expect(sb.urlsAssinadas).toHaveLength(0)
    await sairNaTela(page)

    // 2. Autor (Bia): vê comprovante (URL assinada de 60 s no toque) nas três; edita/troca/exclui em pendente;
    // vê Corrigir e reenviar em recusada; não vê botões de alteração em aprovada.
    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('button', { name: 'Despesas' }).click()

    await page.getByText('Mais antiga pendente').click()
    const botaoComprovante = page.getByRole('button', { name: 'Ver comprovante' })
    await expect(botaoComprovante).toBeVisible()
    expect(sb.urlsAssinadas).toHaveLength(0)
    await botaoComprovante.click()
    const dialogo = page.locator('dialog[open]')
    await expect(dialogo).toBeVisible()
    await expect.poll(() => sb.urlsAssinadas.length).toBe(1)
    expect(sb.urlsAssinadas.at(-1)?.expiresIn).toBe(60)
    await expect(dialogo.locator('img')).toBeVisible()
    await expect(dialogo.locator('img')).toHaveAttribute('src', /assinado-60s/)
    await dialogo.getByRole('button', { name: 'Fechar' }).click()
    await expect(dialogo).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Trocar comprovante' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Excluir' })).toBeVisible()
    await page.getByRole('button', { name: 'Voltar para lista' }).click()

    await page.getByText('Intermediária recusada').click()
    await expect(page.getByText('Comprovante cortado na metade')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ver comprovante' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Corrigir e reenviar' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Trocar comprovante' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Excluir' })).toBeVisible()
    await page.getByRole('button', { name: 'Voltar para lista' }).click()

    await page.getByText('Mais nova aprovada').click()
    await expect(page.getByRole('button', { name: 'Ver comprovante' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Corrigir e reenviar' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Trocar comprovante' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0)
    await sairNaTela(page)

    // 3. Administrador (Caio): vê comprovante, Editar e Excluir em qualquer uma, inclusive aprovada de outra pessoa
    await fazerLoginNaTela(page, 'caio')
    await page.getByRole('button', { name: 'Despesas' }).click()

    await page.getByText('Mais nova aprovada').click()
    await expect(page.getByRole('button', { name: 'Ver comprovante' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Excluir' })).toBeVisible()
  })

  test('edita ignorando a própria despesa na duplicidade, corrige e reenvia recusada, troca comprovante na ordem certa e exclui com arquivo', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    const iniciais = criarDespesasIniciais()
    sb.despesas.push(...iniciais)
    for (const d of iniciais) {
      if (d.anexo_path) {
        sb.arquivos.set(d.anexo_path, {
          caminho: d.anexo_path,
          contentType: d.anexo_path.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
          bytes: Buffer.from('antigo'),
        })
      }
    }

    await fazerLoginNaTela(page, 'bia')
    await page.getByRole('button', { name: 'Despesas' }).click()

    // 1. Edição de pendente mantendo mesmo valor e data NÃO acusa duplicidade consigo mesma
    await page.getByText('Mais antiga pendente').click()
    await page.getByRole('button', { name: 'Editar' }).click()
    await page.getByLabel('Descrição').fill('Pendente editada sem falso alerta')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByRole('button', { name: 'Enviar mesmo assim' })).toHaveCount(0)
    await expect(page.getByText('Pendente editada sem falso alerta')).toBeVisible()

    // 2. Troca de comprovante: envia o novo -> grava a despesa -> só então apaga o antigo
    const anexoAntigo = iniciais[0]!.anexo_path!
    sb.operacoes.length = 0

    // Primeiro simula falha ao gravar a despesa: o arquivo antigo NÃO pode ser apagado
    sb.falharUpdateDespesa = true
    await page.locator('input[data-testid="entrada-trocar-comprovante"]').setInputFiles({
      name: 'novo-falha.pdf',
      mimeType: 'application/pdf',
      buffer: criarPdfFicticio(400),
    })
    await expect(page.getByRole('alert')).toBeVisible()
    expect(sb.arquivos.has(anexoAntigo)).toBe(true)

    // Agora com sucesso: verifica ordem exata upload -> update-despesa -> delete-storage(antigo)
    sb.falharUpdateDespesa = false
    sb.operacoes.length = 0
    await page.locator('input[data-testid="entrada-trocar-comprovante"]').setInputFiles({
      name: 'novo-ok.png',
      mimeType: 'image/png',
      buffer: criarPngFicticio(500, 300),
    })

    await expect.poll(() => sb.operacoes.length).toBeGreaterThanOrEqual(3)
    const novoAnexo = sb.despesas.find(d => d.id === iniciais[0]!.id)!.anexo_path!
    expect(novoAnexo).not.toBe(anexoAntigo)
    const idxUpload = sb.operacoes.indexOf(`upload:${novoAnexo}`)
    const idxUpdate = sb.operacoes.indexOf(`update-despesa:${iniciais[0]!.id}`)
    const idxDelete = sb.operacoes.indexOf(`delete-storage:${anexoAntigo}`)
    expect(idxUpload).toBeGreaterThanOrEqual(0)
    expect(idxUpdate).toBeGreaterThan(idxUpload)
    expect(idxDelete).toBeGreaterThan(idxUpdate)
    expect(sb.arquivos.has(anexoAntigo)).toBe(false)
    expect(sb.arquivos.has(novoAnexo)).toBe(true)

    await page.getByRole('button', { name: 'Voltar para lista' }).click()

    // 3. Corrigir e reenviar em despesa recusada volta para pendente e limpa motivo
    await page.getByText('Intermediária recusada').click()
    await page.getByRole('button', { name: 'Corrigir e reenviar' }).click()
    await page.getByLabel('Descrição').fill('Enfeites corrigidos')
    await page.getByRole('button', { name: 'Reenviar' }).click()

    await expect(page.getByText('Enfeites corrigidos')).toBeVisible()
    const reenviada = sb.despesas.find(d => d.id === iniciais[1]!.id)!
    expect(reenviada.situacao).toBe('pendente')
    expect(reenviada.motivo_recusa).toBeNull()

    // 4. Excluir pede confirmação e apaga também o arquivo
    const anexoRecusada = reenviada.anexo_path!
    await page.getByRole('button', { name: 'Excluir' }).click()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    expect(sb.despesas.some(d => d.id === iniciais[1]!.id)).toBe(true)
    expect(sb.arquivos.has(anexoRecusada)).toBe(true)

    await page.getByRole('button', { name: 'Excluir' }).click()
    await page.getByRole('button', { name: 'Confirmar exclusão' }).click()

    await expect.poll(() => sb.despesas.some(d => d.id === iniciais[1]!.id)).toBe(false)
    await expect.poll(() => sb.arquivos.has(anexoRecusada)).toBe(false)
  })
})
