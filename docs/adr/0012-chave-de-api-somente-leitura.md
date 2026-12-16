# ADR 0012: Chave de API somente de leitura

**Status:** aceito · **Data:** 2026-12-14 · **Origem:** issue #95 · **Complementa:** ADR 0009 · **Complementado por:** ADR 0014

## Contexto

A CLI (e, depois, o servidor MCP e a exportação) precisa ler os dados do app sem a sessão por cookie. O critério do épico 8 manda que nenhuma interface além da web grave fechamento. O ADR 0009 já fixa que toda rota nasce protegida pelo `proxy.ts`.

## Decisão

- Tabela própria `api_keys`, com o SHA-256 da chave (256 bits aleatórios, o que dispensa hash lento), o prefixo de 8 caracteres, o escopo (`CHECK scope = 'read'`), o último uso e a revogação. O valor completo aparece uma única vez, na criação.
- O escopo `read` vale por uma lista explícita de método e rota (`GET` em `/api/hoje`, `/api/posicoes`, `/api/evolucao`, `/api/plano/fechamentos` e `/api/plano/fechamentos/:competence`), comparando o caminho inteiro. Qualquer outra combinação com chave responde 403.
- `Authorization: Bearer` é checado no `proxy.ts` e conferido de novo no handler (`readRequestUserId`). Um `Bearer` presente exclui o cookie: o resultado não depende de qual credencial valeria mais.
- Criar e revogar chaves só aceita sessão (`/api/chaves`, seção "Chaves de API" de `/perfil`).
- O limite de chaves inválidas usa a tabela `rate_limit` (chave `api-key:<ip>`, janela fixa de 60 segundos, 10 tentativas), com incremento atômico, como o ADR 0009 pede para sobreviver a reinício.
- A CLI roda do repositório, com `fetch` nativo, `redirect: "error"` e a chave só por variável de ambiente.

## Alternativas consideradas

| Alternativa                                   | Por que não                                                                                          |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Plugin de API key do Better Auth              | Dependência nova, com permissões e cotas sem uso; a opção que simula sessão é desaconselhada.         |
| Liberar todo `GET` para chave                 | Abriria cada rota futura sem revisão.                                                                |
| O proxy repassar o usuário num cabeçalho      | Poderia ser forjado se o proxy fosse contornado.                                                     |
| Tentar a chave e depois a sessão              | Esconderia uma chave inválida.                                                                       |
| Apagar a linha ao revogar                     | Perde o registro.                                                                                    |
| Opção `--key` na CLI                          | Ficaria no histórico do terminal e na lista de processos.                                            |

## Consequências

- Uma chave vazada dá leitura do patrimônio, das posições e dos fechamentos até ser revogada; não há validade automática.
- Rota nova que deva aceitar chave exige alterar `server/api-keys/access.ts` e o teste da lista.
- Sem IP válido em `x-forwarded-for`, todas as requisições com chave dividem um só limite (ADR 0009).
- O `clearSignInRateLimit` do e2e apaga a tabela `rate_limit` inteira, inclusive os contadores das chaves.
