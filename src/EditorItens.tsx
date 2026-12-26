import { CATEGORIAS_ITEM, ROTULO_CATEGORIA, type CategoriaItem, type ItemDespesa, type Unidade } from './dados.ts'
import { formatarReais } from './formato.ts'
import { Icone } from './Icone.tsx'
import {
  descontoDoItem,
  errosDoItem,
  formatarQuantidade,
  idCampoItem,
  novoItem,
  erroTipoGasto,
  erroValorGasto,
  somarItens,
  totalDoItem,
  UNIDADES,
  type CampoItem,
  type Gasto,
  type ItemForm,
} from './itens.ts'

/** Compra ou aluguel; no aluguel, o valor vem aqui mesmo. */
export function CamposGasto({
  prefixo,
  gasto,
  desativado,
  aoMudar,
}: {
  prefixo: string
  gasto: Gasto
  desativado: boolean
  aoMudar: (gasto: Gasto) => void
}) {
  const erroTipo = gasto.mostrarErros && erroTipoGasto(gasto)
  const erroValor = gasto.mostrarErros && erroValorGasto(gasto)
  return (
    <>
      <div className="campo">
        <label htmlFor={`${prefixo}-tipo-gasto`}>Tipo de gasto</label>
        <select
          id={`${prefixo}-tipo-gasto`}
          value={gasto.tipo}
          aria-invalid={erroTipo ? 'true' : undefined}
          aria-describedby={erroTipo ? `erro-${prefixo}-tipo-gasto` : undefined}
          onChange={e => aoMudar({ ...gasto, tipo: e.target.value as Gasto['tipo'] })}
          disabled={desativado}
        >
          {!gasto.tipo && <option value="">Escolha</option>}
          <option value="compra">Compras</option>
          <option value="aluguel">Aluguel</option>
        </select>
        {erroTipo && (
          <span id={`erro-${prefixo}-tipo-gasto`} className="erro-campo">
            {erroTipo}
          </span>
        )}
      </div>
      {gasto.tipo === 'aluguel' && (
        <div className="campo">
          <label htmlFor={`${prefixo}-valor`}>Valor</label>
          <input
            id={`${prefixo}-valor`}
            type="text"
            inputMode="decimal"
            placeholder="Ex.: 45,90"
            value={gasto.valor}
            aria-invalid={erroValor ? 'true' : undefined}
            aria-describedby={erroValor ? `erro-${prefixo}-valor` : undefined}
            onChange={e => aoMudar({ ...gasto, valor: e.target.value })}
            disabled={desativado}
          />
          {erroValor && (
            <span id={`erro-${prefixo}-valor`} className="erro-campo">
              {erroValor}
            </span>
          )}
        </div>
      )}
    </>
  )
}

