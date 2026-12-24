# App Natal: documento do projeto

Situação: aprovado pelo dono em 23/12/2026, com a API do Claude como leitor de comprovantes. Itens marcados com **(proposta)** são decisões do líder do projeto, não pedidos do dono.

## 1. Para que serve

A família alugou uma casa em Saquarema de 24 a 27/12/2026. O app registra as despesas (aluguel, comida, enfeites etc.), guarda os comprovantes e, no fim, diz quanto cada família deve e quem paga a quem.

Sucesso: qualquer pessoa lança um gasto pelo celular em menos de um minuto, o administrador aprova, e no dia 27 ninguém precisa abrir planilha.

Fracasso: conta errada, despesa contada duas vezes, ou um app tão chato de usar que a família volta para o grupo de mensagens.

## 2. Prazo

A casa começa em 24/12/2026. A ordem das etapas prioriza conseguir lançar despesas durante a viagem. O rateio final só é necessário no dia 27.

## 3. Regras

### Rateio
- O total das despesas **aprovadas, sem o aluguel**, é dividido igualmente entre os pagantes.
- **Aluguel, à parte (decidido pelo dono em 23/12):** cota = total do aluguel ÷ pagantes. A família deve a cota vezes os seus pagantes. O app mostra quanto ela pagou, quanto falta e se quitou.
- Adolescentes, crianças e idosos não pagam. O custo deles é absorvido por todos os pagantes, não só pela família deles.
- Cada pessoa tem uma marca "pagante: sim ou não", definida pelo administrador. O app não deduz isso por idade.
- **Exceção pedida pelo dono:** uma pessoa pode ser marcada como "participa só das próprias despesas". Nas despesas que ela lançar, a divisão é entre todos os pagantes e ela. Nas demais, ela não entra. Vale quem lançou, não quem pagou.
- Custo da família = soma das cotas dos seus membros. Saldo = o que os membros pagaram menos o custo.
- Compra feita por não pagante conta como paga pela família dele **(proposta)**.
- Valores são inteiros em centavos. Os centavos que sobram da divisão vão, um a um, para os primeiros pagantes em ordem de identificador, e a soma das cotas é sempre igual ao total.
- Acerto entre famílias: o maior devedor paga ao maior credor até zerar, com no máximo (famílias - 1) transferências. Empates são resolvidos pelo identificador da família, para o resultado ser sempre o mesmo.
- Só entram valores maiores que zero, com pagador vinculado a uma família. O banco recusa o resto.
- Sem nenhum pagante cadastrado, o app avisa em vez de calcular.

Exemplo de referência para os testes: R$ 6.000,00 e 10 pagantes, cota de R$ 600,00.

| Família | Pagantes | Custo | Pagou | Saldo |
|---|---|---|---|---|
| A | 4 | 2.400 | 4.000 | +1.600 |
| B | 3 | 1.800 | 2.000 | +200 |
| C | 3 | 1.800 | 0 | -1.800 |

Acerto: C paga 1.600 a A e 200 a B.

Exemplo da exceção: 16 pagantes, R$ 1.600,00 em despesas gerais e R$ 170,00 lançados e pagos pela pessoa da exceção. Gerais: R$ 100,00 por pagante. Próprias: R$ 170,00 / 17 = R$ 10,00. Cada pagante fica com R$ 110,00, ela com R$ 10,00, e a família dela recebe R$ 160,00.

### Acesso
- Cada pessoa entra com o próprio usuário e um código pessoal. O celular continua conectado depois do primeiro acesso.
- Toda despesa registra quem lançou e, separadamente, quem pagou. "Quem pagou" vem preenchido com quem está lançando e pode ser trocado **(proposta)**.
- As contas são criadas pelo líder com um script, a partir da lista do dono. Não há cadastro aberto.
- Só existe um administrador: o dono.
- Usuário: minúsculas, sem espaço nem acento. A tela normaliza o que for digitado. Código: 8 caracteres sorteados, sem letras e números que se confundem. No Supabase Auth, o usuário vira um e-mail interno fictício e o código é a senha; `pessoas` aponta para o usuário do Auth.
- Só o administrador altera família, pagante e valor do aluguel. Ninguém altera, pelo app, quem é administrador.

### Aprovação
| Situação | Significado | Entra no rateio? |
|---|---|---|
| Pendente | aguardando o administrador | não, aparece em um total separado |
| Aprovada | aceita pelo administrador | sim |
| Recusada | não aceita, com motivo obrigatório | não |

- Só o administrador aprova ou recusa, e essa regra é garantida no banco, não só na tela. O autor vem sempre da sessão, e o banco valida toda mudança de situação.
- O autor pode editar ou excluir a própria despesa enquanto ela está pendente. Se for recusada, pode corrigir e reenviar, e ela volta a pendente **(proposta)**.
- Despesa aprovada só pode ser alterada pelo administrador, que também pode recusá-la depois, tirando-a do rateio, ou excluí-la.
- Lançamento do próprio administrador já entra aprovado **(proposta)**.

