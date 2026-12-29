import { useEffect, useRef, useState, type FormEvent } from 'react'
import { calcularAluguel, ratearDespesas } from '../aluguel.ts'
import { LANCAMENTOS_INTERROMPIDOS, ROTULO_SITUACAO, salvarAluguelTotal, type Pessoa } from '../dados.ts'
import { useDadosCasa } from '../dadosCasa.ts'
import { formatarData, formatarReais, lerReais } from '../formato.ts'
import { AvisoDesatualizado, Icone } from '../Icone.tsx'
import type { AcoesLancar } from './Lancar.tsx'

type Props = {
  eu: Pessoa
  interrompido: boolean
  sinalAtualizacao: number
  aoAbrirAcao: (acao: keyof AcoesLancar) => void
  aoVerDespesas: () => void
  aoAbrirDespesa: (id: string) => void
  aoSincronizarPendentes: (qtd: number) => void
}

const ACOES = [
  { acao: 'tirarFoto', rotulo: 'Tirar foto', icone: 'camera' },
  { acao: 'escolherArquivo', rotulo: 'Escolher arquivo', icone: 'arquivo' },
  { acao: 'digitar', rotulo: 'Digitar', icone: 'digitar' },
] as const

const DURACAO_BARRA_MS = 900

export function Inicio({
  eu,
  interrompido,
  sinalAtualizacao,
  aoAbrirAcao,
  aoVerDespesas,
  aoAbrirDespesa,
  aoSincronizarPendentes,
}: Props) {
  const { dados, erro, recarregar, definirAluguelTotal } = useDadosCasa(
    sinalAtualizacao,
    aoSincronizarPendentes,
  )

  const [editandoAluguel, setEditandoAluguel] = useState(false)
  const [textoAluguel, setTextoAluguel] = useState('')
  const [salvandoAluguel, setSalvandoAluguel] = useState(false)
  const [erroAluguel, setErroAluguel] = useState<string | null>(null)
  const [valorBarra, setValorBarra] = useState(0)

  const salvandoAluguelRef = useRef(false)
  const jaAnimouRef = useRef(false)
  const animandoRef = useRef(false)
  const alvoBarraRef = useRef(0)
  const rafRef = useRef(0)

  useEffect(() => {
    return () => {
      animandoRef.current = false
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  const aluguelTotal = dados?.aluguelTotalCentavos ?? null
  const aluguelPago = dados
    ? dados.despesas
        .filter(d => d.situacao === 'aprovada' && d.categoria === 'aluguel')
        .reduce((soma, d) => soma + d.valorCentavos, 0)
    : 0
  const alvoBarra = aluguelTotal !== null ? Math.min(aluguelPago, aluguelTotal) : null

  useEffect(() => {
    if (alvoBarra === null) return
    alvoBarraRef.current = alvoBarra

    const reduzirMovimento =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (!jaAnimouRef.current) {
      jaAnimouRef.current = true
      if (reduzirMovimento || alvoBarra <= 0) {
        setValorBarra(alvoBarra)
        return
      }
      animandoRef.current = true
      setValorBarra(0)
      let inicio: number | null = null
      const passo = (agora: number) => {
        if (inicio === null) inicio = agora
        const t = Math.min(1, (agora - inicio) / DURACAO_BARRA_MS)
        const destino = alvoBarraRef.current
        if (t >= 1) {
          animandoRef.current = false
          setValorBarra(destino)
          return
        }
        const suavizado = 1 - (1 - t) ** 3
        setValorBarra(Math.round(destino * suavizado))
        rafRef.current = window.requestAnimationFrame(passo)
      }
      rafRef.current = window.requestAnimationFrame(passo)
      return
    }

    if (!animandoRef.current) {
      setValorBarra(alvoBarra)
    }
  }, [alvoBarra])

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
      definirAluguelTotal(salvo)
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

  if (erro && !dados) {
    return (
      <div className="caixa-estado">
        <div role="alert" className="alerta-erro">
          {erro}
        </div>
        <button
          type="button"
          className="botao botao-primario"
          onClick={recarregar}
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  if (!dados) {
    return (
      <div className="caixa-estado" role="status">
        <p>Carregando resumo...</p>
      </div>
    )
  }

  const aprovadas = dados.despesas.filter(d => d.situacao === 'aprovada')
  const pendentes = dados.despesas.filter(d => d.situacao === 'pendente')
  const totalAprovadoCentavos = aprovadas.reduce((soma, d) => soma + d.valorCentavos, 0)
  const totalPendenteCentavos = pendentes.reduce((soma, d) => soma + d.valorCentavos, 0)
  const aluguelPagoCentavos = aluguelPago

  const rateio = ratearDespesas(dados.familias, dados.pessoas, dados.despesas)
  const aluguel = calcularAluguel(
    dados.aluguelTotalCentavos,
    dados.familias,
    dados.pessoas,
    dados.despesas,
  )

  const euAtual = dados.pessoas.find(p => p.id === eu.id) ?? eu
  const minhaFamilia = dados.familias.find(f => f.id === euAtual.familiaId)
  const resumoMinhaFamilia =
    rateio?.familias.find(f => f.familiaId === euAtual.familiaId) ?? null
  const aluguelMinhaFamilia = aluguel
    ? (aluguel.familias.find(f => f.familiaId === euAtual.familiaId) ?? {
        familiaId: euAtual.familiaId,
        pagantes: 0,
        devidoCentavos: 0,
        pagoCentavos: 0,
        pendenteCentavos: 0,
        faltaCentavos: 0,
        excedenteCentavos: 0,
        quitou: true,
      })
    : null

  const restoAluguel = aluguelMinhaFamilia
    ? aluguelMinhaFamilia.devidoCentavos - aluguelMinhaFamilia.pagoCentavos
    : 0
  const rotuloResultado =
    restoAluguel > 0 ? 'Falta pagar' : restoAluguel < 0 ? 'Quitou, pago a mais' : 'Quitou'

  const nomes = new Map(dados.pessoas.map(p => [p.id, p.nome]))
  const saldo = resumoMinhaFamilia?.saldoCentavos ?? 0

  return (
    <section className="grade-inicio" aria-labelledby="titulo-inicio">
      <h2 id="titulo-inicio" className="titulo-tela">
        Olá, {eu.nome}
      </h2>
      {erro && <AvisoDesatualizado />}

      <div className="pilha">
        <div className="cartao-destaque" data-testid="painel-minha-familia">
          <Icone nome="arvore" />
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
              <p>Saldo das despesas no rateio, sem o aluguel.</p>
            </>
          ) : null}
        </div>

        {interrompido ? (
          <div className="alerta-aviso">{LANCAMENTOS_INTERROMPIDOS}</div>
        ) : (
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
        )}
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
              value={valorBarra}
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
            {aluguelMinhaFamilia && (
              <div data-testid="aluguel-minha-familia">
                <h4 className="titulo-conta">
                  {minhaFamilia ? `Minha família (${minhaFamilia.nome})` : 'Minha família'}
                </h4>
                <dl className="conta">
                  <div>
                    <dt>Devido</dt>
                    <dd>{formatarReais(aluguelMinhaFamilia.devidoCentavos)}</dd>
                  </div>
                  <div>
                    <dt>Já pago</dt>
                    <dd>
                      <span className="sinal-menos">−</span>
                      {formatarReais(aluguelMinhaFamilia.pagoCentavos)}
                    </dd>
                  </div>
                  <div className="conta-resultado">
                    <dt>{rotuloResultado}</dt>
                    <dd>{formatarReais(Math.abs(restoAluguel))}</dd>
                  </div>
                </dl>
              </div>
            )}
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
              <li key={d.id}>
                <button
                  type="button"
                  className="item-recente"
                  onClick={() => aoAbrirDespesa(d.id)}
                >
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
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
