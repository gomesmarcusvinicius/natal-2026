import { expect, test, type Page } from '@playwright/test'
import { criarPngFicticio, fazerLoginNaTela, IDS, instalarSupabaseFalso, sairNaTela } from '../etapa4/supabase-falso.ts'

type Falso = Awaited<ReturnType<typeof instalarSupabaseFalso>>
const LARGURAS = [320, 375, 768, 1023, 1024, 1280, 1920]
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' })
// Aprovar fica no topo do celular e no menu lateral do computador
const item = (page: Page, nome: string) => page.locator('.item-menu:visible').filter({ hasText: nome })
const irPara = (page: Page, nome: string) => item(page, nome).click()

function semear(s: Falso) {
  s.configuracao[0]!.aluguel_total_centavos = 400_000
  const base = {
    autor_id: IDS.pessoaBia, pago_por_id: IDS.pessoaBia, data: '2026-12-20', tipo_documento: 'sem_comprovante' as const,
    anexo_path: null, motivo_recusa: null, decidida_em: null,
  }
  const linhas = [
    ['Aluguel da casa', 100_000, 'aluguel', 'aprovada'],
    ['Supermercado com uma descrição bem comprida para a ceia', 30_000, 'alimentacao', 'aprovada'],
    ['Enfeites', 10_000, 'decoracao', 'aprovada'],
    ['Carvão', 5_000, 'alimentacao', 'pendente'],
    ['Gelo', 2_000, 'alimentacao', 'recusada'],
    ['Pão', 1_000, 'alimentacao', 'pendente'],
  ] as const
  linhas.forEach(([descricao, valor_centavos, categoria, situacao], i) => {
    const em = `2026-12-20T1${i}:00:00Z`
    const un = { quantidade: 1.234, unidade: 'kg' as const, unitarioCentavos: 11_998 }
    const itens = i !== 1 && i !== 4 ? null : [
      { ...un, nome: 'Picanha bovina maturada com nome comprido 1 kg', impresso: 'PICANHA BOV MATUR', totalCentavos: valor_centavos - 700, categoria: 'alimentacao' as const },
      { ...un, nome: 'Papel higiênico', totalCentavos: 700, categoria: 'higiene' as const },
    ]
    s.despesas.push({ ...base, id: crypto.randomUUID(), descricao, valor_centavos, categoria, situacao, itens,
      motivo_recusa: situacao === 'recusada' ? 'Sem nota' : null, criada_em: em, atualizada_em: em })
  })
}

// Mede, na tela aberta: rolagem lateral, alvos de toque, tamanho e contraste dos textos.
async function problemas(page: Page) {
  return page.evaluate(() => {
    type Cor = [number, number, number, number]
    const ler = (c: string): Cor => {
      const n = (c.match(/[\d.]+/g) ?? []).map(Number)
      return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1]
    }
    const luz = ([r, g, b]: Cor) => {
      const f = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const fundo = (el: Element | null): Cor => {
      for (let e = el; e; e = e.parentElement) {
        const c = ler(getComputedStyle(e).backgroundColor)
        if (c[3] === 1) return c
        if (c[3] > 0) throw new Error('fundo translúcido em ' + e.className)
      }
      return [255, 255, 255, 1]
    }
    const lista: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) lista.push('rolagem lateral')
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const r = el.getBoundingClientRect()
      if (!r.width || el.closest('.sr-only, svg')) continue
      const nome = `${el.className || el.tagName} "${el.textContent?.slice(0, 25)}"`
      const estilo = getComputedStyle(el)
      if (el.matches('button, input, select, textarea') && (r.height < 44 || r.width < 44)) lista.push('alvo pequeno: ' + nome)
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent?.trim())) continue
      if (parseFloat(estilo.fontSize) < (el.closest('nav') || el.matches('.avatar-nome') ? 14 : 16)) lista.push('letra pequena: ' + nome)
      if (el.scrollWidth > el.clientWidth + 1 && estilo.display !== 'inline') lista.push('texto cortado: ' + nome)
      const [a, b] = [luz(ler(estilo.color)), luz(fundo(el))].sort((x, y) => y - x) as [number, number]
      if ((a + 0.05) / (b + 0.05) < 4.5) lista.push('contraste baixo: ' + nome)
    }
    return lista
  })
}