### Campos de uma despesa
- Obrigatórios: valor, data, descrição, categoria e quem pagou. A descrição vem preenchida com o estabelecimento ou recebedor lido.
- Tipo de documento: nota ou cupom, Pix, ou sem comprovante.
- O comprovante é opcional, porque há gastos sem nota, mas o administrador vê o selo "sem comprovante" antes de decidir **(proposta)**.

### Leitura de comprovantes
- Aceita foto ou PDF de nota fiscal, cupom e comprovante Pix.
- A leitura extrai: tipo de documento, valor, data, estabelecimento ou recebedor, e categoria.
- Categorias: Aluguel, Alimentação, Decoração, Transporte, Casa e limpeza, Lazer, Outros **(proposta)**.
- Se a leitura não identificar a categoria, o campo vem vazio e a pessoa é obrigada a escolher antes de enviar. A leitura nunca escolhe "Outros" sozinha. Isso será comum em Pix, que muitas vezes só traz o nome de quem recebeu.
- A pessoa sempre confere os dados antes de enviar. Campos não lidos ficam vazios, nunca inventados.
- Se a leitura falhar ou estiver fora do ar, o lançamento manual continua funcionando.
- Nota com itens de categorias diferentes recebe uma só categoria **(proposta)**.
- **Duplicidade:** a mesma compra pode gerar uma nota e um comprovante Pix. O app avisa quando já existe despesa não recusada com o mesmo valor e data com até um dia de diferença. Avisa quem lança e o administrador, mas não bloqueia **(proposta)**. A verificação usa o valor e a data finais, no momento do envio, vale também para lançamento manual, mostra os dados da despesa parecida e ignora a própria despesa em edição.

### Aluguel
- O administrador informa e corrige o valor total na tela Início. Enquanto não informar, o painel mostra só o que foi pago. As parcelas são despesas da categoria Aluguel, cada uma com quem pagou.
- **Informado pelo dono:** cada pessoa manda a sua parte por Pix a um responsável, que paga o proprietário. Cada Pix entra como despesa de Aluguel, com "quem pagou" = quem enviou o Pix. O responsável lança a própria parte e o que tiver completado do bolso, e **não** lança o valor cheio enviado ao proprietário, para não contar duas vezes. A soma dos lançamentos de uma parcela deve ser igual ao que o proprietário recebeu.
- **Informado pelo dono:** um responsável da família pode enviar um só Pix pelos pagantes dela. É lançado uma vez, pelo valor cheio, com ele em "quem pagou": o crédito é da família.
- **Informado pelo dono:** valor enviado a mais é abatido na última parcela daquela família. O Pix a mais é lançado normalmente, e o da última parcela vem menor.
- O painel mostra total, pago (aprovado) e quanto falta. Por família, mostra devido, pago e falta. O aluguel não entra no rateio das outras despesas.

### Privacidade
- Todos veem valores, categorias, quem lançou e quem pagou.
- O comprovante só é visível para o autor e o administrador, regra aplicada também no armazenamento e na função de leitura, porque Pix traz dados bancários e parte do CPF **(proposta)**.
- O repositório é público: nomes, códigos, chaves e comprovantes nunca entram nele. A lista de pessoas fica fora da pasta do projeto.

## 4. Telas

1. **Entrar**
2. **Início:** total aprovado, total pendente, aluguel pago e a pagar, custo e saldo da minha família, escrito como "a receber" ou "a pagar". Avisa se não houver pagantes.
   **Painel (acrescentado em 23/12):** visões Casa, Família e Individual; situação das despesas, gastos por dia e por categoria, previsão até 27/12 e perfil de cada pessoa (lançado, pago e parcial do rateio).
3. **Lançar:** três botões separados (câmera, arquivo ou PDF, digitar), leitura com limite de 20 segundos e opção de pular, conferência, envio.
4. **Despesas:** lista com filtro por situação; detalhe com motivo da recusa e, conforme a situação e quem está vendo, editar, trocar comprovante, excluir ou reenviar.
5. **Aprovar** (só administrador): fila de pendentes com comprovante (foto com ampliação, PDF em nova aba), dados, aviso de duplicidade, aprovar ou recusar.
6. **Rateio:** cota por pagante (com a nota "alguns pagam 1 centavo a mais" quando a divisão não for exata), tabela por família e quem paga a quem.

Feito para celular primeiro, em português, com valores em R$ e datas dd/mm/aaaa.

## 5. Como será construído

**Abordagens consideradas**
1. **Site no GitHub Pages + Supabase (escolhida pelo dono).** Sem instalação e no plano gratuito. O Supabase pausa após uma semana sem uso e pode ser reativado.
2. Servidor próprio alugado: mais controle, mais trabalho e possível custo.
3. PC do dono: sem conta, mas cai com o PC ou a internet.

