import { useSyncExternalStore } from 'react'

// Mesmo limite usado em estilo.css para trocar a barra inferior pelo menu lateral.
const consulta = window.matchMedia('(min-width: 1024px)')

export function useTelaLarga(): boolean {
  return useSyncExternalStore(
    avisar => {
      consulta.addEventListener('change', avisar)
      return () => consulta.removeEventListener('change', avisar)
    },
    () => consulta.matches,
  )
}
