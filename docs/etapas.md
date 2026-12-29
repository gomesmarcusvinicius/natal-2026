# Registro das etapas

Cada etapa só entra aqui depois de revisada e testada pelo líder, sozinha e junto com as anteriores.

| Etapa | Entrega | Quem fez | Testes da etapa | Todos os testes | Situação | Versão |
|---|---|---|---|---|---|---|
| 1 | Cálculo do rateio | Codex | 14 de 14 | 14 de 14 | sólida, 23/12/2026 | `etapa-1` |
| 2 | Banco, acesso por pessoa e aprovação | Codex | 63 de 63 | 77 de 77 | aprovada em Postgres local, Supabase real conferido no essencial | sem versão até lá |
| 3 | Leitura de comprovantes e aviso de duplicidade | Codex | 34 de 34 | 111 de 111 | aprovada também com IA e Supabase reais | sem versão até lá |
| 4 | Telas de entrar, lançar e consultar | Antigravity | 26 de 26 | 146 de 146 | aprovada com Supabase simulado, falta celular real | sem versão até lá |
| 5 | Início, aprovação e rateio | Antigravity | 6 de 6 | 168 de 168 | aprovada; regras de aprovação conferidas no Supabase real, falta celular real | sem versão até lá |

## Etapa 1: cálculo do rateio
- **Verificação extra do líder:** 20.000 casos aleatórios, metade com 10 famílias, 23 pessoas e 16 pagantes. Em todos, as cotas somam o total, diferem em no máximo 1 centavo, os saldos somam zero e o acerto zera todas as famílias. Script avulso, fora do projeto.
- **Fragilidades conhecidas:** supõe identificadores sem repetição, o que o banco garante na etapa 2. O número de transferências é baixo, mas não necessariamente o menor possível.

## Etapa 2: banco, acesso por pessoa e aprovação
- **Verificação extra do líder:** 20 tentativas de burlar o banco com 4 identidades (forjar, apagar, assumir despesa alheia, virar administrador), nenhuma com efeito. Três regras quebradas de propósito, e os testes acusaram as três.
- **Devolvido ao Codex e corrigido:** limite de tamanho e tipo dos comprovantes; mensagens de erro do script de contas; aviso quando a conta existe e o código se perdeu.
- **Fragilidades conhecidas:** ainda não rodou no Supabase real (login, armazenamento e criação de contas são simulados nos testes). O autor pode trocar o arquivo de uma despesa pendente sem que o administrador seja avisado.

## Etapa 3: leitura de comprovantes e aviso de duplicidade
- **Verificação extra do líder:** função executada no Deno 2.9, com o SDK verdadeiro e servidores falsos no lugar do Supabase e do Claude. Login, permissão do arquivo, limite diário e IA na ordem certa.
- **Achado só nessa execução e corrigido:** o Deno recusa pacotes com menos de 24 h, então o SDK do Claude foi fixado em 1.23.0; o mapeamento de pacotes estava errado.
- **Devolvido ao Codex e corrigido:** valores como `R$ 45,90` e `50` voltavam vazios; descrição longa era descartada.
- **Fragilidades conhecidas:** a qualidade da leitura só será conhecida com comprovantes reais. Leitura que falha também conta no limite de 30 por dia.

## Tarefa 4b: participação só nas próprias despesas (muda as etapas 1 e 2)
- **Resultado:** etapa 1 com 20 de 20, etapa 2 com 66 de 66, etapas 1 a 3 juntas com 120 de 120.
- **Verificação extra do líder:** 20 mil casos aleatórios comparados com uma conta independente, 7.750 deles com a exceção.
- **Teste intermitente corrigido:** a data forjada às vezes era idêntica à verdadeira. Agora é sempre diferente; repetido 9 vezes sem falha, e falha quando a regra é removida.
- **Fragilidade conhecida:** a exceção segue quem lançou. Se outra pessoa lançar por ela, ela não entra na divisão.

## Teste com o Supabase e a IA reais (23/12/2026)
- **Conferido:** login, visitante sem acesso, autor não consegue se aprovar, comprovante privado, leitura completa.
- **Leitura:** 4 comprovantes reais, 2 vezes cada. Tipo, valor e data certos nas 8, entre 3 e 4 segundos. Pix sem categoria, como previsto; nota sem nome da loja visível ficou sem descrição.
- **Limite encontrado:** nota com itens circulados à mão é lida pelo total, e não pela soma dos circulados.
- **Aberto:** o cadastro público de contas ainda está ligado no Supabase. Conta sem vínculo não vê nada, mas o ideal é desligar.
- Dados do teste apagados.

