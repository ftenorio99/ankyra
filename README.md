# Ankyra

> Até novembro de 2026, o app se chamava Âncora. Os ADRs e as specs das issues já fechadas mantêm o nome antigo, como registro histórico.

Aplicativo de apoio à decisão para quem segue a **Carteira Âncora**: uma metodologia própria de alocação em que o CDI é a base e a régua, e o risco fica dividido entre dois fatores, Brasil e mundo.

O app responde, todo mês, a três perguntas:

1. Preciso fazer alguma coisa?
2. O que comprar ou vender, e quanto?
3. A estratégia está cumprindo o que prometeu?

> Não é recomendação de investimento. O app registra e opera uma metodologia pessoal em teste. Ele **não executa ordens**.

## Estado do repositório

Os épicos 1 a 7 e 9 estão na `main`: fundação, núcleo da metodologia testado contra os vetores, coleta de dados de mercado, carteira e plano mensal, acompanhamento, Aprender, Open Finance e saúde financeira (caixa, faturas, empréstimos, fluxo do mês e aporte sugerido). O app está em produção desde 13/12/2026, com jobs agendados, cópias diárias e o lembrete pelo Telegram pronto, à espera do bot (épico 8, stories 8.1 a 8.3). A chave de API com a CLI de leitura (8.4), o servidor MCP de leitura e simulação (8.5) e a exportação dos fechamentos em CSV (8.6) estão prontos. A ordem de leitura para entender o produto:

| # | Documento | Para quê |
|---|---|---|
| 1 | [PRODUCT.md](PRODUCT.md) | O que é o produto, para quem, princípios |
| 2 | [docs/metodologia/carteira-ancora-v1.md](docs/metodologia/carteira-ancora-v1.md) | A metodologia congelada (v1) |
| 3 | [docs/dominio/regras-de-negocio.md](docs/dominio/regras-de-negocio.md) | Regras numeradas (RN-xx) que o código implementa |
| 4 | [docs/dominio/vetores-de-teste.md](docs/dominio/vetores-de-teste.md) | Entradas e saídas esperadas, para os testes |
| 5 | [docs/produto/prd.md](docs/produto/prd.md) | Requisitos funcionais e não funcionais |
| 6 | [docs/ux/telas-e-navegacao.md](docs/ux/telas-e-navegacao.md) e [DESIGN.md](DESIGN.md) | Telas, navegação e sistema visual |
| 7 | [docs/arquitetura/visao-geral.md](docs/arquitetura/visao-geral.md) | Stack, módulos, estrutura de pastas |
| 8 | [docs/epics/](docs/epics/) e [docs/stories/](docs/stories/) | Plano de entrega |

Documentos de apoio: [glossário](docs/dominio/glossario.md), [modelo de dados](docs/arquitetura/modelo-de-dados.md), [fontes de dados](docs/arquitetura/fontes-de-dados.md), [API](docs/arquitetura/api.md), [decisões (ADR)](docs/adr/), [estratégia de testes](docs/qa/estrategia-de-testes.md), [ambiente local](docs/operations/ambiente-local.md), [rotina mensal](docs/operations/rotina-mensal.md), [runbook de produção](docs/operations/runbook-producao.md), [reaproveitamento do sistema anterior](docs/arquitetura/reaproveitamento.md), [linguagem e avisos](docs/produto/linguagem-e-avisos.md), [roadmap](docs/roadmap.md).

## Produção

O app é publicado pelo `stoa` (`app-publish ankyra-prod deploy`), com a pilha de `deploy/prod/` atrás de um proxy com HTTPS, o banco no backup diário do servidor e jobs agendados (ADR 0013). Publicação, operação, cópias e restauração: [docs/operations/runbook-producao.md](docs/operations/runbook-producao.md).

## CLI de leitura

Consulta os dados pelo terminal, sem sessão, com uma chave de API somente de leitura (ADR 0012). Crie a chave em **Perfil, Chaves de API** (o valor aparece uma vez) e ponha no `.env` da raiz, ou no ambiente:

```
ANKYRA_API_URL=https://seu-endereco   # http:// só para localhost
ANKYRA_API_KEY=ank_...
```

```
npm run --silent ankyra -- hoje
npm run --silent ankyra -- posicoes
npm run --silent ankyra -- evolucao
npm run --silent ankyra -- fechamentos            # lista
npm run --silent ankyra -- fechamentos 2026-11    # um mês
npm run --silent ankyra -- hoje --json            # só o JSON da resposta
```

Saída em texto em português; falhas vão para o stderr com código 1, e uso ou configuração errados saem com 2. A CLI só lê: a chave não grava nada.

## Servidor MCP

Liga um cliente MCP (um assistente de IA, por exemplo) ao Ankyra, por stdio, com a mesma chave de API da CLI e as mesmas variáveis `ANKYRA_API_URL` e `ANKYRA_API_KEY` (ADR 0014). A chave lê os dados e simula o plano do mês; não grava nada e nada é enviado à corretora. Ferramentas: `get_today`, `get_positions`, `get_evolution`, `list_month_closes`, `get_month_close` (`competence`, `AAAA-MM`) e `simulate_plan` (`contributionCents`, em centavos, e `mode` opcional).

No cliente, cadastre o servidor com o comando abaixo, rodado na raiz do repositório e com o `.env` preenchido (ou as variáveis no ambiente do cliente). Exemplo de `.mcp.json`:

```json
{
  "mcpServers": {
    "ankyra": {
      "command": "npm",
      "args": ["run", "--silent", "ankyra:mcp"],
      "cwd": "/caminho/para/o/repositorio"
    }
  }
}
```

O `--silent` é necessário: sem ele o npm escreve no stdout e quebra o protocolo.

**Atenção à privacidade:** o servidor só fala com a API do Ankyra, mas o cliente MCP pode enviar seu patrimônio, suas posições e seus fechamentos ao provedor do modelo que ele usa. Ligue o servidor só a um cliente em que você confie com esses dados. A simulação não é recomendação de investimento, e o imposto é estimativa.

## Protótipo

O protótipo navegável das seis telas (claro e escuro) está em
<https://claude.ai/artifact/BSj4ArUxhqYf6y1PqDx2oY> (privado do autor). Ele é a referência visual e de fluxo; os números nele são de exemplo.

## Estrutura planejada

```
apps/web/            Next.js (PWA): telas e rotas de API
packages/core/       Domínio puro: metodologia, sinal, plano do mês, risco
packages/market-data/ Coleta e cache de Selic, CDI, Focus e índices
config/              Metodologias versionadas (metodologia-v1.json)
content/aprender/    Lições em Markdown
docs/                Esta documentação
tests/               Testes de ponta a ponta
```

## Como trabalhar aqui

- Todo trabalho parte de uma story em `docs/stories/`. Veja [AGENTS.md](AGENTS.md).
- Nada de requisito inventado: se não está em um documento, pergunte ou proponha uma mudança no documento primeiro.
- A metodologia v1 é imutável. Mudança de peso ou de regra é uma v2, em arquivo novo.
