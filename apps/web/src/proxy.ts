import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "./server/auth/auth";

export type SessionLookup = (headers: Headers) => Promise<unknown | null>;

// Rotas abertas sem sessão. Toda rota nova nasce protegida (ADR 0009).
const publicPrefixes = ["/api/auth", "/api/saude", "/api/jobs", "/_next"];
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

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    { erro: { codigo: code, mensagem: message } },
    { status },
  );
}

async function defaultLookup(headers: Headers) {
  return getAuth().api.getSession({ headers });
}

export function createProxy(lookup: SessionLookup) {
  return async function proxy(request: NextRequest): Promise<NextResponse> {
    const { pathname } = request.nextUrl;
    const isLoginPage = pathname === "/entrar";

    if (isPublic(pathname) && !isLoginPage) {
      return NextResponse.next();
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
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return errorResponse(401, "nao_autenticado", "Entre para continuar.");
    }
    return NextResponse.redirect(new URL("/entrar", request.url));
  };
}

export const proxy = createProxy(defaultLookup);

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
