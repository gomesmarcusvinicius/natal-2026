type Compra = { valorCentavos: number; data: string; categoria?: string | null; pagoPorId?: string | null }

export function saoParecidas(a: Compra, b: Compra): boolean {
  if (a.categoria === 'aluguel' && b.categoria === 'aluguel' &&
      a.pagoPorId && b.pagoPorId && a.pagoPorId !== b.pagoPorId) return false
  const instante = (data: string) => Date.parse(data + 'T00:00:00Z')
  return a.valorCentavos === b.valorCentavos && Math.abs(instante(a.data) - instante(b.data)) <= 86_400_000
}
