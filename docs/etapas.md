# Registro das etapas

Cada etapa só entra aqui depois de revisada e testada pelo líder, sozinha e junto com as anteriores.

| Etapa | Entrega | Quem fez | Testes da etapa | Todos os testes | Situação | Versão |
|---|---|---|---|---|---|---|
| 1 | Cálculo do rateio | Codex | 14 de 14 | 14 de 14 | sólida, 23/12/2026 | `etapa-1` |
| 2 | Banco, acesso por pessoa e aprovação | Codex | 63 de 63 | 77 de 77 | aprovada em Postgres local, falta o Supabase real | sem versão até lá |

## Etapa 1: cálculo do rateio
- **Verificação extra do líder:** 20.000 casos aleatórios, metade com 10 famílias, 23 pessoas e 16 pagantes. Em todos, as cotas somam o total, diferem em no máximo 1 centavo, os saldos somam zero e o acerto zera todas as famílias. Script avulso, fora do projeto.
- **Fragilidades conhecidas:** supõe identificadores sem repetição, o que o banco garante na etapa 2. O número de transferências é baixo, mas não necessariamente o menor possível.

## Etapa 2: banco, acesso por pessoa e aprovação
- **Verificação extra do líder:** 20 tentativas de burlar o banco com 4 identidades (forjar, apagar, assumir despesa alheia, virar administrador), nenhuma com efeito. Três regras quebradas de propósito, e os testes acusaram as três.
- **Devolvido ao Codex e corrigido:** limite de tamanho e tipo dos comprovantes; mensagens de erro do script de contas; aviso quando a conta existe e o código se perdeu.
- **Fragilidades conhecidas:** ainda não rodou no Supabase real (login, armazenamento e criação de contas são simulados nos testes). O autor pode trocar o arquivo de uma despesa pendente sem que o administrador seja avisado.
