import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { criarUrlsAvatares, listarFamilias, type Pessoa } from './dados.ts'
import { filtrarFamiliasComPessoas } from './dadosCasa.ts'

type DadosAvatares = { urls: Map<string, string>; matizes: Map<string, number> }

const Contexto = createContext<DadosAvatares>({ urls: new Map(), matizes: new Map() })

export function ProvedorAvatares({
  pessoas,
  children,
}: {
  pessoas: Pessoa[]
  children: ReactNode
}) {
  const [urls, setUrls] = useState<Map<string, string>>(new Map())
  const [matizes, setMatizes] = useState<Map<string, number>>(new Map())
  // A lista é recriada a cada atualização; só busca de novo se as pessoas ou famílias mudarem.
  const chave = pessoas.map(p => `${p.id}:${p.familiaId}`).join()

  useEffect(() => {
    if (pessoas.length === 0) return
    let ativo = true
    // Sem os desenhos ou as cores o app continua útil: aparecem as iniciais.
    void criarUrlsAvatares(pessoas.map(p => p.id))
      .then(novas => {
        if (ativo) setUrls(novas)
      })
      .catch(() => {})
    void listarFamilias()
      .then(todas => {
        if (!ativo) return
        const familias = filtrarFamiliasComPessoas(todas, pessoas)
        setMatizes(new Map(familias.map((f, i) => [f.id, Math.round((360 * i) / familias.length)])))
      })
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [chave])

  return <Contexto value={{ urls, matizes }}>{children}</Contexto>
}

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  // Só o primeiro nome: duas letras, para não haver vários avatares iguais.
  if (partes.length === 1) return partes[0]!.charAt(0).toUpperCase() + partes[0]!.charAt(1)
  return (partes[0]!.charAt(0) + partes[partes.length - 1]!.charAt(0)).toUpperCase()
}

export function Avatar({ pessoa, grande = false }: { pessoa: Pessoa; grande?: boolean }) {
  const { urls, matizes } = useContext(Contexto)
  const [urlComErro, setUrlComErro] = useState<string | null>(null)
  const url = urls.get(pessoa.id)
  return (
    <span
      className={grande ? 'avatar avatar-grande' : 'avatar'}
      style={{ '--matiz': matizes.get(pessoa.familiaId) } as CSSProperties}
      aria-hidden="true"
    >
      {url && url !== urlComErro ? (
        <img src={url} alt="" draggable={false} onError={() => setUrlComErro(url)} />
      ) : (
        iniciais(pessoa.nome)
      )}
    </span>
  )
}
