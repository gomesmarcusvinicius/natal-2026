import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Avatar } from '../avatares.tsx'
import { listarFamilias, trocarCodigo, type Pessoa } from '../dados.ts'
import { Icone } from '../Icone.tsx'
import { SeletorTema } from '../tema.ts'
import { erroCodigoNovo, normalizarCodigo, REGRA_CODIGO } from '../usuario.ts'

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome
}

const CAMPOS_CODIGO = [
  { id: 'atual', rotulo: 'Código atual', autoComplete: 'current-password' },
  { id: 'novo', rotulo: 'Novo código', autoComplete: 'new-password' },
  { id: 'repetido', rotulo: 'Repita o novo código', autoComplete: 'new-password' },
] as const
type CampoCodigo = (typeof CAMPOS_CODIGO)[number]['id']
const VAZIO: Record<CampoCodigo, string> = { atual: '', novo: '', repetido: '' }

function MudarCodigo({ nome }: { nome: string }) {
  const [aberto, setAberto] = useState(false)
  const [valores, setValores] = useState(VAZIO)
  const [erros, setErros] = useState<Partial<Record<CampoCodigo, string>>>({})
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [mudou, setMudou] = useState(false)
  const salvandoRef = useRef(false)

  function fechar() {
    setAberto(false)
    setValores(VAZIO)
    setErros({})
    setErroGeral(null)
  }

  async function aoSubmeter(e: FormEvent) {
    e.preventDefault()
    if (salvandoRef.current) return
    setErroGeral(null)
    const novos: typeof erros = {}
    if (!normalizarCodigo(valores.atual)) novos.atual = 'Informe o código atual.'
    const erroNovo = erroCodigoNovo(valores.novo, nome)
    if (erroNovo) novos.novo = erroNovo
    else if (normalizarCodigo(valores.novo) === normalizarCodigo(valores.atual)) {
      novos.novo = 'O novo código é igual ao atual.'
    }
    if (normalizarCodigo(valores.repetido) !== normalizarCodigo(valores.novo)) {
      novos.repetido = 'Os dois códigos novos não são iguais.'
    }
    setErros(novos)
    const primeiro = CAMPOS_CODIGO.find(c => novos[c.id])
    if (primeiro) {
      document.getElementById(`campo-codigo-${primeiro.id}`)?.focus()
      return
    }

    salvandoRef.current = true
    setSalvando(true)
    try {
      await trocarCodigo(valores.atual, valores.novo)
      fechar()
      setMudou(true)
    } catch (falha) {
      setErroGeral(falha instanceof Error ? falha.message : 'Não foi possível mudar o código.')
    } finally {
      salvandoRef.current = false
      setSalvando(false)
    }
  }

  return (
    <>
      {mudou && (
        <p role="status" className="codigo-mudou">
          Código alterado. Use o novo na próxima vez que entrar.
        </p>
      )}
      {!aberto ? (
        <button
          type="button"
          className="botao botao-secundario"
          onClick={() => {
            setMudou(false)
            setAberto(true)
          }}
        >
          <Icone nome="digitar" />
          Mudar código de acesso
        </button>
      ) : (
        <form
          className="pilha form-codigo"
          aria-label="Mudar código de acesso"
          onSubmit={e => void aoSubmeter(e)}
          noValidate
        >
          {CAMPOS_CODIGO.map(({ id, rotulo, autoComplete }) => (
            <div key={id} className="campo">
              <label htmlFor={`campo-codigo-${id}`}>{rotulo}</label>
              <input
                id={`campo-codigo-${id}`}
                type="text"
                className="campo-codigo"
                value={valores[id]}
                onChange={e => setValores(v => ({ ...v, [id]: e.target.value }))}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoComplete={autoComplete}
                disabled={salvando}
                aria-invalid={erros[id] ? 'true' : undefined}
                aria-describedby={
                  erros[id] ? `erro-codigo-${id}` : id === 'novo' ? 'regra-codigo' : undefined
                }
              />
              {erros[id] ? (
                <span id={`erro-codigo-${id}`} className="erro-campo">
                  {erros[id]}
                </span>
              ) : (
                id === 'novo' && (
                  <span id="regra-codigo" className="nota-simples">
                    {REGRA_CODIGO}
                  </span>
                )
              )}
            </div>
          ))}
          {erroGeral && (
            <div role="alert" className="alerta-erro">
              {erroGeral}
            </div>
          )}
          <div className="pilha-botoes">
            <button type="submit" className="botao botao-primario" disabled={salvando}>
              {salvando ? 'Salvando...' : 'Salvar novo código'}
            </button>
            <button
              type="button"
              className="botao botao-secundario"
              onClick={fechar}
              disabled={salvando}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </>
  )
}

export function Perfil({ eu, aoSair }: { eu: Pessoa; aoSair: () => void }) {
  const [familia, setFamilia] = useState<string | null>(null)

  useEffect(() => {
    let ativo = true
    // Sem o nome da família a tela continua útil: a pessoa ainda pode sair.
    void listarFamilias()
      .then(lista => {
        if (ativo) setFamilia(lista.find(f => f.id === eu.familiaId)?.nome ?? null)
      })
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [eu.familiaId])

  return (
    <section className="cartao pilha perfil" aria-labelledby="titulo-perfil">
      <Avatar pessoa={eu} grande />
      <h2 id="titulo-perfil" className="titulo-secao">
        {eu.nome}
      </h2>
      {familia && <p className="nota-simples">{familia}</p>}
      {eu.admin && <p className="nota-simples">Administração da casa</p>}
      <SeletorTema />
      <MudarCodigo nome={eu.nome} />
      <button type="button" className="botao botao-secundario" onClick={aoSair}>
        Sair
      </button>
    </section>
  )
}
