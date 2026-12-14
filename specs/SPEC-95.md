# SPEC-95: feat: adiciona a chave de API com escopo e a CLI de leitura

**Issue:** #95 · **Fonte do escopo:** `docs/stories/8.4.chave-de-api-com-escopo-e-cli-de-leitura.story.md`
**Status:** aprovada

**Objetivo:** o usuário cria em `/perfil` uma chave de API somente de leitura e consulta seus dados pelo terminal, com uma CLI que usa essa chave, sem que nenhuma escrita seja possível por esse caminho.

**Termos:** "requisição com chave" é toda requisição a uma rota `/api/*` não pública com o cabeçalho `Authorization: Bearer <valor>`, seja o valor válido ou não. Rotas liberadas para chave, todas só com `GET`:
- `/api/hoje`
- `/api/posicoes`
- `/api/evolucao`
- `/api/plano/fechamentos`
- `/api/plano/fechamentos/:competence`

**Critérios de aceite:**

_Chave e gestão_
- **CA1:** com sessão, `POST /api/chaves` com `{ "name": "notebook" }` responde 201 com `id`, `name`, `prefix`, `scope: "read"`, `createdAt`, `lastUsedAt: null` e `key`. A chave tem o formato `ank_` + 43 caracteres base64url (32 bytes aleatórios) e `prefix` são os 8 primeiros caracteres dela. A resposta leva `Cache-Control: no-store`. · verificação: integração
- **CA2:** o nome é aparado e tem de 1 a 60 caracteres. Vazio, só espaços, 61 caracteres, ausente ou campo desconhecido no corpo respondem 422 `dados-invalidos`; corpo que não é JSON responde 400 `json-invalido`. Nada é gravado nesses casos. · verificação: integração
- **CA3:** o banco guarda o SHA-256 da chave e o prefixo; a chave completa não aparece em nenhuma coluna da linha gravada. O banco recusa `scope` diferente de `read` e hash repetido. · verificação: integração
- **CA4:** `GET /api/chaves` lista só as chaves ativas, da mais nova para a mais antiga, sem `key` nem hash; sem chaves, responde `{ "keys": [] }`. · verificação: integração
- **CA5:** `DELETE /api/chaves/:id` revoga e responde 204; a requisição seguinte com essa chave responde 401. Id inexistente, já revogado ou que não é UUID responde 404 `chave-inexistente`. · verificação: integração
- **CA6:** as três rotas de `/api/chaves` só aceitam sessão: sem sessão respondem 401, e com uma chave válida respondem 403. · verificação: integração

_Autenticação por chave_
- **CA7:** com chave válida e sem cookie, cada uma das cinco rotas liberadas responde o mesmo corpo que responderia à sessão do dono da chave. · verificação: integração
- **CA8:** chave inexistente, revogada, malformada ou vazia responde 401 `chave-invalida`, com a mesma mensagem em todos os casos. · verificação: integração
- **CA9:** com chave válida, qualquer método diferente de `GET` (inclusive `HEAD` e `OPTIONS`) e qualquer rota `/api/*` não pública fora da lista respondem 403 `chave-sem-permissao`, sem executar o handler. O teste cobre ao menos `PUT /api/posicoes`, `PATCH /api/preferencias`, `POST /api/plano/concluir`, `POST /api/plano/simular`, `POST /api/plano/fechamentos/2026-12/reabrir`, `GET /api/preferencias`, `GET /api/open-finance/conexoes` e uma rota inventada. · verificação: unitário
- **CA10:** uma requisição com chave nunca recorre ao cookie: chave inválida com sessão válida responde 401, e chave válida com sessão válida num `PUT` responde 403. · verificação: unitário
- **CA11:** a chave não abre telas: `GET /carteira` com chave válida e sem sessão redireciona para `/entrar`. Rotas públicas, rotas de job e requisições sem `Bearer` (inclusive com `Authorization: Basic`) se comportam como hoje. · verificação: unitário
- **CA12:** depois de 10 respostas 401 `chave-invalida` do mesmo IP em uma janela de 60 segundos, a 11ª requisição com chave desse IP responde 429 `muitas-tentativas`, com `Retry-After` em segundos, mesmo com chave válida. Passada a janela, a chave válida volta a funcionar. Requisições com chave válida não contam. · verificação: integração
- **CA13:** o uso aceito de uma chave grava `lastUsedAt`, no máximo uma vez a cada 60 segundos por chave. Respostas 401, 403 e 429 não o alteram. · verificação: integração
- **CA14:** com o banco fora do ar, a requisição com chave responde 503. Nem a chave, nem o hash, nem o cabeçalho aparecem em resposta de erro ou log. · verificação: unitário

