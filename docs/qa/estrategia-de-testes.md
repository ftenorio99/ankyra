# Estratégia de testes

## Camadas

| Camada | Ferramenta | O que cobre | Quando roda |
|---|---|---|---|
| Unidade do núcleo | Vitest | Cada RN-xx, com os vetores de `docs/dominio/vetores-de-teste.md` | Toda alteração |
| Propriedade | fast-check | Invariantes das ordens e do sinal | Toda alteração |
| Referência | Vitest com fixtures | Série teórica igual à implementação de referência | Toda alteração no núcleo |
| Coleta de dados | Vitest com respostas gravadas | Leitura e validação de BCB, Anbima e Yahoo; respostas malformadas | Toda alteração |
| Contrato de API | Vitest | Esquemas de entrada e saída, erros, autenticação | Toda alteração |
| Ponta a ponta | Playwright | Fluxos do usuário em navegador | `smoke` em todo push; `critical` antes de concluir story de tela |
| Acessibilidade | axe no Playwright e teste de contraste dos tokens | WCAG AA nos dois temas | Com `critical` |
| Fontes reais | Script manual | As fontes externas ainda respondem no formato esperado | Semanal e antes de release |

## Regras

1. Todo RN-xx tem ao menos um teste cujo nome começa com o identificador (`RN-08: aporte vai só para quem está abaixo do alvo`).
2. Vetores e fixtures de referência não são alterados para acomodar código.
3. Testes do núcleo não usam rede, banco nem relógio.
4. Testes de coleta usam respostas gravadas em `packages/market-data/test/gravacoes/`; nenhuma chamada real na CI.
5. Testes de ponta a ponta usam banco isolado, com a carteira de exemplo e série da Selic fixa.

## Fluxos de ponta a ponta

| Modo | Fluxos |
|---|---|
| `smoke` | Login; abrir as seis telas; trocar o tema |
| `critical` | Informar posições → plano de aporte com V2 → concluir → Hoje mostra "Mês concluído"; rebalancear fora do calendário mostra aviso; alta simulada na tela Sinais mostra R$ 87.000; bloqueio por juros desatualizados; fechamento aparece no histórico |
| `responsive` | As seis telas em 360, 390, 768 e 1280 px, sem rolagem horizontal |

## Portão de uma story

- Critérios de aceitação marcados, cada um com evidência.
- `lint`, `typecheck`, `test` verdes; `e2e:smoke` verde se houver tela.
- Nenhum texto de interface fora de `linguagem-e-avisos.md`.
- Story com lista de arquivos e evidências preenchidas.

Evidências maiores (relatórios, capturas) ficam em `docs/qa/`, com o número da story no nome.
