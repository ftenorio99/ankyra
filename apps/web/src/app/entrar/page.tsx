import { count } from "drizzle-orm";
import { getDb } from "../../db/client";
import { user } from "../../db/schema";
import { AuthForm } from "./auth-form";

// Depende do banco a cada acesso: sem usuário mostra "Criar acesso", com usuário só "Entrar".
export const dynamic = "force-dynamic";

export default async function EntrarPage() {
  const [row] = await getDb().select({ total: count() }).from(user);
  const mode = (row?.total ?? 0) === 0 ? "sign-up" : "sign-in";
  return (
    <main>
      <h1>{mode === "sign-up" ? "Criar acesso" : "Entrar"}</h1>
      <AuthForm mode={mode} />
    </main>
  );
}
