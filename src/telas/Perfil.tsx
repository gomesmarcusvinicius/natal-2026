import { useEffect, useState } from 'react'
import { listarFamilias, type Pessoa } from '../dados.ts'
import { SeletorTema } from '../tema.ts'

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  // Só o primeiro nome: duas letras, para não haver vários avatares iguais.
  if (partes.length === 1) return partes[0]!.charAt(0).toUpperCase() + partes[0]!.charAt(1)
  return (partes[0]!.charAt(0) + partes[partes.length - 1]!.charAt(0)).toUpperCase()
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome
}

export function Avatar({ nome, grande = false }: { nome: string; grande?: boolean }) {
  return (
    <span className={grande ? 'avatar avatar-grande' : 'avatar'} aria-hidden="true">
      {iniciais(nome)}
    </span>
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
      <Avatar nome={eu.nome} grande />
      <h2 id="titulo-perfil" className="titulo-secao">
        {eu.nome}
      </h2>
      {familia && <p className="nota-simples">{familia}</p>}
      {eu.admin && <p className="nota-simples">Administração da casa</p>}
      <SeletorTema />
      <button type="button" className="botao botao-secundario" onClick={aoSair}>
        Sair
      </button>
    </section>
  )
}
