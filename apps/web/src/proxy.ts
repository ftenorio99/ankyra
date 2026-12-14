import { NextResponse, type NextRequest } from "next/server";
import { defaultApiKeyAuthenticator } from "./server/api-keys/deps";
import type {
  ApiKeyDecision,
  ApiKeyRequest,
} from "./server/api-keys/authenticate";
import { readBearer } from "./server/api-keys/key";
import { clientIpOf, getAuth } from "./server/auth/auth";
import { findLesson } from "./server/lessons/lesson-files";

export type SessionLookup = (headers: Headers) => Promise<unknown | null>;

// Rotas abertas sem sessão. Toda rota nova nasce protegida (ADR 0009).
const publicPrefixes = [
  "/api/auth",
  "/api/saude",
  "/api/jobs",
  "/api/open-finance/webhook",
  "/_next",
];
const publicFiles = [
  "/favicon.ico",
  "/manifest.webmanifest",
  "/manifest.json",
  "/robots.txt",
  // O service worker é buscado pelo navegador antes do login (RF-62).
  "/sw.js",
];
// Ícones do PWA: `/icon/<id>` (generateImageMetadata), `/apple-icon` e variações com extensão.
const publicIconPattern =
  /^\/(icon|apple-icon)(\.[a-z0-9]+)?(\/[\w-]+)?$|^\/icons\//;

function isPublic(pathname: string): boolean {
  return (
    pathname === "/entrar" ||
    publicFiles.includes(pathname) ||
    publicIconPattern.test(pathname) ||
    publicPrefixes.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  );
}

// Toda página abaixo de `/aprender` é uma lição. Uma página fixa nova nesse
// caminho precisa ser liberada aqui, senão responde 404.
const lessonPagePattern = /^\/aprender\/([^/]+)\/?$/;

/**
 * O `loading.tsx` do grupo `(app)` começa a resposta antes de a página rodar, e
 * um `notFound()` tardio sairia com status 200: a lição inexistente é barrada
 * aqui (SPEC-78). Se os arquivos não puderem ser lidos, a página decide.
 */
function isUnknownLessonPage(pathname: string): boolean {
  const slug = lessonPagePattern.exec(pathname)?.[1];
  if (slug === undefined || slug === "quiz" || slug === "glossario")
    return false;
  try {
    return findLesson(slug) === null;
  } catch {
    return false;
  }
}

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    { erro: { codigo: code, mensagem: message } },
    { status },
  );
}

async function defaultLookup(headers: Headers) {
  return getAuth().api.getSession({ headers });
}

export type ApiKeyCheck = (request: ApiKeyRequest) => Promise<ApiKeyDecision>;

// Os códigos não dizem por que a chave falhou (inexistente, revogada, malformada).
function apiKeyFailure(decision: ApiKeyDecision): NextResponse | null {
  switch (decision.status) {
    case "ok":
      return null;
    case "invalid":
      return errorResponse(401, "chave-invalida", "Chave de API inválida.");
    case "forbidden":
      return errorResponse(
        403,
        "chave-sem-permissao",
        "A chave de API não permite esta operação.",
      );
    case "blocked": {
      const response = errorResponse(
        429,
        "muitas-tentativas",
        "Muitas tentativas com chave inválida. Tente de novo em instantes.",
      );
      response.headers.set("Retry-After", String(decision.retryAfter));
      return response;
    }
    case "unavailable":
      return errorResponse(
        503,
        "indisponivel",
        "Serviço indisponível. Tente de novo em instantes.",
      );
  }
}

export function createProxy(lookup: SessionLookup, checkApiKey?: ApiKeyCheck) {
  return async function proxy(request: NextRequest): Promise<NextResponse> {
    const { pathname } = request.nextUrl;
    const isLoginPage = pathname === "/entrar";

    if (isPublic(pathname) && !isLoginPage) {
      return NextResponse.next();
    }

    // Uma requisição com `Bearer` a `/api/*` nunca recorre ao cookie (SPEC-95).
    const bearer = readBearer(request.headers);
    if (
      checkApiKey !== undefined &&
      bearer !== undefined &&
      pathname.startsWith("/api/")
    ) {
      let decision: ApiKeyDecision;
      try {
        decision = await checkApiKey({
          method: request.method,
          pathname,
          ip: clientIpOf(request.headers),
          bearer,
        });
      } catch {
        decision = { status: "unavailable" };
      }
      return apiKeyFailure(decision) ?? NextResponse.next();
    }

    let session: unknown | null;
    try {
      session = await lookup(request.headers);
    } catch {
      // Sem detalhe do erro: ele poderia expor o banco ou dados pessoais.
      return errorResponse(
        503,
        "indisponivel",
        "Serviço indisponível. Tente de novo em instantes.",
      );
    }

    if (isLoginPage) {
      return session
        ? NextResponse.redirect(new URL("/", request.url))
        : NextResponse.next();
    }
    if (session) {
      // Um caminho sem rota: o Next responde com a página de não encontrado e 404.
      return isUnknownLessonPage(pathname)
        ? NextResponse.rewrite(new URL("/_licao-inexistente", request.url))
        : NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return errorResponse(401, "nao_autenticado", "Entre para continuar.");
    }
    return NextResponse.redirect(new URL("/entrar", request.url));
  };
}

export const proxy = createProxy(defaultLookup, (request) =>
  defaultApiKeyAuthenticator()(request),
);

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