for (const esquema of ['dark', 'light'] as const) {
  for (const largura of LARGURAS) {
    test(`${largura} px (${esquema}): menu certo, sem rolagem lateral, legível e nada atrás da barra`, async ({ page }) => {
      const s = await instalarSupabaseFalso(page)
      semear(s)
      await page.emulateMedia({ colorScheme: esquema })
      await page.setViewportSize({ width: largura, height: 740 })
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute(
        'data-tema',
        esquema === 'light' ? 'claro' : 'escuro',
      )
      await expect(page.getByLabel('Usuário')).toBeVisible()
      expect(await problemas(page)).toEqual([])
      await fazerLoginNaTela(page, 'caio')

      const largo = largura >= 1024
      const caixa = async () => (await nav(page).boundingBox())!
      await expect(nav(page)).toBeVisible()
      const c = await caixa()
      if (largo) {
        expect(c.x).toBe(0)
        expect(c.height).toBe(740)
        await expect(nav(page).getByRole('button', { name: 'Sair' })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Abrir perfil' })).toBeHidden()
      } else {
        expect(Math.round(c.y + c.height)).toBe(740)
        expect(c.width).toBe(largura)
        await expect(page.getByRole('button', { name: 'Abrir perfil' })).toBeVisible()
      }

      for (const aba of ['Início', 'Painel', 'Lançar', 'Despesas', 'Rateio', 'Aprovar']) {
        await irPara(page, aba)
        await expect(item(page, aba)).toHaveAttribute('aria-current', 'page')
        await expect(page.getByText(/^Carregando/)).toHaveCount(0)
        expect(await problemas(page), aba).toEqual([])
        const ultimo = page.locator('main section:visible').last()
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
        const b = (await ultimo.boundingBox())!
        if (!largo) expect(b.y + b.height, aba).toBeLessThanOrEqual((await caixa()).y)
        if (largo) expect(b.x, aba).toBeGreaterThanOrEqual(c.width)
        if (aba === 'Lançar') {
          await page.getByRole('button', { name: 'Digitar sem comprovante' }).click()
          expect(await problemas(page), 'formulário').toEqual([])
        }
        if (aba === 'Painel') {
          for (const visao of ['Família', 'Individual']) {
            await page.getByRole('button', { name: visao, exact: true }).click()
            expect(await problemas(page), visao).toEqual([])
          }
        }
      }
      await irPara(page, 'Despesas')
      await page.getByRole('button', { name: 'Por item' }).click()
      await page.getByRole('button', { name: /Picanha/ }).click()
      expect(await problemas(page), 'por item').toEqual([])
      const fora = await page.locator('.tabela-itens').evaluate(t => {
        const borda = t.parentElement!.getBoundingClientRect().right
        return [...t.querySelectorAll('td')].filter(c => c.getBoundingClientRect().right > borda).length
      })
      expect(fora, 'célula fora do cartão').toBe(0)
      await page.getByRole('button', { name: 'Por nota' }).click()
      await page.getByTestId('item-despesa').filter({ hasText: 'Gelo' }).click()
      expect(await problemas(page), 'detalhe').toEqual([])
      await page.getByRole('button', { name: 'Editar' }).click()
      expect(await problemas(page), 'edição').toEqual([])
      await page.getByRole('button', { name: /^Corrigir Picanha/ }).click()
      await page.getByRole('button', { name: 'Adicionar item' }).click()
      await page.getByRole('button', { name: 'Salvar' }).click()
      expect(await problemas(page), 'edição com item em falta').toEqual([])
    })
  }
}

test('perfil mostra pessoa e família, e permite sair; o avatar do topo abre o Perfil', async ({ page }) => {
  await instalarSupabaseFalso(page)
  await fazerLoginNaTela(page)
  await page.getByRole('button', { name: 'Abrir perfil' }).click()
  await expect(page.getByRole('heading', { name: 'Bia Araújo' })).toBeVisible()
  await expect(page.getByText('Família Mar')).toBeVisible()
  await sairNaTela(page)
  await expect(page.getByLabel('Usuário')).toBeVisible()
})

test('Início: ações rápidas, progresso do aluguel e últimas despesas com dados reais', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  semear(s)
  await fazerLoginNaTela(page)

  await expect(page.getByRole('progressbar', { name: 'Aluguel pago' })).toHaveAttribute('value', '100000')
  await expect(page.getByRole('progressbar', { name: 'Aluguel pago' })).toHaveAttribute('max', '400000')
  const ultimas = page.getByTestId('painel-ultimas')
  await expect(ultimas.getByRole('listitem')).toHaveCount(5)
  await expect(ultimas.getByRole('listitem').first()).toContainText('Pão')
  await ultimas.getByRole('button', { name: 'Ver todas' }).click()
  await expect(page.getByTestId('item-despesa')).toHaveCount(6)

  for (const nome of ['Tirar foto', 'Escolher arquivo']) {
    await irPara(page, 'Início')
    const seletor = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: nome }).click()
    await seletor
    await expect(page.getByRole('heading', { name: 'Lançar despesa' })).toBeVisible()
  }

  // Digitar abre o formulário; voltar a tocar numa ação rápida não apaga o que já foi digitado
  await irPara(page, 'Início')
  await page.getByRole('button', { name: 'Digitar' }).click()
  await page.getByLabel('Descrição').fill('Rabanada')
  for (const nome of ['Digitar', 'Tirar foto']) {
    await irPara(page, 'Início')
    await page.getByRole('button', { name: nome }).click()
    await expect(page.getByLabel('Descrição')).toHaveValue('Rabanada')
  }
})

