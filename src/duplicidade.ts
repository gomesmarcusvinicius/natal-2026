type Compra = { valorCentavos: number; data: string }

export function saoParecidas(a: Compra, b: Compra): boolean {
  const instante = (data: string) => Date.parse(data + 'T00:00:00Z')
  return a.valorCentavos === b.valorCentavos && Math.abs(instante(a.data) - instante(b.data)) <= 86_400_000
}
