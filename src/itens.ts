import {
  ROTULO_CATEGORIA,
  type Categoria,
  type CategoriaItem,
  type Despesa,
  type ItemDespesa,
  type Unidade,
} from './dados.ts'
import { formatarReais, lerReais } from './formato.ts'

export const UNIDADES: readonly Unidade[] = ['un', 'kg', 'g', 'l', 'ml', 'pct', 'cx', 'dz']

/** Um item como está no formulário: textos ainda não conferidos. */
export type ItemForm = {
  chave: string
  nome: string
  impresso: string
  quantidade: string
  unidade: Unidade
  valor: string
  categoria: CategoriaItem | ''
  /** O que falta para quantidade × valor chegar ao total impresso. Zera quando a pessoa muda a conta. */
  descontoCentavos: number
  aberto: boolean
}

export type CampoItem = 'nome' | 'quantidade' | 'valor' | 'categoria'

export function lerQuantidade(texto: string): number | null {
  const limpo = texto.trim().replace(',', '.')
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(limpo)) return null
  return Number(limpo) || null
}

export const formatarQuantidade = (quantidade: number) =>
  quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 3, useGrouping: false })

/** Milésimos inteiros: evita o erro de centavo das contas com vírgula. */
const multiplicar = (quantidade: number, unitarioCentavos: number) =>
  Math.round((Math.round(quantidade * 1000) * unitarioCentavos) / 1000)

export const descontoDoItem = (i: ItemDespesa) =>
  multiplicar(i.quantidade, i.unitarioCentavos) - i.totalCentavos

export function novoItem(): ItemForm {
  return {
    chave: crypto.randomUUID(),
    nome: '',
    impresso: '',
    quantidade: '1',
    unidade: 'un',
    valor: '',
    categoria: '',
    descontoCentavos: 0,
    aberto: true,
  }
}

export type ItemSemCategoria = Omit<ItemDespesa, 'categoria'> & { categoria: CategoriaItem | null }

export function abrirItens(itens: ItemSemCategoria[]): ItemForm[] {
  return itens.map(i => ({
    chave: crypto.randomUUID(),
    nome: i.nome,
    impresso: i.impresso ?? '',
    quantidade: formatarQuantidade(i.quantidade),
    unidade: i.unidade,
    valor: formatarReais(i.unitarioCentavos).replace(/^R\$ /, ''),
    categoria: i.categoria ?? '',
    descontoCentavos: multiplicar(i.quantidade, i.unitarioCentavos) - i.totalCentavos,
    aberto: itens.length === 1,
  }))
}

export function totalDoItem(item: ItemForm): number | null {
  const quantidade = lerQuantidade(item.quantidade)
  const unitario = lerReais(item.valor)
  if (quantidade === null || unitario === null) return null
  const total = multiplicar(quantidade, unitario) - item.descontoCentavos
  return total > 0 ? total : null
}

export const somarItens = (itens: ItemForm[]) =>
  itens.reduce((soma, item) => soma + (totalDoItem(item) ?? 0), 0)

export function errosDoItem(item: ItemForm): Partial<Record<CampoItem, string>> {
  const erros: Partial<Record<CampoItem, string>> = {}
  if (!item.nome.trim()) erros.nome = 'Informe o produto.'
  if (lerQuantidade(item.quantidade) === null) erros.quantidade = 'Informe a quantidade (maior que zero).'
  if (lerReais(item.valor) === null) {
    erros.valor = 'Informe um valor válido em reais (maior que zero).'
  } else if (!erros.quantidade && totalDoItem(item) === null) {
    erros.valor = 'O total do item precisa ser maior que zero.'
  }
  if (!item.categoria) erros.categoria = 'Escolha a categoria do item.'
  return erros
}

export const idCampoItem = (chave: string, campo: CampoItem) => `item-${chave}-${campo}`

/** Primeiro problema da lista, com o campo que deve receber o foco. */
export function primeiroErroItens(itens: ItemForm[]): { idCampo: string; mensagem: string } | null {
  for (const item of itens) {
    const [erro] = Object.entries(errosDoItem(item)) as [CampoItem, string][]
    if (erro) return { idCampo: idCampoItem(item.chave, erro[0]), mensagem: erro[1] }
  }
  if (somarItens(itens) > 2147483647) {
    return { idCampo: idCampoItem(itens[0]!.chave, 'valor'), mensagem: 'O valor total é alto demais.' }
  }
  return null
}

/** Só depois de `primeiroErroItens` devolver null. */
export function fecharItens(itens: ItemForm[]): ItemDespesa[] {
  return itens.map(i => ({
    nome: i.nome.trim(),
    ...(i.impresso ? { impresso: i.impresso } : {}),
    quantidade: lerQuantidade(i.quantidade)!,
    unidade: i.unidade,
    unitarioCentavos: lerReais(i.valor)!,
    totalCentavos: totalDoItem(i)!,
    categoria: i.categoria as CategoriaItem,
  }))
}