## Etapa 4: telas de entrar, lançar e consultar despesas
- **Devolvido ao Antigravity e corrigido (6 falhas):** comprovante apagado ao trocar de aba no envio; despesa acusada de duplicar a si mesma após queda de rede; valor antigo gravado após correção; digitação perdida ao trocar de aba; arquivo novo apagado quando a resposta se perdia; link do comprovante vencido.
- Quatro dessas falhas foram provadas pelo líder antes da correção; os testes ficaram em `tests/etapa4/rede.spec.ts`.
- **Fragilidades conhecidas:** quedas de rede podem deixar arquivos sobrando no Supabase (inofensivo). Câmera, foto HEIC e abertura do comprovante não foram testadas em iPhone e Android reais.

## Tarefa 5b, parte da leitura: itens marcados, pagador do Pix e limite do administrador
- **Resultado:** etapa 3 com 49 de 49, etapas 1 a 3 juntas com 135 de 135. Publicado no Supabase real (migração 0003 e função).
- **Teste real:** os mesmos 4 comprovantes, 2 vezes cada, todos certos em 4 a 6 segundos. Nota com 2 itens circulados devolveu a soma deles. Pix devolveu quem enviou.
- **Fragilidades conhecidas:** só um exemplo real de nota circulada foi testado. O limite de 150 do administrador foi testado só em banco local.
- **Falta:** as telas usarem os campos novos, depois da etapa 5.

## Etapa 5: início, aprovação e rateio
- **Teste corrigido pelo líder:** o teste de toque duplo procurava o texto antigo do botão, que muda para "Aprovando...". O app estava certo.
- **Conferido no Supabase real:** aprovar uma versão antiga não decide nada; autor não aprova nem edita aprovada; recusar, corrigir, reenviar e aprovar funcionam; só o administrador muda o aluguel.
- **Fragilidades conhecidas:** o Antigravity encerrou sem relatório final; a verificação é toda do líder. Falta testar em celular real.
- **Defeito real corrigido pelo líder:** Sair sem internet mostrava a tela de entrada, mas a sessão continuava salva no aparelho. Agora ela é apagada primeiro. Teste H em `tests/etapa4/rede.spec.ts`.
- **Testes de tela intermitentes, causas eliminadas:** o defeito acima e o servidor de desenvolvimento, que recarregava a página quando o OneDrive tocava nos arquivos. Os testes agora usam o app montado. O commit `d199131` registrou o total antes da hora, com 2 falhas; vale este número.

## Tarefa 5b, parte das telas: avisos no lançamento
- **Feita pelo líder**, porque a cota do Antigravity acabou no meio da noite. Testes: 2 de 2; tudo junto: 170 de 170.
- Lançar mostra quem enviou o Pix, sem escolher a pessoa, e avisa quando o valor é só dos itens marcados.
- Aluguel de mesmo valor pago por pessoas diferentes não gera aviso de duplicidade. Mudar categoria ou pagador desfaz o aviso antigo.
- **Fragilidade conhecida:** a leitura real foi conferida na função; estes avisos foram testados só com o servidor simulado.

## Tarefa 5c: layout para celular e computador
- **Feita pelo líder**, no lugar do Antigravity, sem cota. Testes: 10 de 10; tudo junto: 180 de 180.
- Tema escuro com verde-limão. Até 1023 px, barra inferior com "+" central; a partir de 1024 px, menu lateral, detalhe ao lado da lista e rateio em tabela.
- **Medido nos testes em 320, 375, 768, 1023, 1024, 1280 e 1920 px:** rolagem lateral, texto cortado, contraste, tamanho de letra e alvos de toque. Fotos conferidas em 320, 375 e 1280 px.
- **Fragilidades conhecidas:** só testado no Edge; falta celular real e Safari. Soltar um arquivo fora da área de Lançar abre o arquivo no lugar do app. O autor do layout foi também o revisor: falta a revisão do Antigravity.

## Tarefa 5d: Painel, visões e perfis; nome Natal 2026
- **Feita pelo líder**, no lugar do Antigravity, sem cota. Testes: 7 de contas e 1 de tela novos; tudo junto: 188 de 188 (148 + 40).
- Painel com as visões Casa, Família e Individual. Os avatares crescem de 44 para 84 e 144 px; tocar em um abre o perfil da pessoa.
- **Contas conferidas:** a soma das parciais das pessoas dá zero e bate com o saldo de cada família.
- **Previsão:** aluguel total + outros gastos lançados + média diária desde 24/12 pelos dias que faltam. Antes de 24/12 não há média, só o que já se conhece.
- No celular, Aprovar saiu da barra e foi para o topo, para caber o Painel. Gastos por categoria saíram do Início e estão no Painel.
- **Fragilidades conhecidas:** no primeiro dia a média usa só um dia, incompleto, e pode oscilar muito. Despesas recusadas não entram no gasto. Falta celular real e revisão independente.

