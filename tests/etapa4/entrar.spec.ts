import { expect, test } from '@playwright/test'
import { CONTAS_FICTICIAS, instalarSupabaseFalso, sairNaTela } from './supabase-falso.ts'

test.describe('Tela Entrar e sessão', () => {
  test('desliga autocapitalize, autocorrect e spellcheck e aceita código em minúsculas e com espaços', async ({ page }) => {
    await instalarSupabaseFalso(page)
    await page.goto('/')

    const campoUsuario = page.getByLabel('Usuário')
    const campoCodigo = page.getByLabel('Código')

    await expect(campoUsuario).toHaveAttribute('autocapitalize', /off|none/)
    await expect(campoUsuario).toHaveAttribute('autocorrect', 'off')
    await expect(campoUsuario).toHaveAttribute('spellcheck', 'false')

    await expect(campoCodigo).toHaveAttribute('autocapitalize', /off|none/)
    await expect(campoCodigo).toHaveAttribute('autocorrect', 'off')
    await expect(campoCodigo).toHaveAttribute('spellcheck', 'false')

    await campoCodigo.fill('ab cd 23 45')
    // O valor não muda durante a digitação (teclados Android duplicariam letras); só a aparência é maiúscula
    await expect(campoCodigo).toHaveValue('ab cd 23 45')
    await expect(campoCodigo).toHaveCSS('text-transform', 'uppercase')

    await campoUsuario.fill('  Bia Araújo  ')
    await page.getByRole('button', { name: 'Entrar' }).click()

    await expect(page.getByRole('button', { name: 'Abrir perfil' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Olá, Bia Araújo' })).toBeVisible()
  })

  test('exibe a mesma mensagem única para usuário inexistente ou código errado', async ({ page }) => {
    await instalarSupabaseFalso(page)
    await page.goto('/')

    await page.getByLabel('Usuário').fill('naoexiste')
    await page.getByLabel('Código').fill('ABCD2345')
    await page.getByRole('button', { name: 'Entrar' }).click()

    const alerta = page.getByRole('alert')
    await expect(alerta).toBeVisible()
    const msgUsuarioErrado = (await alerta.textContent())?.trim()
    expect(msgUsuarioErrado).toBeTruthy()

    await page.getByLabel('Usuário').fill(CONTAS_FICTICIAS.bia.usuario)
    await page.getByLabel('Código').fill('ERRADO99')
    await page.getByRole('button', { name: 'Entrar' }).click()

    await expect(alerta).toHaveText(msgUsuarioErrado!)
  })

  test('mantém a sessão ao recarregar e encerra ao tocar em Sair', async ({ page }) => {
    await instalarSupabaseFalso(page)
    await page.goto('/')

    await page.getByLabel('Usuário').fill(CONTAS_FICTICIAS.bia.usuario)
    await page.getByLabel('Código').fill(CONTAS_FICTICIAS.bia.codigo.toLowerCase())
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('button', { name: 'Abrir perfil' })).toBeVisible()

    await page.reload()
    await expect(page.getByRole('button', { name: 'Abrir perfil' })).toBeVisible()

    await sairNaTela(page)
    await expect(page.getByLabel('Usuário')).toBeVisible()
  })

  test('recupera de falha ao carregar perfil com Tentar de novo e respeita 320 px, 16 px e 44 px', async ({ page }) => {
    const sb = await instalarSupabaseFalso(page)
    sb.falharListarPessoas = true

    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/')

    const semRolagemEntrar = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    )
    expect(semRolagemEntrar).toBe(true)

    await page.getByLabel('Usuário').fill(CONTAS_FICTICIAS.bia.usuario)
    await page.getByLabel('Código').fill(CONTAS_FICTICIAS.bia.codigo)
    await page.getByRole('button', { name: 'Entrar' }).click()

    const tentarDeNovo = page.getByRole('button', { name: 'Tentar de novo' })
    await expect(tentarDeNovo).toBeVisible()

    sb.falharListarPessoas = false
    await tentarDeNovo.click()
    await expect(page.getByRole('button', { name: 'Digitar' })).toBeVisible()
    await page.getByRole('navigation').getByRole('button', { name: 'Lançar' }).click()
    await expect(page.getByRole('button', { name: 'Tirar foto' })).toBeVisible()

    const medidas = await page.evaluate(() => {
      const rolagemOk = document.documentElement.scrollWidth <= document.documentElement.clientWidth
      const elementosTexto = [...document.querySelectorAll('body *')].filter(el => {
        const html = el as HTMLElement
        if (html.classList.contains('sr-only')) return false
        const estilo = getComputedStyle(html)
        if (estilo.display === 'none' || estilo.visibility === 'hidden') return false
        return [...html.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
      })
      const menorFonte = Math.min(...elementosTexto.filter(el => !el.closest('nav')).map(el => Number.parseFloat(getComputedStyle(el).fontSize)))
      const botoesVisiveis = [...document.querySelectorAll('button, a, input:not(.sr-only), select')].filter(el => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      })
      const menorAltura = Math.min(...botoesVisiveis.map(el => el.getBoundingClientRect().height))
      const camposSemRotulo = [...document.querySelectorAll('input, select, textarea')].filter(el => {
        const id = el.getAttribute('id')
        return !id || !document.querySelector(`label[for="${id}"]`)
      }).length
      return { rolagemOk, menorFonte, menorAltura, camposSemRotulo }
    })

    expect(medidas.rolagemOk).toBe(true)
    expect(medidas.menorFonte).toBeGreaterThanOrEqual(16)
    expect(medidas.menorAltura).toBeGreaterThanOrEqual(44)
    expect(medidas.camposSemRotulo).toBe(0)
  })
})