function categoriasPorValor(itens: ItemDespesa[]): CategoriaItem[] {
  const totais = new Map<CategoriaItem, number>()
  for (const i of itens) totais.set(i.categoria, (totais.get(i.categoria) ?? 0) + i.totalCentavos)
  return [...totais].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

export const categoriaPrincipal = (itens: ItemDespesa[]) => categoriasPorValor(itens)[0]!

export function rotuloCategorias({ itens, categoria }: Pick<Despesa, 'itens' | 'categoria'>): string {
  if (!itens) return ROTULO_CATEGORIA[categoria]
  const [primeira, ...demais] = categoriasPorValor(itens)
  return ROTULO_CATEGORIA[primeira!] + (demais.length ? ` e mais ${demais.length}` : '')
}

export function categoriaDeItem(categoria: Categoria | null): CategoriaItem | null {
  if (categoria === 'aluguel') return null
  return categoria === 'casa_limpeza' ? 'limpeza' : categoria
}

/** Compra sem itens separados vale como um item só. */
export function itemUnico(nome: string, centavos: number, categoria: Categoria | null): ItemSemCategoria {
  return {
    nome,
    quantidade: 1,
    unidade: 'un',
    unitarioCentavos: centavos,
    totalCentavos: centavos,
    categoria: categoriaDeItem(categoria),
  }
}

export type CompraDoItem = ItemDespesa & { despesaId: string; data: string; origem: string }
export type GrupoItens = {
  chave: string
  nome: string
  unidade: Unidade
  categoria: CategoriaItem
  quantidade: number
  totalCentavos: number
  medioCentavos: number
  menorCentavos: number
  maiorCentavos: number
  compras: CompraDoItem[]
}

const normalizar = (nome: string) =>
  nome.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Itens iguais de notas diferentes juntos. Recusadas e aluguel ficam de fora. */
export function agruparItens(despesas: Despesa[]): GrupoItens[] {
  const grupos = new Map<string, CompraDoItem[]>()
  for (const d of despesas) {
    if (d.situacao === 'recusada' || d.categoria === 'aluguel') continue
    const itens = d.itens ?? [itemUnico(d.descricao, d.valorCentavos, d.categoria) as ItemDespesa]
    for (const item of itens) {
      const chave = `${normalizar(item.nome) || item.nome}|${item.unidade}|${item.categoria}`
      const compras = grupos.get(chave) ?? []
      compras.push({ ...item, despesaId: d.id, data: d.data, origem: d.descricao })
      grupos.set(chave, compras)
    }
  }
  return [...grupos]
    .map(([chave, compras]) => {
      compras.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
      const quantidade = compras.reduce((s, c) => s + Math.round(c.quantidade * 1000), 0) / 1000
      const totalCentavos = compras.reduce((s, c) => s + c.totalCentavos, 0)
      const unitarios = compras.map(c => c.unitarioCentavos)
      const { nome, unidade, categoria } = compras[0]!
      return {
        chave,
        nome,
        unidade,
        categoria,
        quantidade,
        totalCentavos,
        medioCentavos: Math.round(totalCentavos / quantidade),
        menorCentavos: Math.min(...unitarios),
        maiorCentavos: Math.max(...unitarios),
        compras,
      }
    })
    .sort((a, b) => b.totalCentavos - a.totalCentavos)
}

/** O que a pessoa está lançando: compras item por item ou o aluguel, só com o valor. */
export type Gasto = {
  tipo: 'compra' | 'aluguel' | ''
  valor: string
  itens: ItemForm[]
  /** Total lido na nota, para avisar se os itens deixarem de fechar com ele. */
  totalNotaCentavos: number | null
  mostrarErros: boolean
}

export const gastoVazio = (): Gasto => ({
  tipo: 'compra',
  valor: '',
  itens: [novoItem()],
  totalNotaCentavos: null,
  mostrarErros: false,
})

export function abrirGasto(
  descricao: string,
  centavos: number | null,
  categoria: Categoria | null,
  itens: ItemSemCategoria[] | null | undefined,
): Gasto {
  const lista = itens?.length ? itens : centavos === null ? [] : [itemUnico(descricao, centavos, categoria)]
  return {
    tipo: categoria === 'aluguel' ? 'aluguel' : 'compra',
    valor: centavos === null ? '' : formatarReais(centavos).replace(/^R\$ /, ''),
    itens: lista.length ? abrirItens(lista) : [novoItem()],
    totalNotaCentavos: itens?.length ? centavos : null,
    mostrarErros: false,
  }
}

export function gastoIntocado({ tipo, valor, itens }: Gasto): boolean {
  const [item] = itens
  return (
    tipo === 'compra' &&
    !valor &&
    itens.length === 1 &&
    !item!.nome.trim() &&
    !item!.valor.trim() &&
    !item!.categoria &&
    item!.quantidade === '1'
  )
}

export const erroTipoGasto = (g: Gasto) => (g.tipo ? null : 'Escolha se é compra ou aluguel.')
export const erroValorGasto = (g: Gasto) =>
  g.tipo === 'aluguel' && lerReais(g.valor) === null
    ? 'Informe um valor válido em reais (maior que zero).'
    : null

/** Marca o que falta e abre os itens com problema, para a pessoa ver o campo. */
export const marcarErrosGasto = (g: Gasto): Gasto => ({
  ...g,
  mostrarErros: true,
  itens: g.itens.map(i => (Object.keys(errosDoItem(i)).length > 0 ? { ...i, aberto: true } : i)),
})

/** Só depois de não haver mais erros no gasto. */
export function fecharGasto(g: Gasto): Pick<Despesa, 'valorCentavos' | 'categoria' | 'itens'> {
  if (g.tipo === 'aluguel') {
    return { valorCentavos: lerReais(g.valor)!, categoria: 'aluguel', itens: null }
  }
  const itens = fecharItens(g.itens)
  return { valorCentavos: somarItens(g.itens), categoria: categoriaPrincipal(itens), itens }
}
