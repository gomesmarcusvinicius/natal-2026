import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CATEGORIAS,
  listarDespesas,
  listarFamilias,
  listarPessoas,
  obterConfiguracao,
  ROTULO_SITUACAO,
  salvarAluguelTotal,
  type Despesa,
  type Familia,
  type Pessoa,
} from '../dados.ts'
import { formatarData, formatarReais, lerReais } from '../formato.ts'
import { Icone } from '../Icone.tsx'
import { calcularRateio } from '../rateio.ts'
import type { AcoesLancar } from './Lancar.tsx'

type Props = {
  eu: Pessoa
  sinalAtualizacao: number
  aoAbrirAcao: (acao: keyof AcoesLancar) => void
  aoVerDespesas: () => void
  aoSincronizarPendentes: (qtd: number) => void
}

type DadosInicio = {
  familias: Familia[]
  pessoas: Pessoa[]
  despesas: Despesa[]
  aluguelTotalCentavos: number | null
}

const ACOES = [
  { acao: 'tirarFoto', rotulo: 'Tirar foto', icone: 'camera' },
  { acao: 'escolherArquivo', rotulo: 'Escolher arquivo', icone: 'arquivo' },
  { acao: 'digitar', rotulo: 'Digitar', icone: 'digitar' },
] as const

export function Inicio({
  eu,
  sinalAtualizacao,
  aoAbrirAcao,
  aoVerDespesas,
  aoSincronizarPendentes,
}: Props) {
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

  const gastos = CATEGORIAS.map(c => ({
    ...c,
    centavos: aprovadas
      .filter(d => d.categoria === c.valor)
      .reduce((soma, d) => soma + d.valorCentavos, 0),
  }))
    .filter(c => c.centavos > 0)
    .sort((a, b) => b.centavos - a.centavos)
  const maiorGasto = gastos[0]?.centavos ?? 0
  const nomes = new Map(dados.pessoas.map(p => [p.id, p.nome]))
  const saldo = resumoMinhaFamilia?.saldoCentavos ?? 0

  return (
    <section className="grade-inicio" aria-labelledby="titulo-inicio">
      <h2 id="titulo-inicio" className="titulo-tela">
        Olá, {eu.nome}
      </h2>

      <div className="pilha">
        <div className="cartao-destaque" data-testid="painel-minha-familia">
          <Icone nome="estrela" />
          <h3>{minhaFamilia ? `Minha família: ${minhaFamilia.nome}` : 'Minha família'}</h3>
          {rateio === null ? (
            <p>Não há pagantes cadastrados para calcular a divisão.</p>
          ) : resumoMinhaFamilia ? (
            <>
              <p>
                {saldo === 0 ? (
                  <strong className="valor-grande">Quite</strong>
                ) : (
                  <>
                    <strong className="valor-grande">{formatarReais(Math.abs(saldo))}</strong>{' '}
                    {saldo > 0 ? 'a receber' : 'a pagar'}
                  </>
                )}
              </p>
              <p>
                Custo da família: {formatarReais(resumoMinhaFamilia.custoCentavos)}
                <br />
                Pago pela família: {formatarReais(resumoMinhaFamilia.pagoCentavos)}
              </p>
            </>
          ) : null}
        </div>

        <div className="acoes-rapidas">
          {ACOES.map(({ acao, rotulo, icone }) => (
            <button key={acao} type="button" onClick={() => aoAbrirAcao(acao)}>
              <span className="circulo">
                <Icone nome={icone} />
              </span>
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      <div className="cartao pilha" data-testid="painel-aluguel">
        <h3 className="titulo-secao">
          Aluguel da casa
        </h3>

        {dados.aluguelTotalCentavos === null ? (
          <div className="grade-detalhe">
            <div className="linha-detalhe">
              <span className="rotulo-detalhe">Aluguel pago</span>
              <span className="valor-detalhe">{formatarReais(aluguelPagoCentavos)}</span>
            </div>
          </div>
        ) : (
          <div className="grade-detalhe">
            <progress
              aria-label="Aluguel pago"
              value={Math.min(aluguelPagoCentavos, dados.aluguelTotalCentavos)}
              max={dados.aluguelTotalCentavos}
            />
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

      <div className="cartao" data-testid="painel-totais">
        <h3 className="titulo-secao">Resumo das despesas</h3>
        <div className="dois-valores">
          <div>
            <span className="rotulo-detalhe">Aprovado</span>
            <span className="valor-medio">{formatarReais(totalAprovadoCentavos)}</span>
          </div>
          <div>
            <span className="rotulo-detalhe">Pendente</span>
            <span className="valor-medio texto-pendente">{formatarReais(totalPendenteCentavos)}</span>
          </div>
        </div>
      </div>

      {gastos.length > 0 && (
        <div className="cartao" data-testid="painel-categorias">
          <h3 className="titulo-secao">Aprovado por categoria</h3>
          <ul className="lista-limpa">
            {gastos.map(c => (
              <li key={c.valor} className="gasto-categoria">
                <span>{c.rotulo}</span> <strong>{formatarReais(c.centavos)}</strong>
                <span className="barra-gasto" aria-hidden="true">
                  <span style={{ width: `${(100 * c.centavos) / maiorGasto}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="cartao" data-testid="painel-ultimas">
        <div className="linha-titulo">
          <h3 className="titulo-secao">Últimas despesas</h3>
          {dados.despesas.length > 0 && (
            <button type="button" className="botao-discreto" onClick={aoVerDespesas}>
              Ver todas
            </button>
          )}
        </div>
        {dados.despesas.length === 0 ? (
          <p className="nota-simples">Nenhuma despesa lançada ainda.</p>
        ) : (
          <ul className="lista-limpa">
            {dados.despesas.slice(0, 5).map(d => (
              <li key={d.id} className="item-recente">
                <span className="circulo">
                  <Icone nome={d.categoria} />
                </span>
                <span className="item-recente-texto">
                  <strong>{d.descricao}</strong>
                  <span>
                    {formatarData(d.data)} · {nomes.get(d.pagoPorId) ?? 'Desconhecido'}
                  </span>
                </span>
                <span className="item-recente-valor">
                  <strong>{formatarReais(d.valorCentavos)}</strong>
                  <span className={`texto-${d.situacao}`}>{ROTULO_SITUACAO[d.situacao]}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
