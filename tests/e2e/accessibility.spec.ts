import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { FIRST_LESSON_PATH } from "./helpers/lessons";
import { clearSignInRateLimit } from "./helpers/rate-limit";

const PATHS = [
  "/",
  "/carteira",
  "/plano",
  "/sinais",
  "/evolucao",
  "/financas",
  "/aprender",
  "/aprender/quiz",
  FIRST_LESSON_PATH,
];
const THEMES = ["light", "dark"] as const;
// WCAG 2.x níveis A e AA (RNF-06). Nenhuma regra é desligada e nenhum seletor é excluído.
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const NAV_LABELS = ["Hoje", "Carteira", "Plano", "Sinais", "Aprender"];

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
}

test.beforeEach(async ({ page }) => {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
});

for (const theme of THEMES) {
  test(`acessibilidade: as telas sem violação WCAG A e AA no tema ${theme} (RNF-06)`, async ({
    page,
  }) => {
    await setTheme(page, theme);
    for (const path of PATHS) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const { violations } = await new AxeBuilder({ page })
          .withTags(WCAG_TAGS)
          .analyze();
        const report = violations.map(
          (violation) =>
            `${violation.id} (${violation.impact}): ${violation.nodes
              .map((node) => node.target.join(" "))
              .join(" | ")}`,
        );
        expect(report, `${path} no tema ${theme}`).toEqual([]);
      });
    }
  });

  test(`teclado: Tab percorre a navegação principal com foco visível no tema ${theme} (RNF-06)`, async ({
    page,
  }) => {
    await setTheme(page, theme);
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Principal" });
    const focused: string[] = [];
    // O foco chega aos cinco itens em ordem; o que vem antes da navegação não conta.
    for (
      let step = 0;
      step < 40 && focused.length < NAV_LABELS.length;
      step++
    ) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el) return null;
        const style = getComputedStyle(el);
        return {
          inNav: Boolean(el.closest('nav[aria-label="Principal"]')),
          label: (el.textContent ?? "").trim(),
          outline:
            style.outlineStyle !== "none" && style.outlineWidth !== "0px",
          shadow: style.boxShadow !== "none",
        };
      });
      if (!info?.inNav) continue;
      expect(info.outline || info.shadow, `foco em ${info.label}`).toBe(true);
      focused.push(info.label);
    }
    expect(
      focused.map((label) => NAV_LABELS.find((l) => label.includes(l))),
    ).toEqual(NAV_LABELS);
    await expect(nav.getByRole("link")).toHaveCount(NAV_LABELS.length);
  });
}
