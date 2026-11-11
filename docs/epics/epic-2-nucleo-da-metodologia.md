# EPIC-2: Núcleo da metodologia

**Estado:** pronto para iniciar (pode correr em paralelo ao Épico 1 depois da story 1.1) · **Fase:** MVP

## Objetivo
Implementar em `packages/core` todas as regras necessárias para gerar o plano do mês, com 100% dos vetores de teste reproduzidos.

## Escopo
Regras RN-01 a RN-14, RN-16, RN-18, RN-21 a RN-25. Funções puras, sem rede nem banco.

## Fora de escopo
Coleta de dados (Épico 3); telas (Épico 4); RN-15, RN-17 e RN-19 dinâmico (épicos posteriores).

## Critérios de sucesso
- Vetores V1 a V6, S1 a S9 e T1 a T6 passam.
- Testes por propriedade: soma das ordens igual ao aporte; nenhuma venda em mês de aporte.
- A cota teórica coincide com a fixture de referência (1e-9).
- O pacote não importa nada fora de si mesmo e da biblioteca padrão.

## Stories
| ID | Story | Regras | Executor | Portão |
|---|---|---|---|---|
| 2.1 | Dinheiro, competência e carga da metodologia | RN-01, RN-02, RN-03 | `@dev` | `@architect` |
| 2.2 | Sinal dos juros e pesos efetivos | RN-04, RN-05, RN-21, RN-22 | `@dev` | `@qa` |
| 2.3 | Tipo do plano e calendário | RN-06, RN-18 | `@dev` | `@qa` |
| 2.4 | Ordens do plano | RN-07 a RN-12 | `@dev` | `@qa` |
| 2.5 | Série teórica e fixture de referência | RN-16 | `@dev` | `@architect` |
| 2.6 | Posições, bloqueios e frase do mês | RN-13, RN-14, RN-23, RN-25 | `@dev` | `@qa` |
