import { expect, test } from '@playwright/test'
import { formatarReais } from '../../src/formato.ts'
import { calcularRateio } from '../../src/rateio.ts'
import { fazerLoginNaTela, IDS, instalarSupabaseFalso } from '../etapa4/supabase-falso.ts'

test.describe('Tela Rateio', () => {
  test('compara todos os números com calcularRateio, ignora pendentes/recusadas, avisa valor pendente, exibe nota do centavo a mais e trata erro/vazio', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.falharListarDespesas = true

    await fazerLoginNaTela(page, 'bia')
    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    await nav.getByRole('button', { name: 'Rateio' }).click()

    // Erro e recuperação com Tentar de novo para estado vazio
    const tentarDeNovo = page.getByRole('button', { name: 'Tentar de novo' })
    await expect(tentarDeNovo).toBeVisible()

    sb.falharListarDespesas = false
    await tentarDeNovo.click()
    await expect(page.getByText(/nenhuma despesa aprovada/i)).toBeVisible()

    // Adiciona 3ª família sem pagantes (Família Areia, com Gael não pagante que pagou uma compra)
    // mais despesas com divisão não exata de centavos, uma pendente e uma recusada
    const idFamiliaAreia = '10000000-0000-4000-8000-000000000003'
    const idPessoaGael = '30000000-0000-4000-8000-000000000005'
    sb.familias.push({ id: idFamiliaAreia, nome: 'Família Areia' })
    sb.pessoas.push({
      id: idPessoaGael,
      auth_id: null,
      nome: 'Gael Areia',
      familia_id: idFamiliaAreia,
      pagante: false,
      participa_das_proprias: false,
      admin: false,
    })

    sb.despesas.push(
      {
        id: '90000000-0000-4000-8000-000000000001',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        valor_centavos: 10_000, // R$ 100,00 / 3 pagantes -> 3334, 3333, 3333
        data: '2026-12-24',
        descricao: 'Mercado central',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'aprovada',
        motivo_recusa: null,
        decidida_em: '2026-12-23T10:00:00Z',
        criada_em: '2026-12-23T10:00:00Z',
        atualizada_em: '2026-12-23T10:00:00Z',
      },
      {
        id: '90000000-0000-4000-8000-000000000002',
        autor_id: IDS.pessoaCaio,
        pago_por_id: idPessoaGael, // Família sem pagante que comprou algo -> recebe tudo de volta
        valor_centavos: 5_000,
        data: '2026-12-24',
        descricao: 'Sorvete comprado por Gael',
        categoria: 'lazer',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'aprovada',
        motivo_recusa: null,
        decidida_em: '2026-12-23T10:05:00Z',
        criada_em: '2026-12-23T10:05:00Z',
        atualizada_em: '2026-12-23T10:05:00Z',
      },
      {
        id: '90000000-0000-4000-8000-000000000003',
        autor_id: IDS.pessoaDuda,
        pago_por_id: IDS.pessoaDuda,
        valor_centavos: 23_450, // Pendente: NÃO entra no rateio, aparece no aviso
        data: '2026-12-25',
        descricao: 'Peixe ainda pendente',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'pendente',
        motivo_recusa: null,
        decidida_em: null,
        criada_em: '2026-12-23T10:10:00Z',
        atualizada_em: '2026-12-23T10:10:00Z',
      },
      {
        id: '90000000-0000-4000-8000-000000000004',
        autor_id: IDS.pessoaBia,
        pago_por_id: IDS.pessoaBia,
        valor_centavos: 77_700, // Recusada: NÃO entra no rateio nem no aviso de pendente
        data: '2026-12-25',
        descricao: 'Despesa recusada fora de tudo',
        categoria: 'outros',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'recusada',
        motivo_recusa: 'Fora do combinado',
        decidida_em: '2026-12-23T10:15:00Z',
        criada_em: '2026-12-23T10:15:00Z',
        atualizada_em: '2026-12-23T10:15:00Z',
      },
    )

    const esperado = calcularRateio(
      sb.familias.map(f => ({ id: f.id, nome: f.nome })),
      sb.pessoas.map(p => ({
        id: p.id,
        familiaId: p.familia_id,
        pagante: p.pagante,
        participaDasProprias: p.participa_das_proprias,
      })),
      sb.despesas
        .filter(d => d.situacao === 'aprovada')
        .map(d => ({ autorId: d.autor_id, pessoaId: d.pago_por_id, valorCentavos: d.valor_centavos })),
    )!
    expect(esperado).not.toBeNull()

    // Relê ao voltar para a aba Rateio
    await nav.getByRole('button', { name: 'Início' }).click()
    await nav.getByRole('button', { name: 'Rateio' }).click()

    // Aviso com valor pendente (R$ 234,50) que não entra na conta, e recusada (R$ 777,00) ausente
    const avisoPendente = page.getByTestId('aviso-pendente')
    await expect(avisoPendente).toContainText(formatarReais(23_450))
    await expect(page.locator('main')).not.toContainText(formatarReais(77_700))

    // Compara cada família na tela com calcularRateio
    const mapaFamilias = new Map(sb.familias.map(f => [f.id, f.nome]))
    const cartoesFamilia = page.getByTestId('familia-rateio')
    await expect(cartoesFamilia).toHaveCount(esperado.familias.length)

    for (let i = 0; i < esperado.familias.length; i++) {
      const fam = esperado.familias[i]!
      const cartao = cartoesFamilia.nth(i)
      await expect(cartao).toContainText(mapaFamilias.get(fam.familiaId)!)
      await expect(cartao).toContainText(String(fam.pagantes))
      await expect(cartao).toContainText(formatarReais(fam.custoCentavos))
      await expect(cartao).toContainText(formatarReais(fam.pagoCentavos))
      if (fam.saldoCentavos > 0) {
        await expect(cartao).toContainText(`${formatarReais(fam.saldoCentavos)} a receber`)
      } else if (fam.saldoCentavos < 0) {
        await expect(cartao).toContainText(`${formatarReais(-fam.saldoCentavos)} a pagar`)
      } else {
        await expect(cartao).toContainText(/quite/i)
      }
    }

    // Compara frases de transferências sugeridas com calcularRateio
    const secaoTransferencias = page.getByTestId('secao-transferencias')
    for (const t of esperado.transferencias) {
      const frase = `${mapaFamilias.get(t.deFamiliaId)!} paga ${formatarReais(t.valorCentavos)} para ${mapaFamilias.get(t.paraFamiliaId)!}`
      await expect(secaoTransferencias).toContainText(frase)
    }

    // Compara cotas individuais com calcularRateio e confere nota do centavo a mais
    const mapaPessoas = new Map(sb.pessoas.map(p => [p.id, p.nome]))
    const secaoCotas = page.getByTestId('secao-cotas')
    for (const c of esperado.cotas) {
      await expect(secaoCotas).toContainText(mapaPessoas.get(c.pessoaId)!)
      await expect(secaoCotas).toContainText(formatarReais(c.valorCentavos))
    }
    await expect(secaoCotas).not.toContainText('Enzo Mar')
    await expect(secaoCotas).not.toContainText('Gael Areia')
    await expect(secaoCotas).toContainText(/centavo a mais/i)
  })

  test('suporta pessoa com participaDasProprias igual a calcularRateio e avisa quando calcularRateio devolve null', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)

    // Helena participa só das próprias despesas (na Família Mar)
    const idHelena = '30000000-0000-4000-8000-000000000006'
    sb.pessoas.push({
      id: idHelena,
      auth_id: null,
      nome: 'Helena Mar',
      familia_id: IDS.familiaMar,
      pagante: false,
      participa_das_proprias: true,
      admin: false,
    })

    // Despesa geral (R$ 300,00 entre 3 pagantes: R$ 100,00 cada) + despesa lançada por Helena (R$ 80,00 entre 3 pagantes + Helena = 4: R$ 20,00 cada)
    sb.despesas.push(
      {
        id: '90000000-0000-4000-8000-000000000010',
        autor_id: IDS.pessoaCaio,
        pago_por_id: IDS.pessoaCaio,
        valor_centavos: 30_000,
        data: '2026-12-24',
        descricao: 'Compras gerais da casa',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'aprovada',
        motivo_recusa: null,
        decidida_em: '2026-12-23T10:00:00Z',
        criada_em: '2026-12-23T10:00:00Z',
        atualizada_em: '2026-12-23T10:00:00Z',
      },
      {
        id: '90000000-0000-4000-8000-000000000011',
        autor_id: idHelena,
        pago_por_id: idHelena,
        valor_centavos: 8_000,
        data: '2026-12-24',
        descricao: 'Sobremesa lançada por Helena',
        categoria: 'alimentacao',
        tipo_documento: 'sem_comprovante',
        anexo_path: null,
        situacao: 'aprovada',
        motivo_recusa: null,
        decidida_em: '2026-12-23T10:05:00Z',
        criada_em: '2026-12-23T10:05:00Z',
        atualizada_em: '2026-12-23T10:05:00Z',
      },
    )

    const esperado = calcularRateio(
      sb.familias.map(f => ({ id: f.id, nome: f.nome })),
      sb.pessoas.map(p => ({
        id: p.id,
        familiaId: p.familia_id,
        pagante: p.pagante,
        participaDasProprias: p.participa_das_proprias,
      })),
      sb.despesas.map(d => ({
        autorId: d.autor_id,
        pessoaId: d.pago_por_id,
        valorCentavos: d.valor_centavos,
      })),
    )!

    await fazerLoginNaTela(page, 'bia')
    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    await nav.getByRole('button', { name: 'Rateio' }).click()

    const secaoCotas = page.getByTestId('secao-cotas')
    await expect(secaoCotas).toContainText('Helena Mar')
    await expect(secaoCotas).toContainText('R$ 20,00')
    await expect(secaoCotas).toContainText('R$ 120,00')
    // Linha explicando que ela divide só as despesas que lançou
    await expect(secaoCotas).toContainText(/Helena Mar.*lançou/i)

    const mapaFamilias = new Map(sb.familias.map(f => [f.id, f.nome]))
    const secaoTransferencias = page.getByTestId('secao-transferencias')
    for (const t of esperado.transferencias) {
      await expect(secaoTransferencias).toContainText(
        `${mapaFamilias.get(t.deFamiliaId)!} paga ${formatarReais(t.valorCentavos)} para ${mapaFamilias.get(t.paraFamiliaId)!}`,
      )
    }

    // Quando não há pagantes (calcularRateio === null), ao voltar ao app (visibilitychange) mostra aviso
    for (const p of sb.pessoas) p.pagante = false
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(page.getByText(/não há pagantes/i)).toBeVisible()
  })
})