export function EditorItens({
  itens,
  mostrarErros,
  totalNotaCentavos,
  desativado,
  aoMudar,
}: {
  itens: ItemForm[]
  mostrarErros: boolean
  totalNotaCentavos: number | null
  desativado: boolean
  aoMudar: (itens: ItemForm[]) => void
}) {
  const soma = somarItens(itens)
  const mudar = (chave: string, dados: Partial<ItemForm>) =>
    aoMudar(itens.map(i => (i.chave === chave ? { ...i, ...dados } : i)))

  function adicionar() {
    const novo = novoItem()
    aoMudar([...itens.map(i => ({ ...i, aberto: Object.keys(errosDoItem(i)).length > 0 })), novo])
    // O campo só existe depois que a tela se redesenha.
    setTimeout(() => document.getElementById(idCampoItem(novo.chave, 'nome'))?.focus())
  }

  return (
    <fieldset className="editor-itens">
      <legend>Itens comprados ({itens.length})</legend>
      {itens.map((item, indice) => {
        const todosErros = errosDoItem(item)
        const comErro = Object.keys(todosErros).length > 0
        const erros = mostrarErros ? todosErros : {}
        const total = totalDoItem(item)
        const id = (campo: CampoItem) => idCampoItem(item.chave, campo)
        const marcas = (campo: CampoItem) => ({
          id: id(campo),
          disabled: desativado,
          'aria-invalid': erros[campo] ? (true as const) : undefined,
          'aria-describedby': erros[campo] ? `erro-${id(campo)}` : undefined,
        })
        const erro = (campo: CampoItem) =>
          erros[campo] && (
            <span id={`erro-${id(campo)}`} className="erro-campo">
              {erros[campo]}
            </span>
          )
        const opcoesCategoria = (
          <>
            <option value="">Escolha a categoria</option>
            {CATEGORIAS_ITEM.map(c => (
              <option key={c} value={c}>
                {ROTULO_CATEGORIA[c]}
              </option>
            ))}
          </>
        )

        if (!item.aberto) {
          return (
            <div key={item.chave} className="item-editor" role="group" aria-label={`Item ${indice + 1}`}>
              <div className="item-editor-topo">
                <span>
                  <strong>{item.nome || 'Item sem nome'}</strong>
                  <small>
                    {item.quantidade} {item.unidade} × {item.valor}
                    {item.descontoCentavos > 1 && ` − desconto ${formatarReais(item.descontoCentavos)}`}
                  </small>
                </span>
                <strong>{total === null ? '–' : formatarReais(total)}</strong>
              </div>
              <div className="item-editor-pe campo">
                <select
                  {...marcas('categoria')}
                  aria-label={`Categoria de ${item.nome}`}
                  value={item.categoria}
                  onChange={e => mudar(item.chave, { categoria: e.target.value as CategoriaItem | '' })}
                >
                  {opcoesCategoria}
                </select>
                <button
                  type="button"
                  className="botao-discreto"
                  aria-label={`Corrigir ${item.nome}`}
                  onClick={() => mudar(item.chave, { aberto: true })}
                  disabled={desativado}
                >
                  Corrigir
                </button>
              </div>
            </div>
          )
        }

        return (
          <div key={item.chave} className="item-editor" role="group" aria-label={`Item ${indice + 1}`}>
            <div className="campo">
              <label htmlFor={id('nome')}>Produto</label>
              <input
                {...marcas('nome')}
                type="text"
                maxLength={200}
                placeholder="Ex.: Leite 1 L"
                value={item.nome}
                onChange={e => mudar(item.chave, { nome: e.target.value })}
              />
              {erro('nome')}
              {item.impresso && <small>Na nota: {item.impresso}</small>}
            </div>
            <div className="item-editor-medidas">
              <div className="campo">
                <label htmlFor={id('quantidade')}>Quantidade</label>
                <input
                  {...marcas('quantidade')}
                  type="text"
                  inputMode="decimal"
                  value={item.quantidade}
                  onChange={e => mudar(item.chave, { quantidade: e.target.value, descontoCentavos: 0 })}
                />
                {erro('quantidade')}
              </div>
              <div className="campo">
                <label htmlFor={`unidade-${item.chave}`}>Unidade</label>
                <select
                  id={`unidade-${item.chave}`}
                  value={item.unidade}
                  onChange={e => mudar(item.chave, { unidade: e.target.value as Unidade })}
                  disabled={desativado}
                >
                  {UNIDADES.map(u => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor={id('valor')}>Valor de cada</label>
                <input
                  {...marcas('valor')}
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex.: 5,49"
                  value={item.valor}
                  onChange={e => mudar(item.chave, { valor: e.target.value, descontoCentavos: 0 })}
                />
                {erro('valor')}
              </div>
            </div>
            <div className="campo">
              <label htmlFor={id('categoria')}>Categoria</label>
              <select
                {...marcas('categoria')}
                value={item.categoria}
                onChange={e => mudar(item.chave, { categoria: e.target.value as CategoriaItem | '' })}
              >
                {opcoesCategoria}
              </select>
              {erro('categoria')}
            </div>
            <div className="item-editor-topo">
              <span>
                Total do item
                {item.descontoCentavos > 1 && ` (desconto ${formatarReais(item.descontoCentavos)})`}
              </span>
              <strong>{total === null ? '–' : formatarReais(total)}</strong>
            </div>
            {itens.length > 1 && (
              <div className="item-editor-acoes">
                <button
                  type="button"
                  className="botao-discreto"
                  aria-label={`Remover item ${indice + 1}`}
                  onClick={() => aoMudar(itens.filter(i => i.chave !== item.chave))}
                  disabled={desativado}
                >
                  <Icone nome="excluir" />
                  Remover
                </button>
                {!comErro && (
                  <button
                    type="button"
                    className="botao-discreto"
                    onClick={() => mudar(item.chave, { aberto: false })}
                    disabled={desativado}
                  >
                    <Icone nome="salvar" />
                    Pronto
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
      <button type="button" className="botao botao-secundario" onClick={adicionar} disabled={desativado}>
        <Icone nome="mais" />
        Adicionar item
      </button>
      <div className="total-itens" role="status" aria-label="Total dos itens">
        <span>Total</span>
        <strong>{formatarReais(soma)}</strong>
      </div>
      {totalNotaCentavos === soma && (
        <div className="texto-aprovada">Itens somam {formatarReais(soma)}, igual ao total da nota.</div>
      )}
      {totalNotaCentavos !== null && soma !== totalNotaCentavos && (
        <div className="alerta-aviso">
          A nota diz {formatarReais(totalNotaCentavos)} e os itens somam {formatarReais(soma)}. Confira
          antes de enviar.
        </div>
      )}
    </fieldset>
  )
}

/** Itens de uma despesa, só para ver. */
export function ItensDaNota({ itens }: { itens: ItemDespesa[] }) {
  return (
    <details className="itens-nota-grupo" open={itens.length <= 5}>
      <summary>Itens ({itens.length})</summary>
      <ul className="lista-limpa itens-nota">
        {itens.map((i, indice) => {
          const desconto = descontoDoItem(i)
          return (
            <li key={indice}>
              <span>
                {i.nome}
                <small>
                  {formatarQuantidade(i.quantidade)} {i.unidade} × {formatarReais(i.unitarioCentavos)}
                  {desconto > 1 && ` − desconto ${formatarReais(desconto)}`} · {ROTULO_CATEGORIA[i.categoria]}
                </small>
              </span>
              <strong>{formatarReais(i.totalCentavos)}</strong>
            </li>
          )
        })}
      </ul>
    </details>
  )
}
