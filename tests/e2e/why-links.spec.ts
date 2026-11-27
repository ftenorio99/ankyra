import { expect, test } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "./helpers/selic";

/** Tela, lição de destino e título que a lição mostra no `h1` (SPEC-81). */
const SCREENS = [
  ["/", "07-operando-a-carteira", "Operando a carteira"],
  ["/carteira", "06-a-carteira-ancora", "A Carteira Âncora"],
  ["/plano", "07-operando-a-carteira", "Operando a carteira"],
  ["/sinais", "05-regras-de-gestao-testadas", "Regras de gestão testadas"],
  ["/evolucao", "02-como-testar-sem-se-enganar", "Como testar sem se enganar"],
] as const;

const WHY = /^Por quê\?/;

test.describe("com sessão", () => {
  // Devolve a base como estava para os outros arquivos do e2e.
  test.afterEach(async ({ page }) => {
    await page.request.put("/api/posicoes", { data: { positions: [] } });
    await removeSelicToday();
  });

  test("em cada tela, o único link 'Por quê?' abre a lição da regra (CA8)", async ({
    page,
  }) => {
    // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
    await clearSignInRateLimit();
    await signIn(page);
    await seedSelicToday();
    const saved = await page.request.put("/api/posicoes", {
      data: {
        positions: [
          { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
          { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
        ],
      },
    });
    expect(saved.ok()).toBe(true);

    for (const [path, slug, title] of SCREENS) {
      await test.step(path, async () => {
        await page.goto(path);
        const link = page.getByRole("link", { name: WHY });
        await expect(link).toHaveCount(1);
        await expect(link).toHaveAccessibleName(`Por quê? ${title}`);
        await link.click();
        await expect(page).toHaveURL(`/aprender/${slug}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      });
    }
  });
});

test("sem sessão, as telas e a lição levam a /entrar, sem link 'Por quê?' (CA9)", async ({
  page,
}) => {
  const paths = [
    ...SCREENS.map(([path]) => path),
    "/aprender/07-operando-a-carteira",
  ];
  for (const path of paths) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/entrar(\?|$)/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("link", { name: WHY })).toHaveCount(0);
    });
  }
});
