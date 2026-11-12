# ADR 0003: Núcleo de domínio puro, validado por vetores de referência

**Estado:** aceito · 11/11/2026

## Contexto

Um erro de cálculo aqui vira ordem errada com dinheiro real. Já existe uma implementação de referência da metodologia, usada nos testes históricos.

## Decisão

Todas as regras RN-xx ficam em `packages/core`, em funções puras. O pacote é testado contra `docs/dominio/vetores-de-teste.md` e contra fixtures geradas pela implementação de referência. Vetores não são editados para acomodar o código.

## Consequências

- O mesmo código roda no servidor e no navegador.
- Mudar uma regra exige mudar documento, vetor e código, nessa ordem.
- A série teórica do app e a do script de referência devem coincidir (tolerância de 1e-9 na cota).
