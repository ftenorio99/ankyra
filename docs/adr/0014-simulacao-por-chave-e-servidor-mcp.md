# ADR 0014: Simulação por chave de API e servidor MCP

**Status:** aceito · **Data:** 2026-12-14 · **Origem:** issue #96 · **Complementa:** ADR 0012

## Contexto

O épico 8 pede um servidor MCP com as operações de leitura e de simulação, sem nenhuma gravação de fechamento fora da web. A chave de API do ADR 0012 só abre cinco rotas `GET`, e a SPEC-95 deixou a simulação para esta issue. O `CLAUDE.md` também proibia dados financeiros em serviços externos, o que conflita com um cliente MCP que repassa os resultados ao provedor do modelo.

## Decisão

- **Simulação no escopo `read`.** `POST /api/plano/simular` entra na lista de `server/api-keys/access.ts`, que passa a ter pares de método e rota. A rota calcula o plano e não grava nada. Vale também para as chaves já criadas, sem migração e sem escopo novo. Qualquer outro `POST`, `PUT`, `PATCH` ou `DELETE` continua em 403 `chave-sem-permissao`.
- **Servidor MCP por stdio**, em `apps/web/src/cli/ankyra-mcp.ts` (`createAnkyraMcpServer`), rodado do repositório com `npm run --silent ankyra:mcp`. É um cliente fino das rotas HTTP, com a mesma configuração da CLI (`ANKYRA_API_URL` e `ANKYRA_API_KEY`) e o cliente compartilhado `cli/api-client.ts`. Não importa serviços do servidor nem `packages/core`.
- **Seis ferramentas, todas somente leitura**: `get_today`, `get_positions`, `get_evolution`, `list_month_closes`, `get_month_close` e `simulate_plan`. Um teste compara a lista inteira, de modo que uma ferramenta nova, sobretudo de gravação, quebra a suíte.
- **Respostas**: o JSON da API como veio. Erros pelo envelope da API (`codigo`, `mensagem` e, no 409, `bloqueios`); qualquer outra falha vira uma frase fixa, sem o corpo recebido nem a mensagem da exceção.
- **SDK**: `@modelcontextprotocol/server` 2.x, e `@modelcontextprotocol/client` 2.x nos testes, ambos em `devDependencies` como o `tsx`, porque o servidor roda do repositório e não na imagem de produção.
- **Exceção de privacidade, autorizada pelo dono do projeto na issue #96.** O servidor MCP que o próprio usuário liga com a chave dele pode entregar patrimônio, posições e fechamentos ao cliente MCP, inclusive quando o cliente os repassa ao provedor do modelo. A exceção vale só para esse servidor. Logs, mensagens de erro e outros serviços externos continuam proibidos: o servidor não escreve a chave, os argumentos nem corpos de resposta no stderr nem nos resultados de erro. O `README.md` avisa o usuário do repasse.

## Alternativas consideradas

| Alternativa                                       | Por que não                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Escopo `simulate` na chave                        | Pediria migração, escolha de escopo na tela e chaves novas, sem proteger nenhum dado a mais. |
| Chamar os serviços de aplicação direto            | Ignoraria a chave e o escopo, e duplicaria a autenticação.                                   |
| MCP remoto por HTTP                               | Exigiria publicar e autenticar outro serviço; fica para depois.                              |
| Ferramenta de gravação com confirmação            | O épico 8 proíbe gravar fechamento fora da web.                                              |
| `@modelcontextprotocol/sdk` 1.x                   | Linha anterior, que traz Express e Hono sem uso aqui.                                        |
| Exceção de privacidade geral para clientes da API | Abriria a regra a outros serviços externos.                                                  |

## Consequências

- Uma chave vazada passa a permitir também simulações, além da leitura que já permitia.
- Rota nova que deva aceitar chave continua exigindo alterar `access.ts` e o teste da lista, par a par.
- Códigos e descrições de posições chegam ao modelo como texto e podem conter instruções; sem ferramenta de gravação o Ankyra não é alterado, mas outras ferramentas ligadas ao mesmo cliente ficam fora deste controle.
- Um modelo que repita chamadas com chave inválida bloqueia o IP por até 60 segundos (10 tentativas); o texto de erro do 401 e do 429 manda não repetir a chamada.
