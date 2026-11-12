# ADR 0007: Dinheiro em centavos inteiros; competência mensal; fuso de São Paulo

**Estado:** aceito · 11/11/2026

## Decisão

- Valores monetários são inteiros em centavos no domínio, na API e no banco. Divisões proporcionais (RN-08) são feitas em ponto flutuante e arredondadas ao centavo; o resíduo vai para a classe `CDI`, de modo que a soma feche.
- Retornos e pesos são `number` (ponto flutuante de 64 bits).
- O mês é a unidade do domínio: tipo `Competencia` (`AAAA-MM`) com operações de soma e diferença.
- "Hoje" e "último dia do mês" são calculados em `America/Sao_Paulo`. O relógio é injetado; `packages/core` nunca lê a hora do sistema.
- Formatação (R$, %, datas) só na camada de apresentação, com `Intl` em `pt-BR`.

## Consequências

Testes determinísticos e nenhuma surpresa de arredondamento na soma das ordens.
