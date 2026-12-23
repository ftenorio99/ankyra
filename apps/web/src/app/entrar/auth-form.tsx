"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PrimaryButton } from "../../components";
import { authClient } from "../auth-client";
import styles from "./entrar.module.css";

type Mode = "sign-up" | "sign-in";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    setError(null);
    setPending(true);
    // A mensagem de erro já chega em português do handler de /api/auth/*.
    const result =
      mode === "sign-up"
        ? await authClient.signUp.email({ email, password, name: "Usuário" })
        : await authClient.signIn.email({ email, password });
    setPending(false);
    if (result.error) {
      setError(
        result.error.message ??
          "Não foi possível concluir. Tente de novo em instantes.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      <label className={styles.field}>
        <span className={styles.labelText}>E-mail</span>
        <input
          className={styles.input}
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </label>
      <label className={styles.field}>
        <span className={styles.labelText}>Senha</span>
        <input
          className={styles.input}
          name="password"
          type="password"
          autoComplete={
            mode === "sign-up" ? "new-password" : "current-password"
          }
          minLength={mode === "sign-up" ? 12 : undefined}
          required
        />
      </label>
      <PrimaryButton type="submit" disabled={pending} className={styles.submit}>
        {mode === "sign-up" ? "Criar acesso" : "Entrar"}
      </PrimaryButton>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </form>
  );
}
