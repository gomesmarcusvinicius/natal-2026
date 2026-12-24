export const TRACOS = {
  inicio: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  despesas: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  painel: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  mais: 'M12 5v14M5 12h14',
  rateio: 'M12 3a9 9 0 1 0 9 9h-9zM16 3.5A9 9 0 0 1 20.5 8H16z',
  aprovar: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12l3 3 5-6',
  pendente: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
  recusar: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 9l6 6M15 9l-6 6',
  perfil: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21c0-4 4-6 8-6s8 2 8 6',
  sair: 'M10 4H4v16h6M9 12h12M17 8l4 4-4 4',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  arquivo: 'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',
  digitar: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  estrela: 'M12 2.5l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.7l-6.1 3.4 1.4-6.8L2.2 9.6l6.9-.8z',
  arvore: 'M12 1.8L16.6 7.2H7.4ZM12 7.8L18.4 13.2H5.6ZM12 13.8L20 19.2H4ZM10.2 19.8H13.8V22.5H10.2Z',
  voltar: 'M19 12H5M11 6l-6 6 6 6',
  olho: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  excluir: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  salvar: 'M5 12l5 5L20 7',
  fechar: 'M6 6l12 12M18 6L6 18',
  atualizar: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  aluguel: 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6',
  alimentacao: 'M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21v-8M17 13c-3-1-3-9 0-10z',
  decoracao: 'M12 2l5 7h-3l4 6H6l4-6H7zM12 15v6',
  transporte: 'M4 16v-4l2-6h12l2 6v4zM4 12h16M6 16v3M18 16v3',
  casa_limpeza: 'M12 3v9M7 12h10l2 9H5zM10 17v4M14 17v4',
  lazer: 'M12 5c-5 0-9 3-9 8h18c0-5-4-8-9-8M12 3v18',
  outros: 'M3.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M17.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
} as const

export type NomeIcone = keyof typeof TRACOS

export function Icone({ nome }: { nome: NomeIcone }) {
  return (
    <svg
      className="icone"
      data-icone={nome}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={TRACOS[nome]} />
    </svg>
  )
}

export function Carregando() {
  return (
    <span className="carregando" data-testid="carregando" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  )
}
