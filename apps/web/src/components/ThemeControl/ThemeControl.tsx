"use client";

import { useState } from "react";
import { THEME_COOKIE, type Theme } from "../../lib/theme";
import { Selector } from "../Selector/Selector";

type Choice = Theme | "system";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Troca o tema na hora e guarda a escolha no cookie `theme`. "Sistema" apaga o cookie. */
export function ThemeControl({ initial }: { initial?: Theme }) {
  const [choice, setChoice] = useState<Choice>(initial ?? "system");

  function apply(next: string) {
    const value = next as Choice;
    setChoice(value);
    const root = document.documentElement;
    if (value === "system") {
      document.cookie = `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`;
      delete root.dataset.theme;
    } else {
      document.cookie = `${THEME_COOKIE}=${value}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
      root.dataset.theme = value;
    }
  }

  return (
    <Selector
      legend="Tema"
      name="theme"
      value={choice}
      onChange={apply}
      options={[
        { value: "system", label: "Sistema" },
        { value: "light", label: "Claro" },
        { value: "dark", label: "Escuro" },
      ]}
    />
  );
}
