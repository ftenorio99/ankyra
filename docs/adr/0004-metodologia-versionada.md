# ADR 0004: Metodologia versionada e imutável

**Estado:** aceito · 11/11/2026

## Contexto

A v1 foi congelada em 04/11/2026 para ser julgada em 36 meses. Ajustar parâmetros no meio do caminho destruiria a avaliação.

## Decisão

Pesos, classes e parâmetros de regra vivem em `config/metodologia-vN.json`, validados por esquema na inicialização. O arquivo de uma versão publicada nunca é alterado. O usuário não edita pesos na interface. Cada fechamento guarda a versão usada. Uma v2 é um arquivo novo, com data de congelamento e início de acompanhamento próprios.

## Consequências

- O app precisa lidar com mais de uma versão ao mesmo tempo no histórico.
- Parâmetros de conveniência (arredondamento, ordem mínima) não fazem parte da metodologia e ficam nas preferências.
