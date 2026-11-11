# AGENTS.md

Instruções para agentes de código (Claude Code, Codex e similares) e para pessoas que desenvolvem neste repositório.

**A fonte das regras é o [CLAUDE.md](CLAUDE.md)**: fluxo da fábrica (issue → spec → aprovação → implementação → revisão → PR), Git e GitHub (branches, commits, PRs), idioma, segredos e as regras do produto. Leia-o antes de qualquer alteração. Este arquivo existe só para ferramentas que procuram o `AGENTS.md`.

Resumo do que não pode ser esquecido:

1. A `main` nunca recebe commit ou push direto; toda mudança entra por PR.
2. Sem issue aprovada (label `spec-aprovada`), não há código.
3. `config/metodologia-v1.json` e os vetores de teste não mudam para um teste passar.
4. Cálculo financeiro só em `packages/core`, puro e testado contra os vetores.
5. O app não executa ordens nem recomenda investimentos.
6. Código em inglês; documentação, interface e comentários em português.
7. Linguagem própria, sem material de terceiros.
