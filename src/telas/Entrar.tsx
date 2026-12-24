import { useState, type FormEvent } from 'react'
import { Icone, NomeDoApp } from '../Icone.tsx'
import { entrarComCodigo, type Sessao } from '../dados.ts'

type Props = {
  aoEntrar: (sessao: Sessao) => void
}

export function Entrar({ aoEntrar }: Props) {
  const [usuario, setUsuario] = useState('')
  const [codigo, setCodigo] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [erroRede, setErroRede] = useState(false)

  async function autenticar() {
    if (entrando) return
    setEntrando(true)
    setErro(null)
    setErroRede(false)
    try {
      const sessao = await entrarComCodigo(usuario, codigo)
      aoEntrar(sessao)
    } catch (falha) {
      const msg = falha instanceof Error ? falha.message : 'Não foi possível entrar.'
      setErro(msg)
      setErroRede(msg.includes('conectar'))
    } finally {
      setEntrando(false)
    }
  }

  function aoSubmeter(e: FormEvent) {
    e.preventDefault()
    void autenticar()
  }

  return (
    <main className="tela-entrar">
      <div className="cartao-destaque">
        <Icone nome="arvore" />
        <h1>
          <NomeDoApp />
        </h1>
        <p>Despesas da casa em Saquarema</p>
      </div>

      <section className="cartao" aria-labelledby="titulo-entrar">
        <h2 id="titulo-entrar" className="titulo-secao">
          Entrar na casa
        </h2>

        <form className="pilha" onSubmit={aoSubmeter} noValidate>
          <div className="campo">
            <label htmlFor="campo-usuario">Usuário</label>
            <input
              id="campo-usuario"
              type="text"
              value={usuario}
              onChange={e => setUsuario(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="username"
              disabled={entrando}
            />
          </div>

          <div className="campo">
            <label htmlFor="campo-codigo">Código</label>
            <input
              id="campo-codigo"
              type="text"
              className="campo-codigo"
              value={codigo}
              // Sem transformar aqui: teclados Android duplicam letras. dados.ts normaliza ao entrar.
              onChange={e => setCodigo(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="current-password"
              disabled={entrando}
            />
          </div>

          {erro && (
            <div role="alert" className="alerta-erro">
              {erro}
            </div>
          )}

          {erroRede && (
            <button
              type="button"
              className="botao botao-secundario"
              onClick={() => void autenticar()}
              disabled={entrando}
            >
              Tentar de novo
            </button>
          )}

          <button type="submit" className="botao botao-primario" disabled={entrando}>
            {entrando ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </section>
    </main>
  )
}