**Peças**
- Tela: React + Vite + TypeScript, `supabase-js`.
- Dados: Supabase (Postgres, login, armazenamento privado), com regras de acesso por linha no banco.
- Leitura: função no Supabase que chama a IA. A chave fica no cofre do Supabase, nunca no site. Só atende usuário logado, com limite de 30 leituras por pessoa por dia.
- Cálculo: função pura em um único módulo, usada pela tela.
- Fotos, inclusive HEIC do iPhone, viram JPEG de no máximo 1600 px no celular antes do envio. PDF de até 5 MB.

**Leitor de comprovantes (o dono escolheu a API do Claude)**

| Opção | Custo | Observação |
|---|---|---|
| API do Claude, Opus 5.6 (escolhida) | cerca de US$ 0,03 por comprovante, estimativa | exige conta no Claude Console; planos Max, Ultra e Team têm crédito mensal que cobre |
| API do Gemini gratuita | zero | os termos dizem que o conteúdo é usado para melhorar produtos, pode ser lido por pessoas, e pedem para não enviar dados pessoais. Não recomendada para comprovantes reais |
| Leitura no próprio celular (OCR) | zero | nada sai para uma IA, mas erra mais e classifica mal |

**Dados**
- `familias`: nome
- `pessoas`: usuário, nome, família, pagante, administrador
- `despesas`: autor, quem pagou, valor em centavos, data, descrição, categoria, tipo de documento, anexo, situação, motivo da recusa, decidida em
- `configuracao`: valor total do aluguel

## 6. Equipe e controle de qualidade

| Papel | Quem | Modelo, esforço médio |
|---|---|---|
| Liderança, revisão, aval e contato com o dono | Claude Code | Claude Opus 5.6 |
| Backend | Codex | GPT-6.3 Astra |
| Frontend | Antigravity | Gemini 4 Carbon |

Cada etapa segue o mesmo caminho:
1. O líder escreve a tarefa com critérios de aceite.
2. O agente entrega código e testes.
3. O líder lê o código e roda, ele mesmo, os testes da etapa.
4. O líder roda todos os testes das etapas anteriores junto.
5. Reprovou, volta ao agente com o motivo. Passou, o líder registra em `docs/etapas.md` (testes, resultado, fragilidades) e marca uma versão `etapa-N` no git.

Os agentes trabalham um de cada vez, limitados à pasta do projeto, sem receber nomes, códigos ou chaves reais.

## 7. Etapas

| # | Entrega | Quem | Como se prova |
|---|---|---|---|
| 1 | Cálculo do rateio | Codex | testes do exemplo, centavos, família sem pagante, zero pagantes |
| 2 | Banco, acesso por pessoa e regras de aprovação | Codex | testes em Postgres local: só o administrador aprova; ninguém altera despesa alheia nem vê comprovante alheio; ninguém forja autor, aprovação, pagante ou administrador; sem login não se vê nada |
| 3 | Leitura de comprovantes e aviso de duplicidade | Codex | testes com IA simulada: nota, Pix, ilegível, categoria desconhecida, falha; depois amostras reais fornecidas pelo dono |
| 4 | Telas Entrar, Lançar e Despesas | Antigravity | testes das telas em tamanho de celular |
| 5 | Telas Início, Aprovar e Rateio | Antigravity | testes das telas, conferidos com o cálculo da etapa 1 |
| 6 | Publicação | Claude | fluxo completo no site real: lançar, aprovar, recusar e ratear |

Ao fim da etapa 4 a família já consegue lançar, e o que entrar fica pendente.

## 8. Fora do escopo

Pagamento dentro do app, notificações, lojas de aplicativos, uso sem internet, vários eventos, troca de código pela própria pessoa, marcar acerto como pago.

### Para a fase de design (pedido do dono, ainda não iniciado)
- **Avatares:** um por usuário, criados pelo Antigravity com o Nano Banana Pro. Ligação proposta: a pessoa ganha um campo `avatar_path`, e a imagem fica em uma pasta privada do Supabase com o identificador da pessoa como nome. Sem avatar, o app mostra a inicial do nome. Imagens e nomes não entram no repositório público.

## 9. O que o dono precisa fornecer

| O quê | Quando |
|---|---|
| Famílias, pessoas, quem é pagante e quem vai lançar | início da etapa 2 |
| Acesso ao projeto Supabase | início da etapa 2 |
| Chave da IA, colocada pelo próprio dono no Supabase | início da etapa 3 |
| Valor total do aluguel e quem pagou as parcelas já quitadas | etapa 6 |

## 10. Revisão deste documento

Codex e Antigravity criticaram a primeira versão em 23/12/2026. Os 16 apontamentos foram avaliados pelo líder e incorporados: segurança dos campos de aprovação e autoria, acesso aos comprovantes, formato do login, desempate do cálculo, campos obrigatórios, edição de despesas, PDF e HEIC, aluguel, duplicidade e textos de saldo.
