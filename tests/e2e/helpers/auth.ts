import { expect, type Page } from "@playwright/test";

// Credenciais fictícias do banco descartável do e2e.
export const E2E_USER = {
  email: "smoke@exemplo.com",
  password: "senha-do-smoke-123",
};

/** Cria o acesso no primeiro uso (banco novo) ou entra, e espera a tela Hoje. */
export async function signIn(page: Page) {
  await page.goto("/entrar");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/Criar acesso|Entrar/);
  const signUp = (await heading.textContent())?.includes("Criar acesso");
  await page.getByLabel("E-mail").fill(E2E_USER.email);
  await page.getByLabel("Senha").fill(E2E_USER.password);
  await page
    .getByRole("button", { name: signUp ? "Criar acesso" : "Entrar" })
    .click();
  await expect(page).toHaveURL("/");
}