## Etapa 6: publicação (em andamento)
- Site no ar: https://gomesmarcusvinicius.github.io/natal-2026/ . Cada envio para `main` confere tipos, roda os testes de contas e publica sozinho.
- **Conferido no site real, com três contas fictícias já removidas:** entrar, código errado, ler nota (5,5 s), lançar, ver comprovante, aprovar, recusar, corrigir, reenviar, rateio, Painel e sessão mantida ao recarregar.
- **Segurança conferida:** visitante não lê nenhuma tabela nem abre comprovante; cadastro público desligado.
- **Falta:** criar os 17 acessos, lançar as parcelas do aluguel e testar em celular real.

## Tarefa 5e: revisão do Antigravity e correções
- O Antigravity voltou, revisou as telas feitas pelo líder e corrigiu 9 itens. O líder corrigiu o campo Código (letras duplicadas em teclados Android). Tudo junto: 199 de 199 (148 + 51).
- Mudou: comprovante abre dentro do app; administrador pode recusar despesa já aprovada; nomes sob os avatares; seta e data visíveis no iPhone; ações rápidas funcionam com formulário vazio; rolagem volta ao topo.
- **Encontrado pelo líder na conferência, com testes que falhavam:** depois de cancelar um rascunho, Tirar foto não abria; renovar a sessão jogava a tela para o topo. Os dois corrigidos.
- **Falta:** conferir em iPhone e Android reais.

## Tarefa 5f: aluguel fora do rateio, gráficos e tema claro
- Contas feitas pelo Codex, telas pelo Antigravity, revisão e correções do líder. Tudo junto: 222 de 222 (156 + 66).
- Aluguel saiu do rateio e tem quadro próprio por família: devido, pago, falta e quitou. Famílias sem pessoas não aparecem.
- Formulários marcam todos os campos com erro; três pontinhos durante a leitura; lista de despesas em 3 linhas, por data do comprovante; gráficos de linha, barras e rosca; tema claro, escuro ou do aparelho.
- **Testes antigos ajustados, só onde a regra pedida mudou:** saldos do Início e do Painel sem o aluguel; rótulos Aprovado e Recusado; medições de layout agora nos dois temas.
- **Encontrado pelo líder nas fotos:** datas do gráfico encostadas no celular, ícone de Outros quase invisível e gráfico que pulava ao toque. Corrigidos, com teste novo para as datas e o pulo.
- **Fragilidades conhecidas:** a leitura do comprovante foi testada só com servidor simulado nesta tarefa. Falta conferir animações e tema em iPhone e Android reais.

## Tarefa 5g: desenhos das pessoas no app
- Fotos escolhidas pelo dono, recortadas no computador e transformadas em desenho pelo ChatGPT (via Codex, só o recorte, sem nome). Estilo aprovado pelo dono antes de fazer os demais.
- As imagens ficam na área privada `avatares` do Supabase (migração 0004), com o identificador da pessoa como nome. **Nunca no repositório, que é público.** Só quem está vinculado à casa vê; pelo app ninguém envia, troca ou apaga.
- Avatar em círculo com borda da cor da família no topo, no Painel e no Perfil. Sem desenho, ou se a imagem falhar, aparecem as iniciais.
- Testes: 226 de 226 (157 + 69).
- **Fragilidade conhecida:** o link de cada imagem vale 24 horas; com o app aberto por mais tempo sem recarregar, podem voltar as iniciais até recarregar.

## Tarefa 5h: nome com fonte de Natal, Google Sans, conta do aluguel e botão Enviar
- "Natal 2026" usa o contorno das letras da Stardust Christmas (`src/natal-2026.svg`). A fonte é grátis só para uso pessoal, por isso **o arquivo da fonte não entra no repositório público**. A árvore substituiu a estrela.
- O resto do app usa Google Sans (licença aberta OFL), servida pelo próprio site.
- Início: aluguel da minha família em forma de subtração, com "Falta pagar", "Quitou" ou "Quitou, pago a mais".
- Botão Enviar: x vermelho enquanto houver campo com erro; check verde só depois que a despesa foi gravada, por 0,9 segundo antes de abrir Despesas.
- Testes: 232 de 232 (157 + 75).