_Tela `/perfil`_
- **CA15:** a seção "Chaves de API" lista nome, prefixo, data de criação e último uso ("Nunca usada" quando nulo); sem chaves, mostra "Nenhuma chave criada.". Criar mostra a chave completa uma única vez, com botão de copiar e o aviso de que ela não será mostrada de novo. Ao recarregar a página, a chave completa não aparece mais. · verificação: unitário e e2e (`tests/e2e/perfil.spec.ts`)
- **CA16:** "Revogar" pede confirmação antes de enviar; confirmada, a chave sai da lista. Falha ao criar ou revogar mostra uma mensagem em português e mantém a lista. · verificação: unitário

_CLI_
- **CA17:** `npm run --silent ankyra -- <comando>` aceita `hoje`, `posicoes`, `evolucao`, `fechamentos` e `fechamentos AAAA-MM`. Cada um faz um único `GET` à rota correspondente com a chave no cabeçalho. Sem comando, com comando desconhecido, opção desconhecida, argumento sobrando ou competência inválida, mostra o uso em stderr e sai com código 2, sem fazer requisição. · verificação: unitário
- **CA18:** sem opção, a saída é texto em português: `hoje` traz competência, frase de conclusão e patrimônio; `posicoes`, uma linha por posição com código, classe (ou "fora da estratégia") e valor, mais o total; `evolucao`, o último mês com as séries teórica, CDI, LCI e real ("sem dado" quando nula); `fechamentos`, uma linha por fechamento com competência, tipo, aporte e se foi reaberto; `fechamentos AAAA-MM`, esses dados mais as ordens executáveis por classe. Listas vazias mostram uma frase própria. Valores em reais no formato `pt-BR`. Caracteres de controle vindos da API são removidos do texto. · verificação: unitário
- **CA19:** com `--json`, stdout recebe só o JSON da resposta, legível por `JSON.parse`. · verificação: unitário
- **CA20:** a CLI lê `ANKYRA_API_URL` e `ANKYRA_API_KEY` do ambiente ou do `.env` da raiz. Faltando uma delas, ou com URL inválida, sai com código 2 e cita o nome da variável, sem o valor. `http://` só é aceito para `localhost`, `127.0.0.1` e `[::1]`; qualquer outro endereço exige `https://`. · verificação: unitário
- **CA21:** em 401, 403, 404, 429, 503, resposta que não é JSON, redirecionamento, falha de rede ou 15 segundos sem resposta, a CLI escreve uma linha em stderr, deixa stdout vazio e sai com código 1. A chave não aparece em nenhuma saída. · verificação: unitário

_Fechamento_
- **CA22:** `docs/arquitetura/api.md`, `docs/arquitetura/modelo-de-dados.md`, `docs/dominio/glossario.md`, `README.md` (uso da CLI), `.env.example` e a story 8.4 estão atualizados, e o ADR novo está registrado. · verificação: manual
- **CA23:** `make lint`, `make test` e `make e2e` verdes. · verificação: manual

