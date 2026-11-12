# ADR 0001: Repositório novo, com reaproveitamento por cópia seletiva

**Estado:** aceito · 11/11/2026

## Contexto

Existe um sistema anterior com autenticação, Open Finance, testes e deploy funcionando, mas construído em torno de cestas editáveis, de outra metodologia e de outro visual.

## Decisão

Começar um repositório novo. Trazer código do anterior por cópia seletiva, story a story, conforme `docs/arquitetura/reaproveitamento.md`. Sem dependência de pacote entre os dois.

## Consequências

- Domínio, nomes e visual nascem limpos, sem legado conceitual.
- Parte da infraestrutura é refeita ou copiada à mão.
- O sistema anterior segue funcionando até o Âncora cobrir a rotina mensal.
