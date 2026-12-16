// Rotas liberadas para chave de API (SPEC-95, SPEC-96). A lista é explícita e
// compara método e caminho inteiro: uma rota nova nasce fechada para chave,
// mesmo sendo `GET`. A simulação é a única que não é `GET`: ela calcula o plano
// e não grava nada (ADR 0014).
type AllowedRoute = { method: "GET" | "POST"; path: RegExp };

const ALLOWED_ROUTES: readonly AllowedRoute[] = [
  { method: "GET", path: /^\/api\/hoje$/ },
  { method: "GET", path: /^\/api\/posicoes$/ },
  { method: "GET", path: /^\/api\/evolucao$/ },
  { method: "GET", path: /^\/api\/plano\/fechamentos$/ },
  { method: "GET", path: /^\/api\/plano\/fechamentos\/[^/]+$/ },
  { method: "POST", path: /^\/api\/plano\/simular$/ },
];

/** `true` só para o par método e rota liberado para chave. */
export function isApiKeyRouteAllowed(
  method: string,
  pathname: string,
): boolean {
  return ALLOWED_ROUTES.some(
    (route) => route.method === method && route.path.test(pathname),
  );
}
