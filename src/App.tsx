import { useCallback, useEffect, useState } from 'react'
import {
  aoMudarSessao,
  listarPessoas,
  obterSessao,
  sairDaConta,
  type Pessoa,
  type Sessao,
} from './dados.ts'
import { Despesas } from './telas/Despesas.tsx'
import { Entrar } from './telas/Entrar.tsx'
import { Lancar } from './telas/Lancar.tsx'

type Aba = 'lancar' | 'despesas'

export function App() {
  const [verificandoSessao, setVerificandoSessao] = useState(true)
  const [sessao, setSessao] = useState<Sessao | null>(null)
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [carregandoPerfil, setCarregandoPerfil] = useState(false)
  const [erroPerfil, setErroPerfil] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('lancar')
  const [versaoDespesas, setVersaoDespesas] = useState(0)

  useEffect(() => {
    let ativo = true
    void obterSessao().then(atual => {
      if (!ativo) return
      setSessao(atual)
      setVerificandoSessao(false)
    })
    const cancelar = aoMudarSessao(nova => {
      if (!ativo) return
      setSessao(nova)
      if (!nova) {
        setPessoas([])
        setErroPerfil(null)
        setAba('lancar')
      }
    })
    return () => {
      ativo = false
      cancelar()
    }
  }, [])

  const carregarPerfil = useCallback(async (authId: string) => {
    setCarregandoPerfil(true)
    setErroPerfil(null)
    try {
      const lista = await listarPessoas()
      if (!lista.some(p => p.authId === authId)) {
        setErroPerfil('Sua conta não está vinculada a nenhuma pessoa da casa.')
        setPessoas([])
        return
      }
      setPessoas(lista)
    } catch (falha) {
      setErroPerfil(
        falha instanceof Error ? falha.message : 'Não foi possível carregar os dados da casa.',
      )
    } finally {
      setCarregandoPerfil(false)
    }
  }, [])

  useEffect(() => {
    if (!sessao) return
    void carregarPerfil(sessao.authId)
  }, [sessao?.authId, carregarPerfil])

  async function aoSair() {
    await sairDaConta().catch(() => {})
    setSessao(null)
    setPessoas([])
  }

  if (verificandoSessao) {
    return (
      <main className="conteudo-principal">
        <div className="caixa-estado" role="status">
          <p>Carregando...</p>
        </div>
      </main>
    )
  }

  if (!sessao) {
    return <Entrar aoEntrar={nova => setSessao(nova)} />
  }

  const eu = pessoas.find(p => p.authId === sessao.authId) ?? null

  return (
    <>
      <header className="cabecalho">
        <div className="cabecalho-interno">
          <div className="marca">
            <h1 className="marca-titulo">Natal na Praia</h1>
            {eu && <span className="marca-pessoa">{eu.nome}</span>}
          </div>
          <button type="button" className="botao-sair" onClick={() => void aoSair()}>
            Sair
          </button>
        </div>
      </header>

      <main className="conteudo-principal">
        {carregandoPerfil && (
          <div className="caixa-estado" role="status">
            <p>Carregando dados da casa...</p>
          </div>
        )}

        {!carregandoPerfil && erroPerfil && (
          <div className="caixa-estado">
            <div role="alert" className="alerta-erro">
              {erroPerfil}
            </div>
            <button
              type="button"
              className="botao botao-primario"
              onClick={() => void carregarPerfil(sessao.authId)}
            >
              Tentar de novo
            </button>
          </div>
        )}

        {!carregandoPerfil && !erroPerfil && eu && (
          <>
            <div hidden={aba !== 'lancar'}>
              <Lancar
                key={eu.id}
                authId={sessao.authId}
                eu={eu}
                pessoas={pessoas}
                aoConcluirLancamento={() => {
                  setVersaoDespesas(v => v + 1)
                  setAba(atual => (atual === 'lancar' ? 'despesas' : atual))
                }}
              />
            </div>
            {aba === 'despesas' && (
              <Despesas
                authId={sessao.authId}
                eu={eu}
                pessoas={pessoas}
                versaoLista={versaoDespesas}
              />
            )}
          </>
        )}
      </main>

      {!carregandoPerfil && !erroPerfil && eu && (
        <nav className="barra-inferior" aria-label="Navegação principal">
          <div className="barra-inferior-interna">
            <button
              type="button"
              className="botao-aba"
              aria-current={aba === 'lancar' ? 'page' : undefined}
              onClick={() => setAba('lancar')}
            >
              Lançar
            </button>
            <button
              type="button"
              className="botao-aba"
              aria-current={aba === 'despesas' ? 'page' : undefined}
              onClick={() => setAba('despesas')}
            >
              Despesas
            </button>
          </div>
        </nav>
      )}
    </>
  )
}
