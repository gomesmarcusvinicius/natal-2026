import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  listarDespesas,
  listarFamilias,
  listarPessoas,
  obterConfiguracao,
  salvarAluguelTotal,
  type Despesa,
  type Familia,
  type Pessoa,
} from '../dados.ts'
import { formatarReais, lerReais } from '../formato.ts'
import { calcularRateio } from '../rateio.ts'

type Props = {
  eu: Pessoa
  sinalAtualizacao: number
  aoIrParaLancar: () => void
  aoSincronizarPendentes: (qtd: number) => void
}

type DadosInicio = {
  familias: Familia[]
  pessoas: Pessoa[]
  despesas: Despesa[]
  aluguelTotalCentavos: number | null
}

function textoSaldo(saldoCentavos: number): string {
  if (saldoCentavos > 0) return `${formatarReais(saldoCentavos)} a receber`
  if (saldoCentavos < 0) return `${formatarReais(-saldoCentavos)} a pagar`
  return 'Quite'
}

export function Inicio({ eu, sinalAtualizacao, aoIrParaLancar, aoSincronizarPendentes }: Props) {
  const [dados, setDados] = useState<DadosInicio | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const [editandoAluguel, setEditandoAluguel] = useState(false)
  const [textoAluguel, setTextoAluguel] = useState('')
  const [salvandoAluguel, setSalvandoAluguel] = useState(false)
  const [erroAluguel, setErroAluguel] = useState<string | null>(null)

  const pedidoRef = useRef(0)
  const sinalAnteriorRef = useRef(sinalAtualizacao)
  const salvandoAluguelRef = useRef(false)

  const carregar = useCallback(
    async (mostrarCarregando: boolean) => {
      const pedido = ++pedidoRef.current
      if (mostrarCarregando) {
        setCarregando(true)
      }
      setErro(null)
      try {
        const [familias, pessoas, despesas, config] = await Promise.all([
          listarFamilias(),
          listarPessoas(),
          listarDespesas(),
          obterConfiguracao(),
        ])
        if (pedidoRef.current !== pedido) return
        setDados({
          familias,
          pessoas,
          despesas,
          aluguelTotalCentavos: config.aluguelTotalCentavos,
        })
        aoSincronizarPendentes(despesas.filter(d => d.situacao === 'pendente').length)
      } catch (falha) {
        if (pedidoRef.current !== pedido) return
        if (mostrarCarregando) {
          setErro(
            falha instanceof Error ? falha.message : 'Não foi possível carregar o resumo da casa.',
          )
        }
      } finally {
        if (pedidoRef.current === pedido && mostrarCarregando) {
          setCarregando(false)
        }
      }
    },
    [aoSincronizarPendentes],
  )

  useEffect(() => {
    void carregar(true)
  }, [carregar])

  useEffect(() => {
    if (sinalAnteriorRef.current === sinalAtualizacao) return
    sinalAnteriorRef.current = sinalAtualizacao
    void carregar(dados === null && erro !== null)
  }, [sinalAtualizacao, carregar, dados, erro])

  function abrirEdicaoAluguel() {
    setErroAluguel(null)
    setTextoAluguel(
      dados?.aluguelTotalCentavos !== null && dados?.aluguelTotalCentavos !== undefined
        ? formatarReais(dados.aluguelTotalCentavos).replace(/^R\$ /, '')
        : '',
    )
    setEditandoAluguel(true)
  }

  async function aoSalvarAluguel(e: FormEvent) {
    e.preventDefault()
    if (salvandoAluguelRef.current) return
    setErroAluguel(null)

    const centavos = lerReais(textoAluguel)
    if (centavos === null) {
      setErroAluguel('Informe um valor válido em reais (maior que zero).')
      return
    }

    salvandoAluguelRef.current = true
    setSalvandoAluguel(true)
    try {
      const salvo = await salvarAluguelTotal(centavos)
      setDados(atual => (atual ? { ...atual, aluguelTotalCentavos: salvo } : atual))
      setEditandoAluguel(false)
    } catch (falha) {
      setErroAluguel(
        falha instanceof Error ? falha.message : 'Não foi possível salvar o valor do aluguel.',
      )
    } finally {
      salvandoAluguelRef.current = false
      setSalvandoAluguel(false)
    }
  }

  if (carregando && !dados) {
    return (
      <div className="caixa-estado" role="status">
        <p>Carregando resumo...</p>
      </div>
    )
  }

  if (erro && !dados) {
    return (
      <div className="caixa-estado">
        <div role="alert" className="alerta-erro">
          {erro}
        </div>
        <button
          type="button"
          className="botao botao-primario"
          onClick={() => void carregar(true)}
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  if (!dados) return null

  const aprovadas = dados.despesas.filter(d => d.situacao === 'aprovada')
  const pendentes = dados.despesas.filter(d => d.situacao === 'pendente')
  const totalAprovadoCentavos = aprovadas.reduce((soma, d) => soma + d.valorCentavos, 0)
  const totalPendenteCentavos = pendentes.reduce((soma, d) => soma + d.valorCentavos, 0)
  const aluguelPagoCentavos = aprovadas
    .filter(d => d.categoria === 'aluguel')
    .reduce((soma, d) => soma + d.valorCentavos, 0)

  const rateio = calcularRateio(
    dados.familias,
    dados.pessoas,
    aprovadas.map(d => ({
      autorId: d.autorId,
      pessoaId: d.pagoPorId,
      valorCentavos: d.valorCentavos,
    })),
  )

  const euAtual = dados.pessoas.find(p => p.id === eu.id) ?? eu
  const minhaFamilia = dados.familias.find(f => f.id === euAtual.familiaId)
  const resumoMinhaFamilia =
    rateio?.familias.find(f => f.familiaId === euAtual.familiaId) ?? null

  return (
    <section className="pilha" aria-labelledby="titulo-inicio">
      <h2 id="titulo-inicio" className="sr-only">
        Início
      </h2>

      <button
        type="button"
        className="botao botao-primario botao-destaque"
        onClick={aoIrParaLancar}
      >
        Lançar despesa
      </button>

      {dados.despesas.length === 0 && (
        <div className="caixa-estado">
          <p>Nenhuma despesa lançada ainda.</p>
        </div>
      )}

      <div className="cartao" data-testid="painel-totais">
        <h3 className="titulo-secao">Resumo das despesas</h3>
        <div className="grade-detalhe">
          <div className="linha-detalhe">
            <span className="rotulo-detalhe">Total aprovado</span>
            <span className="valor-detalhe">{formatarReais(totalAprovadoCentavos)}</span>
          </div>
          <div className="linha-detalhe">
            <span className="rotulo-detalhe">Total pendente</span>
            <span className="valor-detalhe">{formatarReais(totalPendenteCentavos)}</span>
          </div>
        </div>
      </div>

      <div className="cartao pilha" data-testid="painel-aluguel">
        <h3 className="titulo-secao" style={{ marginBottom: 0 }}>
          Aluguel da casa
        </h3>

        {dados.aluguelTotalCentavos === null ? (
          <div className="grade-detalhe" style={{ margin: 0 }}>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Aluguel pago</span>
              <span className="valor-detalhe">{formatarReais(aluguelPagoCentavos)}</span>
            </div>
          </div>
        ) : (
          <div className="grade-detalhe" style={{ margin: 0 }}>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Pago sobre o total</span>
              <span className="valor-detalhe">
                {formatarReais(aluguelPagoCentavos)} de {formatarReais(dados.aluguelTotalCentavos)}
              </span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Falta pagar</span>
              <span className="valor-detalhe">
                {formatarReais(Math.max(0, dados.aluguelTotalCentavos - aluguelPagoCentavos))}
              </span>
            </div>
          </div>
        )}

        {eu.admin && !editandoAluguel && (
          <button
            type="button"
            className="botao botao-secundario"
            onClick={abrirEdicaoAluguel}
          >
            {dados.aluguelTotalCentavos === null
              ? 'Informar total do aluguel'
              : 'Alterar total do aluguel'}
          </button>
        )}

        {eu.admin && editandoAluguel && (
          <form className="pilha" onSubmit={e => void aoSalvarAluguel(e)} noValidate>
            <div className="campo">
              <label htmlFor="campo-total-aluguel">Valor total do aluguel</label>
              <input
                id="campo-total-aluguel"
                type="text"
                inputMode="decimal"
                placeholder="Ex.: 4.500,00"
                value={textoAluguel}
                onChange={e => setTextoAluguel(e.target.value)}
                disabled={salvandoAluguel}
              />
            </div>

            {erroAluguel && (
              <div role="alert" className="alerta-erro">
                {erroAluguel}
              </div>
            )}

            <div className="pilha-botoes">
              <button type="submit" className="botao botao-primario" disabled={salvandoAluguel}>
                {salvandoAluguel ? 'Salvando...' : 'Salvar'}
              </button>
              <button
                type="button"
                className="botao botao-secundario"
                onClick={() => {
                  setEditandoAluguel(false)
                  setErroAluguel(null)
                }}
                disabled={salvandoAluguel}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="cartao" data-testid="painel-minha-familia">
        <h3 className="titulo-secao">
          {minhaFamilia ? `Minha família: ${minhaFamilia.nome}` : 'Minha família'}
        </h3>

        {rateio === null ? (
          <div className="alerta-aviso">
            Não há pagantes cadastrados para calcular a divisão.
          </div>
        ) : resumoMinhaFamilia ? (
          <div className="grade-detalhe">
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Situação</span>
              <span className="valor-detalhe">{textoSaldo(resumoMinhaFamilia.saldoCentavos)}</span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Custo da família</span>
              <span className="valor-detalhe">{formatarReais(resumoMinhaFamilia.custoCentavos)}</span>
            </div>
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Pago pela família</span>
              <span className="valor-detalhe">{formatarReais(resumoMinhaFamilia.pagoCentavos)}</span>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
