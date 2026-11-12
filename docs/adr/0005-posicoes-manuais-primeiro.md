# ADR 0005: Posições informadas à mão no MVP; Open Finance depois

**Estado:** aceito · 11/11/2026

## Contexto

A sincronização automática é a parte mais trabalhosa e mais frágil do sistema anterior. A metodologia tem seis classes e a rotina é mensal: digitar seis valores leva um minuto.

## Decisão

O MVP aceita posições por digitação (e CSV, se sobrar tempo). A sincronização por Open Finance entra no Épico 7, atrás da mesma interface de posições.

## Consequências

- O valor do produto (plano correto, fechamento, sinal) chega antes.
- O modelo de posições já nasce com `origem` e `mapeamento`, para receber a sincronização sem migração dolorosa.
