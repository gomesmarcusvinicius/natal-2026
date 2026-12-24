import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { criarUrlComprovante } from '../dados.ts'
import { Icone } from '../Icone.tsx'

type Props = {
  caminho: string
  aoFechar: () => void
}

const RENOVACAO_PDF_MS = 45_000

export function Comprovante({ caminho, aoFechar }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const ehPdf = caminho.toLowerCase().endsWith('.pdf')

  const [url, setUrl] = useState<string | null>(null)
  const [carregandoUrl, setCarregandoUrl] = useState(true)
  const [imagemPronta, setImagemPronta] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [tamanhoReal, setTamanhoReal] = useState(false)
  const [tentativa, setTentativa] = useState(0)

  useLayoutEffect(() => {
    const el = dialogRef.current
    if (el && !el.open) {
      el.showModal()
    }
    return () => {
      if (el?.open) {
        el.close()
      }
    }
  }, [])

  useEffect(() => {
    let ativo = true
    setCarregandoUrl(true)
    setErro(null)
    setUrl(null)
    setImagemPronta(false)
    setTamanhoReal(false)

    void criarUrlComprovante(caminho)
      .then(novaUrl => {
        if (!ativo) return
        setUrl(novaUrl)
        setCarregandoUrl(false)
      })
      .catch(falha => {
        if (!ativo) return
        setErro(
          falha instanceof Error ? falha.message : 'Não foi possível carregar o comprovante.',
        )
        setCarregandoUrl(false)
      })

    return () => {
      ativo = false
    }
  }, [caminho, tentativa])

  useEffect(() => {
    if (!ehPdf || !url || erro) return
    let ativo = true
    const timer = setInterval(() => {
      void criarUrlComprovante(caminho)
        .then(novaUrl => {
          if (!ativo) return
          setUrl(novaUrl)
        })
        .catch(falha => {
          if (!ativo) return
          setUrl(null)
          setErro(
            falha instanceof Error ? falha.message : 'Não foi possível renovar o link do PDF.',
          )
        })
    }, RENOVACAO_PDF_MS)

    return () => {
      ativo = false
      clearInterval(timer)
    }
  }, [ehPdf, Boolean(url), Boolean(erro), caminho])

  function tentarNovamente() {
    setErro(null)
    setUrl(null)
    setImagemPronta(false)
    setCarregandoUrl(true)
    setTentativa(v => v + 1)
  }

  const mostrandoCarregando = carregandoUrl || (!ehPdf && Boolean(url) && !imagemPronta && !erro)

  return (
    <dialog
      ref={dialogRef}
      className="dialogo-comprovante"
      aria-labelledby="titulo-dialogo-comprovante"
      onCancel={e => {
        e.preventDefault()
        aoFechar()
      }}
      onClose={aoFechar}
    >
      <div className="comprovante-topo">
        <h2 id="titulo-dialogo-comprovante" className="titulo-secao">
          Comprovante
        </h2>
        <button type="button" className="botao-discreto" onClick={aoFechar}>
          <Icone nome="fechar" />
          Fechar
        </button>
      </div>

      <div className="comprovante-corpo">
        {mostrandoCarregando && (
          <div className="caixa-estado" role="status">
            <p>Carregando comprovante...</p>
          </div>
        )}

        {erro && (
          <div className="caixa-estado">
            <div role="alert" className="alerta-erro">
              {erro}
            </div>
            <button
              type="button"
              className="botao botao-primario"
              onClick={tentarNovamente}
            >
              <Icone nome="atualizar" />
              Tentar de novo
            </button>
          </div>
        )}

        {!erro && url && ehPdf && (
          <div className="caixa-estado">
            <p>O comprovante desta despesa está em PDF.</p>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="botao botao-primario"
            >
              <Icone nome="arquivo" />
              Abrir PDF
            </a>
          </div>
        )}

        {!erro && url && !ehPdf && (
          <button
            type="button"
            className={[
              'comprovante-foto-botao',
              tamanhoReal ? 'comprovante-foto-real' : '',
              !imagemPronta ? 'comprovante-foto-carregando' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={tamanhoReal}
            aria-label={tamanhoReal ? 'Ajustar foto à tela' : 'Ver foto em tamanho real'}
            onClick={() => setTamanhoReal(v => !v)}
          >
            <img
              src={url}
              alt="Comprovante da despesa"
              className={tamanhoReal ? 'comprovante-img-real' : 'comprovante-img-ajustada'}
              onLoad={() => setImagemPronta(true)}
              onError={() => {
                setUrl(null)
                setImagemPronta(false)
                setErro('Não foi possível carregar a imagem do comprovante.')
              }}
            />
          </button>
        )}
      </div>
    </dialog>
  )
}
