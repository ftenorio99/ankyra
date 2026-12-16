# SPEC-96: feat: adiciona o servidor MCP de leitura e simulação

**Issue:** #96 · **Fonte do escopo:** `docs/stories/8.5.servidor-mcp-leitura-e-simulacao.story.md`
**Status:** aprovada

> Nota: o ADR citado nesta spec como ADR 0013 foi gravado como **ADR 0014** (`docs/adr/0014-simulacao-por-chave-e-servidor-mcp.md`), porque a `main` já tinha o ADR 0013 da publicação (#135). O texto abaixo é o registro da spec aprovada.

**Objetivo:** o usuário liga um cliente MCP ao Ankyra, com a chave de API da #95, para consultar seus dados e simular o plano do mês, sem que nenhuma gravação seja possível por esse caminho.

**O que muda na chave:** a #95 já está na `main` e a chave hoje recebe 403 em `POST /api/plano/simular`. Esta issue libera essa única rota. **Vale também para as chaves já criadas.** A rota calcula e não grava.

**Ferramentas** (a lista completa):

| Ferramenta          | Argumentos                                                   | Chamada à API                            |
| ------------------- | ------------------------------------------------------------ | ---------------------------------------- |
| `get_today`         | nenhum                                                       | `GET /api/hoje`                          |
| `get_positions`     | nenhum                                                       | `GET /api/posicoes`                      |
| `get_evolution`     | nenhum                                                       | `GET /api/evolucao`                      |
| `list_month_closes` | nenhum                                                       | `GET /api/plano/fechamentos`             |
| `get_month_close`   | `competence` (`AAAA-MM`)                                     | `GET /api/plano/fechamentos/:competence` |
| `simulate_plan`     | `contributionCents`, `mode?` (`contribution` ou `rebalance`) | `POST /api/plano/simular`                |

**Critérios de aceite:**

_Permissão da chave_

- **CA1:** com chave válida, `POST /api/plano/simular` passa pelo `proxy.ts` e pela segunda checagem (`readRequestUserId`), e responde o mesmo status e corpo que a sessão do dono da chave, tanto no 200 quanto no 409 `plano-bloqueado`. · verificação: integração
- **CA2:** as cinco rotas `GET` da SPEC-95 continuam liberadas e todo o resto continua em 403 `chave-sem-permissao`. O teste cobre ao menos `GET`, `PUT`, `HEAD` e `OPTIONS` em `/api/plano/simular`, `POST /api/plano/simular/`, `POST /api/hoje`, `POST /api/plano/concluir`, `POST /api/plano/fechamentos/2026-12/reabrir`, `PUT /api/posicoes` e `PATCH /api/preferencias`. · verificação: unitário
- **CA3:** depois de uma simulação por chave, com 200 ou com 409, as tabelas de fechamentos, posições e preferências têm o mesmo conteúdo de antes. · verificação: integração

_Servidor MCP_

- **CA4:** a listagem de ferramentas devolve exatamente as seis da tabela, todas com `readOnlyHint: true`, `destructiveHint: false`, título e descrição em português. O teste compara a lista inteira: uma ferramenta a mais o faz falhar. · verificação: unitário
- **CA5:** cada chamada válida faz uma única requisição, com o método, a rota e o corpo da tabela, a chave só no cabeçalho `Authorization` e `redirect: "error"`. `mode` ausente não vai no corpo. · verificação: unitário
- **CA6:** com resposta 2xx, a ferramenta devolve um bloco de texto cujo `JSON.parse` é igual ao corpo da API, sem campo calculado, renomeado ou removido. Listas vazias voltam como a API as devolve. · verificação: unitário
- **CA7:** argumentos inválidos devolvem `isError: true` sem fazer requisição: `competence` ausente, `2026-13` ou `2026-1`; `contributionCents` ausente, negativo, fracionário, texto ou `100000000000000`; `mode` desconhecido. Os limites `0` e `99999999999999` são aceitos. · verificação: unitário
- **CA8:** em erro da API no formato `{ "erro": { "codigo", "mensagem" } }`, a ferramenta devolve `isError: true` com o código e a mensagem. No 409 `plano-bloqueado`, devolve também `bloqueios`. No 401 e no 429, o texto diz para não repetir a chamada e, no 429, informa os segundos de `Retry-After` quando presentes. · verificação: unitário
- **CA9:** erro fora desse formato, resposta 2xx que não é JSON, redirecionamento, falha de rede ou 15 segundos sem resposta devolvem `isError: true` com uma frase fixa em português, sem o corpo recebido nem a mensagem da exceção. O servidor continua atendendo a chamada seguinte. · verificação: unitário
- **CA10:** a chave não aparece em resultado de ferramenta, stdout nem stderr, em nenhum dos casos de CA6 a CA9 e CA11. O stderr também não recebe argumentos nem corpo de resposta, e nenhum resultado com `isError: true` repete os argumentos recebidos ou traz valores financeiros. · verificação: unitário
- **CA11:** o servidor lê `ANKYRA_API_URL` e `ANKYRA_API_KEY` do ambiente ou do `.env` da raiz, com as regras da CLI: faltando uma delas, ou com URL inválida ou `http://` fora de `localhost`, `127.0.0.1` e `[::1]`, encerra com código 2, stdout vazio e uma linha em stderr com o nome da variável, sem o valor. · verificação: unitário
- **CA12:** iniciado como processo e ligado por stdio a um cliente MCP, com uma API falsa local, o servidor conclui a conexão, lista as seis ferramentas e responde a `get_today` e a `simulate_plan`. O stdout só contém mensagens do protocolo. · verificação: integração
- **CA13:** a descrição de `simulate_plan` diz que o valor é em centavos (`500000` = R$ 5.000,00), que nada é gravado nem enviado à corretora e que o resultado não é recomendação de investimento. Diz também que o imposto é estimativa. · verificação: unitário

_Fechamento_

- **CA14:** a CLI da #95 mantém comandos, saídas, códigos e mensagens: os testes de `ankyra.test.ts` passam sem alteração. · verificação: unitário
- **CA15:** o texto da seção "Chaves de API" de `/perfil` diz que a chave lê os dados e simula o plano, sem gravar, pela linha de comando ou por um cliente MCP. · verificação: unitário
- **CA16:** o `README.md` explica como ligar o servidor a um cliente MCP e avisa que o cliente pode enviar patrimônio, posições e fechamentos ao provedor do modelo que ele usa. `docs/arquitetura/api.md`, o glossário, o `.env.example`, o épico 8 e a story 8.5 estão atualizados. · verificação: manual
- **CA17:** `make lint`, `make test` e `make e2e` verdes. · verificação: manual
- **CA18:** num cliente MCP real ligado ao app local, as seis ferramentas aparecem, e `get_today` e `simulate_plan` respondem com dados de exemplo. · verificação: manual
- **CA19:** a regra de dados pessoais e financeiros do `CLAUDE.md` traz a exceção do MCP com o texto do desenho técnico, e as demais regras do arquivo não mudam. O ADR 0013 registra a mesma exceção, com os mesmos limites: vale só para o servidor MCP que o próprio usuário liga com a chave dele, e inclui o repasse dos resultados pelo cliente MCP ao provedor do modelo. Os dois dizem que logs, mensagens de erro e outros serviços externos continuam proibidos. · verificação: manual

**Fora do escopo:**

- Qualquer gravação por MCP: concluir ou reabrir mês, posições, preferências e chaves.
- MCP remoto (HTTP), OAuth e publicação no npm ou na imagem de produção. O servidor roda a partir do repositório, como a CLI.
- Outras leituras: `/api/financas`, `/api/exportar`, `/api/preferencias`, `/api/aprender`, Open Finance, e as rotas de `api.md` ainda não implementadas (`/api/carteira`, `/api/sinais`, `/api/sinais/simular`).
- Comando de simulação na CLI, escopo novo de chave e mudança no banco.
- Recursos (`resources`) e prompts do MCP.

**Desenho técnico:**

_Arquivos_

- `apps/web/src/server/api-keys/access.ts`: a lista passa a ter pares de método e rota, com `POST` em `/^\/api\/plano\/simular$/`. O `proxy.ts` e o `request-user.ts` já usam `isApiKeyRouteAllowed`, e a rota de simulação já usa `readRequestUserId`: nenhum dos três muda.
- `access.test.ts`, `authenticate.test.ts` e `proxy.test.ts`: `POST /api/plano/simular` sai dos casos de 403 e entra nos liberados. `routes.test.ts` ganha CA1 e CA3.
- `apps/web/src/cli/api-client.ts` (novo): recebe de `ankyra.ts` a leitura das variáveis e a requisição com chave, tempo limite e `redirect: "error"`. `ankyra.ts` passa a importá-lo.
- `apps/web/src/cli/ankyra-mcp.ts` (novo): `createAnkyraMcpServer({ config, fetch, timeoutMs })` registra as ferramentas, e o trecho de entrada chama `serveStdio`. `fetch` entra por parâmetro, como na CLI.
- Scripts `ankyra:mcp` no `package.json` da raiz e no de `apps/web` (`tsx src/cli/ankyra-mcp.ts`), usados com `npm run --silent`, para o npm não escrever no stdout.
- `apps/web/src/app/(app)/perfil/perfil-text.ts`: `apiKeysIntro`.
- `docs/adr/0013-simulacao-por-chave-e-servidor-mcp.md`: complementa o ADR 0012. Registra a simulação no escopo `read`, inclusive para as chaves já criadas, o servidor MCP por stdio e a exceção de privacidade de CA19, autorizada pelo dono do projeto nesta issue.
- `CLAUDE.md`, seção "Regras do produto que não mudam": a linha de dados pessoais e financeiros passa a ser:
  > Dados pessoais e financeiros nunca vão para logs, mensagens de erro nem serviços externos. Única exceção (ADR 0013): o servidor MCP que o próprio usuário liga com a chave de API dele pode entregar esses dados ao cliente MCP, inclusive quando o cliente os repassa ao provedor do modelo. Logs, mensagens de erro e outros serviços externos continuam proibidos.

_Decisões_

- Decisão: cliente fino sobre as rotas HTTP, sem importar serviços do servidor nem `packages/core` (recomendação da triagem), porque `visao-geral.md` define assim as interfaces. Alternativa descartada: chamar os serviços direto, que ignoraria a chave e o escopo.
- Decisão: stdio, com URL e chave por variável de ambiente (recomendação da triagem), porque repete o desenho da CLI. Alternativa descartada: HTTP remoto, que exigiria publicar e autenticar outro serviço.
- Decisão: só leitura e simulação, com teste da lista inteira (recomendação da triagem), porque o épico 8 proíbe gravar fechamento fora da web. Alternativa descartada: ferramenta de gravação com confirmação.
- Decisão: JSON da API sem reformular e erros pelo envelope dela (recomendação da triagem), porque nenhuma interface recalcula regra. Alternativa descartada: texto formatado como o da CLI, que perderia campos.
- Decisão: liberar a simulação no escopo `read` existente, porque ela não grava e a SPEC-95 a deixou para esta issue. Confirmada pelo usuário, inclusive para as chaves já criadas. Alternativa descartada: escopo `simulate`, que pediria migração, escolha de escopo na tela e chaves novas sem proteger nenhum dado a mais.
- Decisão: código em `apps/web/src/cli/`, e não no `packages/mcp/` que a triagem listou como provável, para reaproveitar o cliente da CLI e os esquemas `simulatePlanSchema` e `competenceSchema`. Confirmada pelo usuário. Alternativa descartada: pacote próprio, que duplicaria a validação da URL e da chave.
- Decisão: `@modelcontextprotocol/server` 2.x (2.5.0 é a estável em 14/12/2026, com Node >= 20 e Zod 4), e `@modelcontextprotocol/client` 2.x nos testes, ambos em `devDependencies` como o `tsx`, porque não rodam na imagem de produção. Alternativa descartada: `@modelcontextprotocol/sdk` 1.x, linha anterior, que traz Express e Hono sem uso aqui.
- Decisão: a exceção de privacidade fica no `CLAUDE.md` e no ADR 0013, restrita a esse servidor MCP, porque o usuário a autorizou nesses termos. Alternativa descartada: exceção geral para clientes da API, que abriria a regra a outros serviços externos.
- Nomes a registrar no glossário: servidor MCP = `ankyra-mcp` (`createAnkyraMcpServer`), e as seis ferramentas da tabela.

**Riscos:**

- **Privacidade:** o cliente MCP pode repassar patrimônio, posições e fechamentos ao provedor do modelo, e o Ankyra não controla o que o provedor faz com eles. O usuário autorizou esse repasse. O aviso de CA16 e os limites de CA19 cobrem o ponto.
- Uma chave vazada passa a permitir também simulações, além da leitura que já permitia.
- Um erro na lista de rotas abriria escrita. CA2 e CA3 cobrem isso, e a revisão deve conferir a lista par a par.
- Códigos e descrições de posições vêm de CSV ou do Open Finance e chegam ao modelo como texto, que pode conter instruções. Sem ferramenta de gravação, o Ankyra não é alterado, mas outras ferramentas ligadas ao mesmo cliente ficam fora deste controle.
- Um modelo que repita chamadas com chave inválida bloqueia o IP por até 60 segundos (10 tentativas). O texto de CA8 reduz essa chance.
- Nenhuma instrução suspeita no texto da issue.

**Ajustes desta rodada** (pedidos por `ftenorio99`):

- Privacidade: o repasse pelo MCP está autorizado. Entram CA19, o novo texto da regra no `CLAUDE.md` e o registro no ADR 0013, que saiu de CA16. O risco deixou de estar "a confirmar", e o aviso no `README.md` continua em CA16.
- Como logs e mensagens de erro continuam proibidos, CA10 passou a cobrir também valores financeiros e argumentos nos resultados de erro.
- Permissão da chave e local do código: confirmados, sem mudança de comportamento.