## Tarefa 5i: mudar o código de acesso no Perfil
- Cada pessoa muda o próprio código em Perfil. O app confere o código atual antes de trocar. Regra: 8 a 32 letras e números misturados, sem o nome da pessoa. Maiúsculas e espaços não fazem diferença, como na entrada.
- Quem não mudar continua com o código recebido.
- Testes: 244 de 244 (167 + 77).
- **Fragilidades conhecidas:** a troca foi testada só no simulador, não com uma conta real. Quem esquecer o código novo depende do administrador do Supabase; o arquivo de códigos do dono deixa de valer para quem mudar.

## Tarefa 5j: telas abrem na hora
- Causa da lentidão: cada troca de tela descartava os dados e esperava a internet de novo; o servidor e o banco estavam rápidos.
- `src/dados.ts` guarda a última resposta de cada lista **só na memória** (some ao sair ou fechar). A tela abre com ela e se atualiza por trás; qualquer gravação de despesa ou do aluguel descarta a cópia guardada.
- Se a atualização falhar, a tela mostra os últimos dados com um aviso.
- Ao abrir o app, as listas são pedidas todas juntas, e não em fila.
- Medido com 0,7 s por resposta: abrir 1,47 s (perfil comum, antes) e 0,78 s (administrador, depois); trocar de tela de 0,72 s para 0,08 s.
- Testes: 247 de 247 (167 + 80).

## Tarefa 5k: itens das notas e categoria por item
- Cada compra guarda a lista de itens (produto, quantidade, unidade, valor de cada, total e categoria) na própria despesa, coluna `itens` (migração 0005). Permissões, aprovação e rateio não mudaram; o banco exige que os itens somem o valor da despesa. Aluguel não tem itens.
- **Sem comprovante, a pessoa digita item por item** e o app soma. Com comprovante, a leitura traz os itens para conferir. O campo "Categoria" da nota deu lugar a "Tipo de gasto" (Compras ou Aluguel).
- Se os itens lidos não fecham com a nota: o que falta vira o item "Diferença da nota"; o que sobra é repartido como desconto. A tela avisa nos dois casos.
- Despesas ganhou "Por nota | Por item". A lista por item junta compras iguais, com valor médio (total pago ÷ quantidade), sem aluguel e sem recusadas. O Painel soma as categorias por item.
- A leitura pode levar até 1 minuto (antes, 20 segundos), porque agora copia a nota inteira.
- Testes ajustados só onde a regra pedida mudou: formulário (categoria por item, valor do item), tempo da leitura e tamanho da resposta.
- Testes: 273 de 273 (190 + 83).
- **Fragilidades conhecidas:** a leitura dos itens foi testada só no simulador, não com uma nota real. O mesmo produto com nomes diferentes aparece em linhas separadas. A exigência de itens sem comprovante está no app, não no banco.

## Tarefa 5l: filtro de família em Despesas
- Vale para "Por nota" e "Por item" e soma com o filtro de situação. A família é a de **quem pagou**, como no rateio, e não a de quem lançou.
- Testes: 274 de 274 (190 + 84).

## Tarefa 5m: fechamento (interromper lançamentos, isenção do aluguel e relatório)
- **Interromper lançamentos:** botão do administrador em Aprovar. O banco recusa novas despesas dos outros (migração 0006); o administrador ainda lança, e quem já lançou ainda corrige o que está pendente ou recusado.
- **Isenção do aluguel:** a pessoa marcada divide todas as despesas e fica fora só do aluguel. Substitui, para ela, a regra "só das próprias despesas" da tarefa 4b. Na lista de contas, o valor "Próprias" deu lugar a "Despesas"; uma lista antiga é recusada em vez de desfazer a regra.
- **Relatório:** botão do administrador em Aprovar, com PDF pela impressão do navegador. Só entram despesas aprovadas; as pendentes aparecem como aviso.
- Testes: 284 de 284 (195 + 89).
- **Fragilidades conhecidas:** salvar em PDF não foi testado em celular de verdade. O "de acordo" é uma lista para assinar, não fica registrado no app.

## Tarefa 5n: aprovação das contas com assinatura eletrônica
- O administrador pede a aprovação em Aprovar, sem despesas pendentes; o pedido interrompe os lançamentos. Cada pagante vê um aviso no app, confere o relatório e aprova ou não (com motivo). O relatório mostra a resposta de cada um com data e hora do servidor.
- **No banco (migração 0007):** cada pessoa só responde por si; aprovação dada não muda; ninguém grava a tabela por fora. Mudança em conta aprovada, no aluguel ou nas pessoas cancela a rodada, e é preciso pedir de novo.
- O relatório deixou de mostrar "quem paga para quem". A tela Despesas passou a ir da data mais antiga à mais nova (dois testes que esperavam o contrário foram ajustados).
- Testes: 293 de 293 (202 + 91).
- **Fragilidade conhecida:** o aviso aparece dentro do app; não chega notificação com o app fechado.
