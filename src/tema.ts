import { createElement, useId, useSyncExternalStore } from 'react'

export type PreferenciaTema = 'aparelho' | 'claro' | 'escuro'
export type TemaEfetivo = 'claro' | 'escuro'

const CHAVE_TEMA = 'natal-tema'
const COR_TEMA_CLARO = '#f2f4f8'
const COR_TEMA_ESCURO = '#080b14'

function lerPreferenciaSalva(): PreferenciaTema {
  try {
    const salvo = window.localStorage.getItem(CHAVE_TEMA)
    if (salvo === 'claro' || salvo === 'escuro' || salvo === 'aparelho') {
      return salvo
    }
  } catch {
    // localStorage indisponível não pode quebrar o app
  }
  return 'aparelho'
}

let preferenciaAtual: PreferenciaTema =
  typeof window !== 'undefined' ? lerPreferenciaSalva() : 'aparelho'

const consultaClaro =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null

const ouvintes = new Set<() => void>()

export function obterPreferenciaTema(): PreferenciaTema {
  return preferenciaAtual
}

export function obterTemaEfetivo(): TemaEfetivo {
  if (preferenciaAtual === 'claro' || preferenciaAtual === 'escuro') {
    return preferenciaAtual
  }
  return consultaClaro?.matches ? 'claro' : 'escuro'
}

export function aplicarTemaNoDocumento(): void {
  if (typeof document === 'undefined') return
  const efetivo = obterTemaEfetivo()
  const raiz = document.documentElement
  raiz.setAttribute('data-tema', efetivo)
  raiz.style.colorScheme = efetivo === 'claro' ? 'light' : 'dark'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', efetivo === 'claro' ? COR_TEMA_CLARO : COR_TEMA_ESCURO)
  }
}

function notificar() {
  aplicarTemaNoDocumento()
  for (const fn of ouvintes) fn()
}

export function definirPreferenciaTema(nova: PreferenciaTema): void {
  preferenciaAtual = nova
  try {
    window.localStorage.setItem(CHAVE_TEMA, nova)
  } catch {
    // Ignora falha de escrita em modo restrito
  }
  notificar()
}

let iniciado = false
export function iniciarTema(): void {
  if (iniciado || typeof window === 'undefined') return
  iniciado = true
  preferenciaAtual = lerPreferenciaSalva()
  aplicarTemaNoDocumento()
  consultaClaro?.addEventListener('change', () => {
    if (preferenciaAtual === 'aparelho') {
      notificar()
    }
  })
}

function inscrever(ouvinte: () => void): () => void {
  iniciarTema()
  ouvintes.add(ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
  }
}

export function usePreferenciaTema(): [PreferenciaTema, (nova: PreferenciaTema) => void] {
  const pref = useSyncExternalStore(inscrever, obterPreferenciaTema, () => 'aparelho' as const)
  return [pref, definirPreferenciaTema]
}

const OPCOES_TEMA: readonly { valor: PreferenciaTema; rotulo: string }[] = [
  { valor: 'aparelho', rotulo: 'Aparelho' },
  { valor: 'claro', rotulo: 'Claro' },
  { valor: 'escuro', rotulo: 'Escuro' },
]

export function SeletorTema({ classe = '' }: { classe?: string }) {
  const [preferencia, setPreferencia] = usePreferenciaTema()
  const idRotulo = useId()

  return createElement(
    'div',
    { className: `bloco-tema ${classe}`.trim() },
    createElement('span', { id: idRotulo, className: 'rotulo-tema' }, 'Tema'),
    createElement(
      'div',
      { className: 'seletor-tema', role: 'group', 'aria-labelledby': idRotulo },
      ...OPCOES_TEMA.map(op =>
        createElement(
          'button',
          {
            key: op.valor,
            type: 'button',
            'aria-pressed': preferencia === op.valor,
            onClick: () => setPreferencia(op.valor),
          },
          op.rotulo,
        ),
      ),
    ),
  )
}
