# Registro das etapas

Cada etapa só entra aqui depois de revisada e testada pelo líder, sozinha e junto com as anteriores.

| Etapa | Entrega | Quem fez | Testes da etapa | Todos os testes | Situação | Versão |
|---|---|---|---|---|---|---|
| 1 | Cálculo do rateio | Codex | 14 de 14 | 14 de 14 | sólida, 23/12/2026 | `etapa-1` |

## Etapa 1: cálculo do rateio
- **Verificação extra do líder:** 20.000 casos aleatórios, metade com 10 famílias, 23 pessoas e 16 pagantes. Em todos, as cotas somam o total, diferem em no máximo 1 centavo, os saldos somam zero e o acerto zera todas as famílias. Script avulso, fora do projeto.
- **Fragilidades conhecidas:** supõe identificadores sem repetição, o que o banco garante na etapa 2. O número de transferências é baixo, mas não necessariamente o menor possível.
