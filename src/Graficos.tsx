import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { ROTULO_CATEGORIA, ROTULO_SITUACAO, type Categoria, type Situacao } from './dados.ts'
import { formatarData, formatarReais } from './formato.ts'
import { Icone, TRACOS, type NomeIcone } from './Icone.tsx'
import { preencherDias } from './painel.ts'

const SITUACOES_ORDEM: readonly Situacao[] = ['aprovada', 'pendente', 'recusada']

const ICONES_SITUACAO: Record<Situacao, NomeIcone> = {
  aprovada: 'aprovar',
  pendente: 'pendente',
  recusada: 'recusar',
}

const CORES_SITUACAO: Record<Situacao, string> = {
  aprovada: 'var(--cor-aprovada)',
  pendente: 'var(--cor-pendente)',
  recusada: 'var(--cor-recusada)',
}

const diaCurto = (iso: string) => formatarData(iso).slice(0, 5)
const despesasTexto = (qtd: number) => (qtd === 1 ? '1 despesa' : `${qtd} despesas`)

function formatarReaisCurto(centavos: number): string {
  if (centavos === 0) return 'R$ 0'
  const reaisInteiros = Math.round(centavos / 100)
  const formatado = String(reaisInteiros).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `R$ ${formatado}`
}

// Sobe para 1, 2, 2,5, 5 ou 10 vezes uma potência de dez, em reais inteiros quando possível.
function arredondarEscala(centavos: number): number {
  const base = 10 ** Math.floor(Math.log10(Math.max(1000, centavos)))
  return ([1, 2, 2.5, 5].find(f => f * base >= centavos) ?? 10) * base
}

function useLarguraElemento(padrao = 280) {
  const ref = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(padrao)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const atualizar = () => {
      const w = Math.round(el.clientWidth)
      if (w > 0) setLargura(w)
    }
    atualizar()
    if (typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(atualizar)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  return { ref, largura }
}

// Interpolação cúbica Hermite monótona (Fritsch-Carlson): nunca passa abaixo de zero nem acima dos pontos.
export function caminhoCubicoMonotono(pontos: readonly { x: number; y: number }[]): string {
  const n = pontos.length
  if (n === 0) return ''
  if (n === 1) return `M ${pontos[0]!.x} ${pontos[0]!.y}`

  const dx: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const h = pontos[i + 1]!.x - pontos[i]!.x
    dx.push(h)
    m.push(h === 0 ? 0 : (pontos[i + 1]!.y - pontos[i]!.y) / h)
  }

  const t = new Array<number>(n).fill(0)
  t[0] = m[0]!
  t[n - 1] = m[n - 2]!
  for (let i = 1; i < n - 1; i++) {
    const m0 = m[i - 1]!
    const m1 = m[i]!
    if (m0 * m1 <= 0) {
      t[i] = 0
    } else {
      const w1 = 2 * dx[i]! + dx[i - 1]!
      const w2 = dx[i]! + 2 * dx[i - 1]!
      t[i] = (w1 + w2) / (w1 / m0 + w2 / m1)
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const mi = m[i]!
    if (mi === 0) {
      t[i] = 0
      t[i + 1] = 0
    } else {
      const a = t[i]! / mi
      const b = t[i + 1]! / mi
      if (a < 0) t[i] = 0
      if (b < 0) t[i + 1] = 0
      const s = a * a + b * b
      if (s > 9) {
        const tau = 3 / Math.sqrt(s)
        t[i] = tau * a * mi
        t[i + 1] = tau * b * mi
      }
    }
  }

  let caminho = `M ${pontos[0]!.x} ${pontos[0]!.y}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = pontos[i]!
    const p1 = pontos[i + 1]!
    const h = dx[i]!
    const cp1x = p0.x + h / 3
    const cp1y = p0.y + (t[i]! * h) / 3
    const cp2x = p1.x - h / 3
    const cp2y = p1.y - (t[i + 1]! * h) / 3
    caminho += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y}`
  }
  return caminho
}

