import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import {
  aoMudarSessao,
  contarPendentes,
  listarDespesas,
  listarFamilias,
  listarPessoas,
  obterFechamento,
  obterSessao,
  sairDaConta,
  type Fechamento,
  type Pessoa,
  type Sessao,
} from './dados.ts'
import { Icone, NomeDoApp } from './Icone.tsx'
import { SeletorTema } from './tema.ts'
import { Aprovar } from './telas/Aprovar.tsx'
import { Despesas } from './telas/Despesas.tsx'
import { Entrar } from './telas/Entrar.tsx'
import { Inicio } from './telas/Inicio.tsx'
import { Lancar, type AcoesLancar } from './telas/Lancar.tsx'
import { Perfil } from './telas/Perfil.tsx'
import { Avatar, ProvedorAvatares } from './avatares.tsx'
import { Painel } from './telas/Painel.tsx'
import { Rateio } from './telas/Rateio.tsx'
import { Relatorio } from './telas/Relatorio.tsx'

type Aba = 'inicio' | 'painel' | 'lancar' | 'despesas' | 'rateio' | 'aprovar' | 'perfil' | 'relatorio'

export function App() {
  const [verificandoSessao, setVerificandoSessao] = useState(true)
  const [sessao, setSessao] = useState<Sessao | null>(null)
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [carregandoPerfil, setCarregandoPerfil] = useState(false)
  const [erroPerfil, setErroPerfil] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('inicio')
  const [despesaInicialId, setDespesaInicialId] = useState<string | null>(null)
  const [sinalAtualizacao, setSinalAtualizacao] = useState(0)
  const [qtdPendentes, setQtdPendentes] = useState(0)
  const [fechamento, setFechamento] = useState<Fechamento>({
    lancamentosAbertos: true,
    aprovacaoPedidaEm: null,
    assinaturas: [],
  })
  const acoesLancarRef = useRef<AcoesLancar>(null)

  useEffect(() => {
    function bloquearArrasteForaDeLancar(e: globalThis.DragEvent) {
      const alvo = e.target instanceof Element ? e.target : null
      if (alvo?.closest('.area-soltar') && !alvo.closest('[hidden]')) return
      e.preventDefault()
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'none'
      }
    }
    window.addEventListener('dragover', bloquearArrasteForaDeLancar)
    window.addEventListener('drop', bloquearArrasteForaDeLancar)
    return () => {
      window.removeEventListener('dragover', bloquearArrasteForaDeLancar)
      window.removeEventListener('drop', bloquearArrasteForaDeLancar)
    }
  }, [])

  useEffect(() => {
    let ativo = true
    void obterSessao().then(atual => {
      if (!ativo) return
      setSessao(atual)
      setVerificandoSessao(false)
    })
    const cancelar = aoMudarSessao(nova => {
      if (!ativo) return
      // Renovar o acesso da mesma pessoa não pode recarregar nem rolar a tela.
      setSessao(atual => (atual?.authId === nova?.authId ? atual : nova))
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

  const atualizarFechamento = useCallback(async () => {
    // Se falhar, vale o último estado conhecido: o banco confere de novo em cada ação.
    await obterFechamento().then(setFechamento, () => {})
  }, [])

  const atualizarEmSegundoPlano = useCallback(async (authId: string) => {
    void atualizarFechamento()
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
  }, [atualizarFechamento])

  const carregarPerfil = useCallback(async (authId: string) => {
    setCarregandoPerfil(true)
    setErroPerfil(null)
    try {
      // Tudo junto: a tela Início abre com os dados prontos. Se um destes falhar, ela mesma avisa.
      const ignorar = () => {}
      const [lista] = await Promise.all([
        listarPessoas(),
        listarFamilias().catch(ignorar),
        listarDespesas().catch(ignorar),
        atualizarFechamento(),
      ])
      const pessoaAtual = lista.find(p => p.authId === authId)
      if (!pessoaAtual) {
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
  }, [atualizarFechamento])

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
    setDespesaInicialId(null)
    setAba(proxima)
    if (sessao) {
      void atualizarEmSegundoPlano(sessao.authId)
    }
  }

  function abrirDespesaDoInicio(id: string) {
    setDespesaInicialId(id)
    setAba('despesas')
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

  const eu = pessoas.find(p => p.authId === sessao?.authId) ?? null
  const abaEfetiva: Aba = (aba === 'aprovar' || (aba === 'relatorio' && !fechamento.aprovacaoPedidaEm)) && !eu?.admin ? 'inicio' : aba

  useLayoutEffect(() => {
    if (!verificandoSessao && sessao) {
      window.scrollTo(0, 0)
    }
  }, [abaEfetiva, verificandoSessao, sessao])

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

  const interrompido = !fechamento.lancamentosAbertos && !eu?.admin
  const minhaAssinatura = fechamento.assinaturas.find(a => a.pessoaId === eu?.id)
  const faltaResponder = fechamento.aprovacaoPedidaEm !== null && eu?.pagante && !minhaAssinatura
  const mostrarMenu = !carregandoPerfil && !erroPerfil && eu !== null

  function itemMenu(destino: Aba, rotulo: string, icone: ComponentProps<typeof Icone>['nome'], classe = '') {
    return (
      <button
        type="button"
        className={`item-menu ${classe}`}
        aria-current={abaEfetiva === destino ? 'page' : undefined}
        onClick={() => irParaAba(destino)}
      >
        <Icone nome={icone} />
        <span>{rotulo}</span>
        {destino === 'aprovar' &&
          (qtdPendentes > 0 ? (
            <span className="contador-menu">
              {qtdPendentes}
              <span className="sr-only"> pendentes</span>
            </span>
          ) : (
            <span className="sr-only"> 0 pendentes</span>
          ))}
      </button>
    )
  }

  function abrirAcaoRapida(acao: keyof AcoesLancar) {
    irParaAba('lancar')
    // Chamada direta, dentro do toque: o navegador só abre câmera e arquivos assim.
    acoesLancarRef.current?.[acao]()
  }

  return (
    <ProvedorAvatares pessoas={pessoas}>
      <div className={mostrarMenu ? 'app com-menu' : 'app'}>
        <header className="cabecalho">
          <h1 className="marca">
            <Icone nome="arvore" />
            <NomeDoApp />
          </h1>
          {mostrarMenu && eu.admin && itemMenu('aprovar', 'Aprovar', 'aprovar', 'item-topo')}
          {mostrarMenu ? (
            <button
              type="button"
              className="botao-avatar"
              aria-label="Abrir perfil"
              onClick={() => irParaAba('perfil')}
            >
              <Avatar pessoa={eu} />
            </button>
          ) : (
            <button type="button" className="botao-discreto" onClick={() => void aoSair()}>
              Sair
            </button>
          )}
        </header>

        {mostrarMenu && (
          <nav className="menu" aria-label="Navegação principal">
            <p className="marca so-largo">
              <Icone nome="arvore" />
              <NomeDoApp />
            </p>
            {itemMenu('inicio', 'Início', 'inicio')}
            {itemMenu('painel', 'Painel', 'painel')}
            {itemMenu('lancar', 'Lançar', 'mais', 'item-lancar')}
            {itemMenu('despesas', 'Despesas', 'despesas')}
            {itemMenu('rateio', 'Rateio', 'rateio')}
            {eu.admin && itemMenu('aprovar', 'Aprovar', 'aprovar', 'so-largo')}
            <SeletorTema classe="so-largo" />
            <div className="menu-pessoa so-largo">
              <Avatar pessoa={eu} />
              <span className="menu-nome">{eu.nome}</span>
              <button type="button" className="botao-discreto" onClick={() => void aoSair()}>
                Sair
              </button>
            </div>
          </nav>
        )}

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
              {faltaResponder && abaEfetiva !== 'relatorio' && (
                <div className="alerta-aviso pilha aviso-contas" role="status">
                  <span>As contas estão prontas. Confira o relatório e diga se aprova.</span>
                  <button
                    type="button"
                    className="botao botao-primario"
                    onClick={() => irParaAba('relatorio')}
                  >
                    Conferir e responder
                  </button>
                </div>
              )}

              {abaEfetiva === 'inicio' && (
                <Inicio
                  eu={eu}
                  interrompido={interrompido}
                  sinalAtualizacao={sinalAtualizacao}
                  aoAbrirAcao={abrirAcaoRapida}
                  aoVerDespesas={() => irParaAba('despesas')}
                  aoAbrirDespesa={abrirDespesaDoInicio}
                  aoSincronizarPendentes={setQtdPendentes}
                />
              )}

              {abaEfetiva === 'painel' && (
                <Painel
                  eu={eu}
                  sinalAtualizacao={sinalAtualizacao}
                  aoSincronizarPendentes={setQtdPendentes}
                />
              )}

              <div hidden={abaEfetiva !== 'lancar'}>
                <Lancar
                  key={eu.id}
                  acoes={acoesLancarRef}
                  authId={sessao.authId}
                  eu={eu}
                  pessoas={pessoas}
                  interrompido={interrompido}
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
                  despesaInicialId={despesaInicialId}
                  aoConsumirDespesaInicial={() => setDespesaInicialId(null)}
                  aoSincronizarPendentes={setQtdPendentes}
                />
              )}

              {abaEfetiva === 'rateio' && (
                <Rateio
                  sinalAtualizacao={sinalAtualizacao}
                  aoSincronizarPendentes={setQtdPendentes}
                />
              )}

              {abaEfetiva === 'perfil' && <Perfil eu={eu} aoSair={() => void aoSair()} />}

              {abaEfetiva === 'aprovar' && eu.admin && (
                <Aprovar
                  eu={eu}
                  pessoas={pessoas}
                  sinalAtualizacao={sinalAtualizacao}
                  fechamento={fechamento}
                  aoMudarFechamento={atualizarFechamento}
                  aoGerarRelatorio={() => irParaAba('relatorio')}
                  aoSincronizarPendentes={setQtdPendentes}
                />
              )}

              {abaEfetiva === 'relatorio' && (
                <Relatorio
                  eu={eu}
                  fechamento={fechamento}
                  aoResponder={atualizarFechamento}
                  sinalAtualizacao={sinalAtualizacao}
                  aoSincronizarPendentes={setQtdPendentes}
                  aoVoltar={() => irParaAba(eu.admin ? 'aprovar' : 'inicio')}
                />
              )}
            </>
          )}
        </main>
      </div>
    </ProvedorAvatares>
  )
}
