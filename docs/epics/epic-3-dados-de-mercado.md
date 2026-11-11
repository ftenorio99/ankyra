# EPIC-3: Dados de mercado

**Estado:** rascunho de stories · **Fase:** MVP · **Depende de:** 1.2, 2.1

## Objetivo
Manter atualizadas, sem intervenção, as séries de que o app precisa, começando pela única crítica: a meta Selic.

## Escopo
Clientes em `packages/market-data` conforme `docs/arquitetura/fontes-de-dados.md`; tabelas de séries e de frescor; jobs e `/api/saude`.

## Critérios de sucesso
- A série da Selic no banco coincide com a do Banco Central; mudança é detectada no dia.
- Falha de qualquer fonte não gera erro para o usuário; a data do dado aparece.
- Respostas inválidas são rejeitadas por esquema e registradas sem dado pessoal.

## Stories
| ID | Story | Critério principal |
|---|---|---|
| 3.1 | Cliente SGS e série da Selic com carga inicial desde 2010 | Consultas divididas em intervalos de até 10 anos; upsert idempotente |
| 3.2 | Job diário da Selic, frescor e `/api/saude` | Tabela `atualizacoes` preenchida; bloqueio "juros desatualizados" verificável |
| 3.3 | Focus: expectativas da Selic | Próxima reunião e oitava à frente da pesquisa mais recente |
| 3.4 | Calendário do Copom | `config/copom.json` validado, com 2027; função "próxima reunião" |
| 3.5 | Retornos mensais: CDI, Anbima, Ibovespa, VT, PTAX | Mês fechado gravado por classe; coincide com a fixture histórica |
| 3.6 | Semente histórica desde 2012 | Carga única a partir dos arquivos de referência |
