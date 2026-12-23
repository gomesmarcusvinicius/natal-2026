import { useCallback, useEffect, useState } from 'react'
import {
  aoMudarSessao,
  contarPendentes,
  listarPessoas,
  obterSessao,
  sairDaConta,
  type Pessoa,
  type Sessao,
} from './dados.ts'
import { Aprovar } from './telas/Aprovar.tsx'
import { Despesas } from './telas/Despesas.tsx'
import { Entrar } from './telas/Entrar.tsx'
import { Inicio } from './telas/Inicio.tsx'
import { Lancar } from './telas/Lancar.tsx'
import { Rateio } from './telas/Rateio.tsx'

type Aba = 'inicio' | 'lancar' | 'despesas' | 'rateio' | 'aprovar'

export function App() {
  const [verificandoSessao, setVerificandoSessao] = useState(true)
  const [sessao, setSessao] = useState<Sessao | null>(null)
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [carregandoPerfil, setCarregandoPerfil] = useState(false)
  const [erroPerfil, setErroPerfil] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('inicio')
  const [sinalAtualizacao, setSinalAtualizacao] = useState(0)
  const [qtdPendentes, setQtdPendentes] = useState(0)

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
        setQtdPendentes(0)
        setAba('inicio')
      }
    })
    return () => {
      ativo = false
      cancelar()
    }
  }, [])

  const atualizarEmSegundoPlano = useCallback(async (authId: string) => {
    try {
      const lista = await listarPessoas()
      if (lista.some(p => p.authId === authId)) {
        setPessoas(lista)
        const pessoaAtual = lista.find(p => p.authId === authId)
        if (pessoaAtual?.admin) {
          const pendentes = await contarPendentes()
          setQtdPendentes(pendentes)
        }
      }
    } catch {
      // Mantém dados atuais sem interromper o que a pessoa está digitando
    }
  }, [])

  const carregarPerfil = useCallback(async (authId: string) => {
    setCarregandoPerfil(true)
    setErroPerfil(null)
    try {
      const lista = await listarPessoas()
      const pessoaAtual = lista.find(p => p.authId === authId)
      if (!pessoaAtual) {
        setErroPerfil('Sua conta não está vinculada a nenhuma pessoa da casa.')
        setPessoas([])
        return
      }
      setPessoas(lista)
      if (pessoaAtual.admin) {
        const pendentes = await contarPendentes()
        setQtdPendentes(pendentes)
      } else {
        setQtdPendentes(0)
      }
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
    setAba('inicio')
    void carregarPerfil(sessao.authId)
  }, [sessao?.authId, carregarPerfil])

  useEffect(() => {
    if (!sessao) return
    function aoMudarVisibilidade() {
      if (document.visibilityState !== 'visible') return
      setSinalAtualizacao(v => v + 1)
      void atualizarEmSegundoPlano(sessao!.authId)
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => document.removeEventListener('visibilitychange', aoMudarVisibilidade)
  }, [sessao, atualizarEmSegundoPlano])

  function irParaAba(proxima: Aba) {
    setAba(proxima)
    if (sessao) {
      void atualizarEmSegundoPlano(sessao.authId)
    }
  }

  async function aoSair() {
    await sairDaConta().catch(() => {})
    setSessao(null)
    setPessoas([])
    setQtdPendentes(0)
    setAba('inicio')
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
  const abaEfetiva: Aba = aba === 'aprovar' && !eu?.admin ? 'inicio' : aba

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
            {abaEfetiva === 'inicio' && (
              <Inicio
                eu={eu}
                sinalAtualizacao={sinalAtualizacao}
                aoIrParaLancar={() => irParaAba('lancar')}
                aoSincronizarPendentes={setQtdPendentes}
              />
            )}

            <div hidden={abaEfetiva !== 'lancar'}>
              <Lancar
                key={eu.id}
                authId={sessao.authId}
                eu={eu}
                pessoas={pessoas}
                aoConcluirLancamento={() => {
                  setSinalAtualizacao(v => v + 1)
                  void atualizarEmSegundoPlano(sessao.authId)
                  setAba(atual => (atual === 'lancar' ? 'despesas' : atual))
                }}
              />
            </div>

            {abaEfetiva === 'despesas' && (
              <Despesas
                authId={sessao.authId}
                eu={eu}
                pessoas={pessoas}
                versaoLista={sinalAtualizacao}
                aoSincronizarPendentes={setQtdPendentes}
              />
            )}

            {abaEfetiva === 'rateio' && (
              <Rateio
                sinalAtualizacao={sinalAtualizacao}
                aoSincronizarPendentes={setQtdPendentes}
              />
            )}

            {abaEfetiva === 'aprovar' && eu.admin && (
              <Aprovar
                eu={eu}
                pessoas={pessoas}
                sinalAtualizacao={sinalAtualizacao}
                aoSincronizarPendentes={setQtdPendentes}
              />
            )}
          </>
        )}
      </main>

      {!carregandoPerfil && !erroPerfil && eu && (
        <nav className="barra-inferior" aria-label="Navegação principal">
          <div
            className={`barra-inferior-interna ${eu.admin ? 'barra-inferior-cinco' : 'barra-inferior-quatro'}`}
          >
            <button
              type="button"
              className="botao-aba"
              aria-current={abaEfetiva === 'inicio' ? 'page' : undefined}
              onClick={() => irParaAba('inicio')}
            >
              Início
            </button>
            <button
              type="button"
              className="botao-aba"
              aria-current={abaEfetiva === 'lancar' ? 'page' : undefined}
              onClick={() => irParaAba('lancar')}
            >
              Lançar
            </button>
            <button
              type="button"
              className="botao-aba"
              aria-current={abaEfetiva === 'despesas' ? 'page' : undefined}
              onClick={() => irParaAba('despesas')}
            >
              Despesas
            </button>
            <button
              type="button"
              className="botao-aba"
              aria-current={abaEfetiva === 'rateio' ? 'page' : undefined}
              onClick={() => irParaAba('rateio')}
            >
              Rateio
            </button>
            {eu.admin && (
              <button
                type="button"
                className="botao-aba"
                aria-current={abaEfetiva === 'aprovar' ? 'page' : undefined}
                onClick={() => irParaAba('aprovar')}
              >
                <span>Aprovar</span>
                <span className="contador-aba">({qtdPendentes})</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </>
  )
}
