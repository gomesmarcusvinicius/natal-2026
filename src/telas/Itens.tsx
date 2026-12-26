import { Fragment, useMemo, useState } from 'react'
import { ROTULO_CATEGORIA, type CategoriaItem, type Despesa } from '../dados.ts'
import { formatarData, formatarReais } from '../formato.ts'
import { agruparItens, descontoDoItem, formatarQuantidade } from '../itens.ts'

const semCifrao = (centavos: number) => formatarReais(centavos).replace(/^R\$ /, '')

function Ponto({ categoria }: { categoria: CategoriaItem }) {
  return (
    <span
      className="ponto-categoria"
      style={{ backgroundColor: `var(--cat-${categoria})` }}
      aria-hidden="true"
    />
  )
}

/** Tudo o que foi comprado, item a item, somando compras iguais de notas diferentes. */
export function Itens({ despesas }: { despesas: Despesa[] }) {
  const [filtroEscolhido, setFiltro] = useState<CategoriaItem | null>(null)
  const [abertoChave, setAbertoChave] = useState<string | null>(null)
  const grupos = useMemo(() => agruparItens(despesas), [despesas])
  const categorias = [...new Set(grupos.map(g => g.categoria))]
  // Ao trocar de família, a categoria escolhida pode não existir mais.
  const filtro = filtroEscolhido && categorias.includes(filtroEscolhido) ? filtroEscolhido : null
  const visiveis = grupos.filter(g => filtro === null || g.categoria === filtro)

  if (grupos.length === 0) {
    return (
      <div className="caixa-estado">
        <p>Nenhum item encontrado.</p>
      </div>
    )
  }

  return (
    <>
      <p className="subtitulo-secao">
        Itens iguais aparecem juntos. Toque em um para ver cada compra. O aluguel não entra aqui.
      </p>
      <div className="filtros-itens" role="group" aria-label="Filtrar itens por categoria">
        <button
          type="button"
          className="botao-filtro"
          aria-pressed={filtro === null}
          onClick={() => setFiltro(null)}
        >
          Todos
        </button>
        {categorias.map(c => (
          <button
            key={c}
            type="button"
            className="botao-filtro"
            aria-pressed={filtro === c}
            onClick={() => setFiltro(c)}
          >
            <Ponto categoria={c} />
            {ROTULO_CATEGORIA[c]}
          </button>
        ))}
      </div>
      <div className="cartao">
        <table className="tabela-itens" aria-label="Itens comprados">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Quantidade</th>
              <th scope="col">Unidade</th>
              <th scope="col">Valor unidade</th>
              <th scope="col">Valor médio</th>
              <th scope="col">Valor total</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map(g => {
              const aberto = abertoChave === g.chave
              return (
                <Fragment key={g.chave}>
                  <tr className="linha-item" data-testid="linha-item">
                    <td className="celula-item">
                      <button
                        type="button"
                        className="botao-item"
                        aria-expanded={aberto}
                        onClick={() => setAbertoChave(aberto ? null : g.chave)}
                      >
                        <Ponto categoria={g.categoria} />
                        <span>{g.nome}</span>
                        {g.compras.length > 1 && <span>{g.compras.length} compras</span>}
                      </button>
                    </td>
                    <td data-rotulo="Quant.">{formatarQuantidade(g.quantidade)}</td>
                    <td data-rotulo="Unid.">{g.unidade}</td>
                    <td data-rotulo="Valor unid.">
                      {semCifrao(g.menorCentavos)}
                      {g.maiorCentavos > g.menorCentavos && ` a ${semCifrao(g.maiorCentavos)}`}
                    </td>
                    <td data-rotulo="Médio">{semCifrao(g.medioCentavos)}</td>
                    <td data-rotulo="Total" className="celula-total">
                      {semCifrao(g.totalCentavos)}
                    </td>
                  </tr>
                  {aberto && (
                    <tr className="linha-compras">
                      <td colSpan={6}>
                        <ul className="lista-limpa itens-nota">
                          {g.compras.map((c, i) => {
                            const desconto = descontoDoItem(c)
                            return (
                              <li key={i}>
                                <span>
                                  {formatarData(c.data)} · {c.origem}
                                  <small>
                                    {formatarQuantidade(c.quantidade)} {c.unidade} ×{' '}
                                    {formatarReais(c.unitarioCentavos)}
                                    {desconto > 1 && ` − desconto ${formatarReais(desconto)}`}
                                    {c.impresso && ` · Na nota: ${c.impresso}`}
                                  </small>
                                </span>
                                <strong>{formatarReais(c.totalCentavos)}</strong>
                              </li>
                            )
                          })}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="celula-item" colSpan={5}>
                Total ({visiveis.length === 1 ? '1 item' : `${visiveis.length} itens`})
              </td>
              <td>{formatarReais(visiveis.reduce((s, g) => s + g.totalCentavos, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}
