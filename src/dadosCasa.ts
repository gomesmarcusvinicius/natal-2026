import { useCallback, useEffect, useRef, useState } from 'react'
import {
  listarDespesas,
  listarFamilias,
  listarPessoas,
  obterConfiguracao,
  type Despesa,
  type Familia,
  type Pessoa,
} from './dados.ts'

type DadosCasa = {
  familias: Familia[]
  pessoas: Pessoa[]
  despesas: Despesa[]
  aluguelTotalCentavos: number | null
}

export function filtrarFamiliasComPessoas(familias: Familia[], pessoas: Pessoa[]): Familia[] {
  const comPessoas = new Set(pessoas.map(p => p.familiaId))
  return familias.filter(f => comPessoas.has(f.id))
}

export function useDadosCasa(
  sinalAtualizacao: number,
  aoSincronizarPendentes: (qtd: number) => void,
) {
  const [dados, setDados] = useState<DadosCasa | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const pedidoRef = useRef(0)

  const carregar = useCallback(async () => {
    const pedido = ++pedidoRef.current
    setErro(null)
    try {
      const [todasFamilias, pessoas, despesas, config] = await Promise.all([
        listarFamilias(),
        listarPessoas(),
        listarDespesas(),
        obterConfiguracao(),
      ])
      if (pedidoRef.current !== pedido) return
      const familias = filtrarFamiliasComPessoas(todasFamilias, pessoas)
      setDados({ familias, pessoas, despesas, aluguelTotalCentavos: config.aluguelTotalCentavos })
      aoSincronizarPendentes(despesas.filter(d => d.situacao === 'pendente').length)
    } catch (falha) {
      if (pedidoRef.current !== pedido) return
      // Só aparece quando ainda não há dados; uma atualização que falha mantém o que está na tela.
      setErro(
        falha instanceof Error ? falha.message : 'Não foi possível carregar o resumo da casa.',
      )
    }
  }, [aoSincronizarPendentes])

  useEffect(() => {
    void carregar()
  }, [carregar, sinalAtualizacao])

  return {
    dados,
    erro,
    recarregar: () => void carregar(),
    definirAluguelTotal: (centavos: number | null) =>
      setDados(atual => (atual ? { ...atual, aluguelTotalCentavos: centavos } : atual)),
  }
}
