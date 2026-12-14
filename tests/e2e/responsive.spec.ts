import { expect, test } from "@playwright/test";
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
const WIDTHS = [360, 390, 768, 1280];

test("responsivo: as telas não rolam na horizontal em 360, 390, 768 e 1280 px (RNF-07)", async ({
  page,
}) => {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of PATHS) {
      await test.step(`${path} em ${width} px`, async () => {
        await page.goto(path);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, `${path} em ${width} px`).toBeLessThanOrEqual(0);
      });
    }
  }
});