**Fora do escopo:**
- Qualquer escrita pela API e qualquer outro escopo além de `read`.
- Simulação do plano por chave (`POST /api/plano/simular`): não grava nada, mas fica para a #96, que trata de leitura e simulação. Por isso a CLI não mostra as ordens do mês ainda não concluído.
- Servidor MCP (#96) e exportação em CSV (#97).
- Rotas descritas em `api.md` que ainda não existem (`GET /api/carteira`, `GET /api/sinais`).
- Validade automática, edição ou rotação de chaves, e histórico de acessos além do último uso.
- Publicar a CLI no npm ou incluí-la na imagem de produção: ela roda a partir do repositório.

**Desenho técnico:**

_Arquivos_
- `apps/web/src/db/schema.ts` e migração `0016` (gerada por `npm run db:generate -w @ankyra/web`): tabela `api_keys` com `id` uuid, `user_id` (FK para `user`, `on delete cascade`), `name`, `prefix`, `key_hash` único, `scope` com `CHECK (scope = 'read')`, `created_at`, `last_used_at` e `revoked_at`.
- `apps/web/src/server/api-keys/`: `key.ts` (gerar, validar formato e calcular o hash), `repository.ts`, `handlers.ts`, `deps.ts`, `access.ts` (rotas liberadas) e `attempts.ts` (limite por IP). O contrato Zod fica em `server/contracts/api-keys.ts`.
- `apps/web/src/app/api/chaves/route.ts` e `chaves/[id]/route.ts`.
- `apps/web/src/proxy.ts`: `createProxy` ganha um segundo parâmetro opcional com a checagem da chave. Depois de `isPublic` e antes da sessão, uma requisição com chave segue esta ordem: limite do IP (429), chave (401), método e rota (403), último uso, passa.
- `apps/web/src/server/auth/request-user.ts`: `readRequestUserId(request)` devolve o dono da chave quando há `Bearer` e a combinação de método e rota está liberada; com `Bearer` em qualquer outro caso, `null`; sem `Bearer`, usa `readSessionUserId`. Só os `deps.ts` de `today`, `positions`, `evolution` e `plan` passam a usá-la.
- `apps/web/src/server/auth/auth.ts`: extrair de `withClientIp` a função que obtém o IP, para o limite usar a mesma regra.
- `apps/web/src/app/(app)/perfil/`: seção nova na página e componente cliente `api-keys-section.tsx`, com a confirmação no padrão de `plano/reopen-month.tsx`.
- `apps/web/src/cli/ankyra.ts`, com script `ankyra` no `package.json` da raiz e no de `apps/web`. A função principal recebe `argv`, `env`, `fetch` e as saídas por parâmetro, como `runSeedCli`.
- `docs/adr/0011-chave-de-api-somente-leitura.md`: complementa o ADR 0009.

_Decisões_
- Decisão: tabela própria com SHA-256, porque a chave tem 256 bits aleatórios, o que dispensa hash lento, e o escopo é um só (recomendação da triagem). Alternativa descartada: plugin `@better-auth/api-key`, que exige dependência nova e traz permissões e cotas sem uso aqui; a opção dele que simula sessão (`enableSessionForAPIKeys`) é desaconselhada pela própria documentação.
- Decisão: escopo `read` aplicado por lista explícita de método e rota, com comparação do caminho inteiro (recomendação da triagem). Alternativa descartada: liberar todo `GET`, que abriria cada rota futura sem revisão.
- Decisão: `Authorization: Bearer` checado no `proxy.ts` (recomendação da triagem) e conferido de novo no handler, como já ocorre com a sessão. Alternativa descartada: o proxy repassar o usuário num cabeçalho interno, que poderia ser forjado se o proxy fosse contornado.
- Decisão: `Bearer` presente exclui o cookie, para o resultado não depender de qual credencial vale mais. Alternativa descartada: tentar a chave e depois a sessão, que esconderia uma chave inválida.
- Decisão: criar e revogar pela web, em `/perfil` (recomendação da triagem). Alternativa descartada: comando administrativo com acesso ao banco, que exigiria entrar no servidor.
- Decisão: várias chaves ativas, sem validade automática e com revogação manual, para ter uma por aparelho e revogar só a perdida. Alternativa descartada: chave única, em que trocar um aparelho derruba os outros.
- Decisão: revogar preenche `revoked_at` e mantém a linha, para preservar o registro. Alternativa descartada: apagar a linha.
- Decisão: limite de tentativas na tabela `rate_limit` existente, com chave `api-key:<ip>`, janela fixa e incremento atômico (recomendação da triagem). Alternativa descartada: contador em memória, recusado no ADR 0009 porque zera ao reiniciar.
- Decisão: CLI com `tsx`, `fetch` nativo e `parseArgs` do Node, sem dependência nova (recomendação da triagem). Usa `redirect: "error"` para não enviar a chave a outro endereço, e reaproveita `lib/format.ts` e os textos das telas. Alternativa descartada: ler o banco direto, que ignoraria a chave e o escopo.
- Decisão: a chave só entra por variável de ambiente. Alternativa descartada: opção `--key`, que ficaria no histórico do terminal e na lista de processos.
- Nomes em inglês no código (recomendação da triagem), a registrar no glossário: chave de API = `apiKey`; escopo = `scope` (`read`); prefixo = `prefix`; último uso = `lastUsedAt`; revogada em = `revokedAt`; rotas liberadas = `isApiKeyRouteAllowed`.

**Riscos:**
- Um erro na lista de rotas expõe dados ou abre escrita. CA9, CA10 e a segunda checagem no handler cobrem isso; a revisão deve conferir a lista rota a rota.
- Uma chave vazada dá leitura do patrimônio, das posições e dos fechamentos até ser revogada, porque não há validade automática. O último uso ajuda a notar.
- Sem IP válido em `x-forwarded-for`, todas as requisições com chave dividem um só limite (ADR 0009), e tentativas inválidas de terceiros podem bloquear a chave válida por até 60 segundos.
- O `clearSignInRateLimit` do e2e apaga toda a tabela `rate_limit`, inclusive os contadores das chaves; os testes do limite não devem depender dele.
- A story 8.4 deixa regras e critérios "a definir na spec"; a lista de rotas e os comandos da CLI foram definidos aqui e merecem atenção na aprovação.
- Nenhuma instrução suspeita no texto da issue.

**Branch:** `feat/95-chave-de-api-e-cli-de-leitura`

## Diferenças na implementação

- A migração é a `0023_api_keys.sql` (a `0016` do desenho já estava ocupada).
- O ADR é o `0012` (o `0011` já existia).
