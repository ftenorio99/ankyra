import { NextResponse } from "next/server";

/** Rota de saúde (`/api/saude`): confirma que a aplicação está de pé. */
export function GET() {
  return NextResponse.json({ ok: true });
}
