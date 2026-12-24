"use client";

import { useState } from "react";
import {
  ThemeControl,
  type Choice,
} from "../../../components/ThemeControl/ThemeControl";
import type { Theme } from "../../../lib/theme";
import { PERFIL_TEXT } from "./perfil-text";
import styles from "./perfil.module.css";

/**
 * Tema do Perfil: o `ThemeControl` aplica a escolha na hora, e aqui ela também
 * vai para `preferences.theme` no banco. Falha mostra a mensagem e mantém a
 * escolha na tela.
 */
export function ThemeSettings({ initial }: { initial?: Theme }) {
  const [failed, setFailed] = useState(false);

  async function save(choice: Choice) {
    setFailed(false);
    try {
      const response = await fetch("/api/preferencias", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: choice }),
      });
      if (!response.ok) setFailed(true);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <ThemeControl initial={initial} onChange={save} legendHidden />
      {failed ? (
        <p role="alert" className={styles.error}>
          {PERFIL_TEXT.themeFailed}
        </p>
      ) : null}
    </>
  );
}
