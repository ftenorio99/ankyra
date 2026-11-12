# ADR 0006: Sistema visual próprio, sem biblioteca de componentes

**Estado:** aceito · 11/11/2026

## Contexto

A direção visual é minimalista e tipográfica (`DESIGN.md`). Bibliotecas prontas empurram a interface para cartões, selos e ícones, que é o que se quer evitar. São poucos componentes.

## Decisão

CSS Modules com variáveis CSS para os tokens. Claro e escuro pelos mesmos tokens, com `prefers-color-scheme` e escolha manual. Componentes escritos à mão, listados em `DESIGN.md`. Gráfico em SVG próprio.

## Consequências

- Menos dependências e controle total do resultado.
- Acessibilidade é responsabilidade nossa: testes automáticos de contraste e de teclado entram no portão de qualidade.
