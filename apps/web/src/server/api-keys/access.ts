// Rotas liberadas para chave de API (SPEC-95). A lista é explícita e compara o
// caminho inteiro: uma rota nova nasce fechada para chave, mesmo sendo `GET`.
const READ_ROUTES: readonly RegExp[] = [
  /^\/api\/hoje$/,
  /^\/api\/posicoes$/,
  /^\/api\/evolucao$/,
  /^\/api\/plano\/fechamentos$/,
  /^\/api\/plano\/fechamentos\/[^/]+$/,
];

/** `true` só para `GET` numa das rotas de leitura liberadas. */
export function isApiKeyRouteAllowed(
  method: string,
  pathname: string,
): boolean {
  return method === "GET" && READ_ROUTES.some((route) => route.test(pathname));
}