test('computador: detalhe ao lado da lista, edição protegida, tabela no rateio e arrastar arquivo', async ({ page }) => {
  const s = await instalarSupabaseFalso(page)
  semear(s)
  await page.setViewportSize({ width: 1280, height: 800 })
  await fazerLoginNaTela(page)

  await irPara(page, 'Despesas')
  const despesa = (nome: string) => page.getByTestId('item-despesa').filter({ hasText: nome })
  await despesa('Carvão').focus()
  await page.keyboard.press('Enter')
  const detalhe = page.getByRole('region', { name: 'Carvão' })
  await expect(detalhe).toBeVisible()
  expect((await detalhe.boundingBox())!.x).toBeGreaterThan((await despesa('Carvão').boundingBox())!.x + 200)
  await page.getByRole('button', { name: 'Editar' }).click()
  await page.getByLabel('Descrição').fill('Carvão vegetal')
  await expect(despesa('Pão')).toBeDisabled()
  // Mudar a largura da janela no meio da edição não apaga o que foi digitado
  await page.setViewportSize({ width: 800, height: 800 })
  await expect(page.getByLabel('Descrição')).toHaveValue('Carvão vegetal')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(despesa('Carvão vegetal')).toBeEnabled()

  await irPara(page, 'Rateio')
  const tabela = page.getByRole('table', { name: 'Por família', exact: true })
  await expect(tabela.getByRole('columnheader')).toHaveText(['Família', 'Pagantes', 'Custo', 'Pago', 'Saldo'])
  await expect(tabela.getByRole('row', { name: /Família Mar/ })).toContainText('a receber')

  await irPara(page, 'Lançar')
  const png = criarPngFicticio(300, 400).toString('base64')
  const dados = await page.evaluateHandle(b64 => {
    const dt = new DataTransfer()
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'nota.png', { type: 'image/png' }))
    return dt
  }, png)
  await page.getByRole('region', { name: 'Lançar despesa' }).dispatchEvent('drop', { dataTransfer: dados })
  await expect(page.getByLabel('Valor')).toHaveValue('45,90')
})
