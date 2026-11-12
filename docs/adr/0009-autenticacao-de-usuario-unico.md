# ADR 0009: Autenticação de usuário único com Better Auth

**Status:** aceito · **Data:** 2026-11-11 · **Origem:** issue #2

## Contexto

O app guarda dados financeiros de uma só pessoa (RNF-05) e exige sessão por cookie seguro e senha com hash forte (RF-60, RNF-04). O ADR 0002 já escolheu o Better Auth. Falta definir como garantir um único usuário, onde guardar o limite de tentativas e como proteger as rotas.

## Decisão

O cadastro fica aberto só enquanto não existe usuário, por duas camadas: um hook de criação do Better Auth que recusa com `403` e um índice único em `user` que impede a corrida entre dois cadastros. O limite de tentativas de entrada usa o `rateLimit` do Better Auth com armazenamento em banco. As rotas são protegidas por `proxy.ts` do Next.js 16, que valida a sessão no banco.

## Alternativas consideradas

| Alternativa                     | Por que não                                            |
| ------------------------------- | ------------------------------------------------------ |
| `disableSignUp` do Better Auth  | Fecha o cadastro sempre, inclusive o primeiro acesso.  |
| Só o hook, sem índice           | Duas requisições simultâneas no banco vazio passariam. |
| Limite de tentativas na memória | Reiniciar o servidor zera a contagem.                  |
| Checar a sessão em cada layout  | Uma rota nova sem a checagem ficaria aberta.           |

## Consequências

- Toda rota nova nasce protegida; para liberar uma, é preciso alterar a lista do `proxy`.
- O índice `single_user` é a única mudança nas tabelas padrão do Better Auth e precisa sobreviver a atualizações da biblioteca.
- Os testes de autenticação dependem do Postgres do Compose, local e no CI.
- O limite de tentativas usa o último IP de `x-forwarded-for` (o que o proxy do deploy acrescenta) e, sem IP válido, um balde único. O deploy precisa pôr o app atrás de um proxy que sobrescreva esse cabeçalho; sem proxy, quem controla o cabeçalho escolhe o balde. O cookie de sessão só leva `Secure` com `BETTER_AUTH_URL` em `https`.