export function GraficoDias({
  dias,
  maiorDia,
}: {
  dias: [string, number][]
  maiorDia: string | null
}) {
  const { ref, largura } = useLarguraElemento(280)
  const svgRef = useRef<SVGSVGElement>(null)
  const idGradiente = useId().replace(/:/g, '')
  const serie = useMemo(() => preencherDias(dias), [dias])
  const [indiceAtivo, setIndiceAtivo] = useState<number | null>(null)

  useEffect(() => {
    setIndiceAtivo(atual => (atual !== null && atual >= serie.length ? null : atual))
  }, [serie.length])

  const maiorCentavos = Math.max(...serie.map(([, c]) => c), 0)
  const topoCentavos = 2 * arredondarEscala(maiorCentavos / 2)

  const xEsq = 64
  const xDir = Math.max(xEsq + 80, largura - 10)
  const yTopo = 14
  const yBase = 142
  const alturaSvg = 172

  const pontos = useMemo(
    () =>
      serie.map(([data, centavos], i) => {
        const x =
          serie.length === 1
            ? (xEsq + xDir) / 2
            : xEsq + (i / (serie.length - 1)) * (xDir - xEsq)
        const y = yBase - (centavos / topoCentavos) * (yBase - yTopo)
        return { data, centavos, x, y }
      }),
    [serie, xEsq, xDir, topoCentavos],
  )

  const caminhoLinha = useMemo(
    () => (pontos.length >= 2 ? caminhoCubicoMonotono(pontos) : ''),
    [pontos],
  )

  const caminhoArea = useMemo(() => {
    if (pontos.length < 2) return ''
    const primeiro = pontos[0]!
    const ultimo = pontos[pontos.length - 1]!
    return `${caminhoLinha} L ${ultimo.x} ${yBase} L ${primeiro.x} ${yBase} Z`
  }, [caminhoLinha, pontos])

  const indicesRotulosX = useMemo(() => {
    const n = pontos.length
    if (n === 0) return []
    if (n === 1) return [0]
    // Do último dia para trás, em passos iguais de pelo menos 58 px, para as datas não se encostarem.
    const passo = Math.ceil((58 * (n - 1)) / (xDir - xEsq))
    return pontos.map((_, i) => i).filter(i => (n - 1 - i) % passo === 0)
  }, [pontos, xDir, xEsq])

  const linhasGrade = [
    { centavos: topoCentavos, y: yTopo },
    { centavos: topoCentavos / 2, y: (yTopo + yBase) / 2 },
    { centavos: 0, y: yBase },
  ]

  function escolherMaisProximo(clientX: number) {
    if (!pontos.length || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const posX = clientX - rect.left
    let melhor = 0
    let menorDist = Infinity
    for (let i = 0; i < pontos.length; i++) {
      const dist = Math.abs(pontos[i]!.x - posX)
      if (dist < menorDist) {
        menorDist = dist
        melhor = i
      }
    }
    setIndiceAtivo(melhor)
  }

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (!pontos.length) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      setIndiceAtivo(atual => (atual === null ? 0 : Math.min(pontos.length - 1, atual + 1)))
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      setIndiceAtivo(atual => (atual === null ? pontos.length - 1 : Math.max(0, atual - 1)))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setIndiceAtivo(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setIndiceAtivo(pontos.length - 1)
    }
  }

  const ativo = indiceAtivo !== null ? pontos[indiceAtivo] ?? null : null

  return (
    <div>
      <p className="leitura-dia-ativo" aria-live="polite">
        {ativo ? (
          <span data-testid="dia-ativo">
            {formatarData(ativo.data)}: {formatarReais(ativo.centavos)}
          </span>
        ) : (
          'Toque para ver o dia.'
        )}
      </p>

      <div
        ref={ref}
        className="area-grafico grafico-interativo"
        data-testid="grafico-dias"
        tabIndex={0}
        role="group"
        aria-label="Gráfico de gastos por dia"
        onKeyDown={aoTeclar}
        onClick={e => escolherMaisProximo(e.clientX)}
        onMouseMove={e => escolherMaisProximo(e.clientX)}
        onPointerDown={e => escolherMaisProximo(e.clientX)}
        onPointerMove={e => {
          if (e.pointerType === 'mouse' || e.buttons > 0) {
            escolherMaisProximo(e.clientX)
          }
        }}
        onTouchStart={e => {
          const toque = e.touches[0]
          if (toque) escolherMaisProximo(toque.clientX)
        }}
        onTouchMove={e => {
          const toque = e.touches[0]
          if (toque) escolherMaisProximo(toque.clientX)
        }}
      >
        <svg
          ref={svgRef}
          className="grafico-svg"
          viewBox={`0 0 ${largura} ${alturaSvg}`}
          height={alturaSvg}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={idGradiente} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--cor-serie-dia)" stopOpacity="0.32" />
              <stop offset="100%" stopColor="var(--cor-serie-dia)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {linhasGrade.map(g => (
            <g key={g.centavos}>
              <line
                data-grade="y"
                x1={xEsq}
                x2={xDir}
                y1={g.y}
                y2={g.y}
                stroke="var(--grade-grafico)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <text
                x={xEsq - 8}
                y={g.y + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--texto-suave)"
              >
                {formatarReaisCurto(g.centavos)}
              </text>
            </g>
          ))}

          {pontos.length >= 2 && (
            <>
              <path data-area-dias="true" d={caminhoArea} fill={`url(#${idGradiente})`} />
              <path
                data-linha-dias="true"
                d={caminhoLinha}
                fill="none"
                stroke="var(--cor-serie-dia)"
                strokeWidth={2}
                strokeLinecap="round"
              />
            </>
          )}

          {pontos.length === 1 && pontos[0] && (
            <circle
              data-ponto-unico="true"
              cx={pontos[0].x}
              cy={pontos[0].y}
              r={5}
              fill="var(--cor-serie-dia)"
            />
          )}

          {ativo && (
            <g>
              <line
                x1={ativo.x}
                x2={ativo.x}
                y1={yTopo}
                y2={yBase}
                stroke="var(--contorno)"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <circle
                cx={ativo.x}
                cy={ativo.y}
                r={5}
                fill="var(--cor-serie-dia)"
                stroke="var(--cartao)"
                strokeWidth={2}
              />
            </g>
          )}

          {indicesRotulosX.map(idx => {
            const p = pontos[idx]!
            const ancoragem =
              pontos.length > 1 && idx === pontos.length - 1
                ? 'end'
                : pontos.length > 1 && idx === 0
                  ? 'start'
                  : 'middle'
            return (
              <text
                key={p.data}
                x={p.x}
                y={yBase + 22}
                textAnchor={ancoragem}
                fontSize="12"
                fill="var(--texto-suave)"
              >
                {diaCurto(p.data)}
              </text>
            )
          })}
        </svg>
      </div>

      <ul className="lista-limpa sr-only">
        {dias.map(([data, centavos]) => {
          const nota = data === maiorDia && dias.length > 1 ? ' · maior gasto' : ''
          return (
            <li key={data}>
              {diaCurto(data)}
              {nota} {formatarReais(centavos)}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function barraTopoArredondado(x: number, y: number, w: number, h: number, r: number): string {
  const raio = Math.min(r, w / 2, h)
  return `M ${x} ${y + h} V ${y + raio} A ${raio} ${raio} 0 0 1 ${x + raio} ${y} H ${x + w - raio} A ${raio} ${raio} 0 0 1 ${x + w} ${y + raio} V ${y + h} Z`
}

export function GraficoCategorias({
  categorias,
}: {
  categorias: [Categoria, number][]
}) {
  const { ref, largura } = useLarguraElemento(280)

  const maior = Math.max(...categorias.map(([, c]) => c), 1)
  const n = Math.max(1, categorias.length)
  const passo = largura / n
  const larguraBarra = Math.max(10, Math.min(24, Math.floor(passo * 0.56)))
  const yTopo = 10
  const yBase = 128
  const alturaMax = yBase - yTopo
  const alturaSvg = 160

  return (
    <div>
      <div ref={ref} className="area-grafico" data-testid="grafico-categorias">
        <svg
          className="grafico-svg"
          viewBox={`0 0 ${largura} ${alturaSvg}`}
          height={alturaSvg}
          aria-hidden="true"
        >
          <line
            x1={0}
            x2={largura}
            y1={yBase}
            y2={yBase}
            stroke="var(--divisoria)"
            strokeWidth={1}
          />
          {categorias.map(([cat, centavos], i) => {
            const centroX = passo * i + passo / 2
            const alturaBarra = Math.max(6, Math.round((centavos / maior) * alturaMax))
            const x = Math.round(centroX - larguraBarra / 2)
            const y = yBase - alturaBarra
            return (
              <g key={cat}>
                <path
                  data-barra-categoria={cat}
                  d={barraTopoArredondado(x, y, larguraBarra, alturaBarra, 4)}
                  fill={`var(--cat-${cat})`}
                />
                <g
                  transform={`translate(${centroX - 10}, ${yBase + 8}) scale(${20 / 24})`}
                  fill="none"
                  stroke="var(--texto-suave)"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={TRACOS[cat]} />
                </g>
              </g>
            )
          })}
        </svg>
      </div>

      <ul className="lista-limpa">
        {categorias.map(([cat, centavos]) => (
          <li key={cat} className="linha-detalhe">
            <span className="legenda-item">
              <span
                className="marcador-serie"
                style={{ color: `var(--cat-${cat})` }}
                aria-hidden="true"
              >
                <Icone nome={cat} />
              </span>
              <span>{ROTULO_CATEGORIA[cat]}</span>
            </span>{' '}
            <strong>{formatarReais(centavos)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function arcoRosca(cx: number, cy: number, r: number, inicioRad: number, fimRad: number): string {
  const x1 = cx + r * Math.cos(inicioRad)
  const y1 = cy + r * Math.sin(inicioRad)
  const x2 = cx + r * Math.cos(fimRad)
  const y2 = cy + r * Math.sin(fimRad)
  const arcoGrande = fimRad - inicioRad > Math.PI ? 1 : 0
  return `M ${x1} ${y1} A ${r} ${r} 0 ${arcoGrande} 1 ${x2} ${y2}`
}

export function GraficoSituacao({
  situacoes,
}: {
  situacoes: Record<Situacao, { qtd: number; centavos: number }>
}) {
  const totalCentavos = SITUACOES_ORDEM.reduce((soma, s) => soma + situacoes[s].centavos, 0)
  const ativas = SITUACOES_ORDEM.filter(s => situacoes[s].centavos > 0)

  const cx = 92
  const cy = 92
  const r = 74
  const espessura = 18

  const fatias = useMemo(() => {
    if (ativas.length < 2 || totalCentavos <= 0) return []
    const anguloEspaco = 2 / r // 2px exatos entre fatias na linha central do anel
    const anguloUtil = 2 * Math.PI - ativas.length * anguloEspaco
    const anguloMinimo = Math.min(4 / r, anguloUtil / ativas.length)

    const brutos = ativas.map(s =>
      Math.max(anguloMinimo, (situacoes[s].centavos / totalCentavos) * anguloUtil),
    )
    const somaBrutos = brutos.reduce((a, b) => a + b, 0)
    const ajustados = brutos.map(a => (a / somaBrutos) * anguloUtil)

    let cursor = -Math.PI / 2
    return ativas.map((s, idx) => {
      const inicio = cursor
      const fim = inicio + ajustados[idx]!
      cursor = fim + anguloEspaco
      return { situacao: s, inicio, fim }
    })
  }, [ativas, situacoes, totalCentavos])

  return (
    <div>
      <div className="rosca-envoltorio" data-testid="grafico-situacao">
        <svg width={184} height={184} viewBox="0 0 184 184" aria-hidden="true">
          {ativas.length === 0 && (
            <circle
              data-testid="anel-vazio"
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--divisoria)"
              strokeWidth={espessura}
            />
          )}
          {ativas.length === 1 && ativas[0] && (
            <circle
              data-fatia={ativas[0]}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={CORES_SITUACAO[ativas[0]]}
              strokeWidth={espessura}
            />
          )}
          {fatias.map(f => (
            <path
              key={f.situacao}
              data-fatia={f.situacao}
              d={arcoRosca(cx, cy, r, f.inicio, f.fim)}
              fill="none"
              stroke={CORES_SITUACAO[f.situacao]}
              strokeWidth={espessura}
              strokeLinecap="butt"
            />
          ))}
        </svg>
        <div className="rosca-centro">
          <span className="rosca-rotulo">Total</span>
          <strong className="rosca-total">{formatarReais(totalCentavos)}</strong>
        </div>
      </div>

      <ul className="lista-limpa">
        {SITUACOES_ORDEM.map(s => (
          <li key={s} className="linha-detalhe">
            <span className="legenda-item">
              <span
                className="marcador-serie"
                style={{ color: CORES_SITUACAO[s] }}
                aria-hidden="true"
              >
                <Icone nome={ICONES_SITUACAO[s]} />
              </span>
              <span>
                <span>{ROTULO_SITUACAO[s]}</span>{' '}
                <span className="rotulo-detalhe">· {despesasTexto(situacoes[s].qtd)}</span>
              </span>
            </span>{' '}
            <strong>{formatarReais(situacoes[s].centavos)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}
