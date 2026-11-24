import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";

const SCREENS = [
  { path: "/", title: "Hoje · Ankyra" },
  { path: "/carteira", title: "Carteira · Ankyra" },
  { path: "/plano", title: "Plano · Ankyra" },
  { path: "/sinais", title: "Sinais · Ankyra" },
  { path: "/evolucao", title: "Evolução · Ankyra" },
  { path: "/aprender", title: "Aprender · Ankyra" },
];
const NAV_ITEMS = [
  { label: "Hoje", path: "/" },
  { label: "Carteira", path: "/carteira" },
  { label: "Plano", path: "/plano" },
  { label: "Sinais", path: "/sinais" },
  { label: "Aprender", path: "/aprender" },
];
// --bg dos dois temas (DESIGN.md).
const LIGHT_BG = "rgb(255, 255, 255)";
const DARK_BG = "rgb(15, 17, 19)";

const bodyBackground = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

async function setThemeCookie(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
}

test.describe.configure({ mode: "serial" });

test("smoke: login, seis telas, navegação, tema, layout e PWA", async ({
  page,
}) => {
  await test.step("cria o acesso e entra", async () => {
    await signIn(page);
  });

  await test.step("CA8: as seis telas abrem com título e, menos Hoje, Carteira, Plano e Sinais, rótulo de exemplo", async () => {
    for (const screen of SCREENS) {
      await page.goto(screen.path);
      await expect(page).toHaveTitle(screen.title);
      // A Hoje (SPEC-48), a Carteira (#45), o Plano (#46) e os Sinais (SPEC-49) leem dados reais e não levam o rótulo de exemplo.
      const example = page.getByText("valores de exemplo");
      if (
        screen.path === "/" ||
        screen.path === "/carteira" ||
        screen.path === "/plano" ||
        screen.path === "/sinais"
      )
        await expect(example).toHaveCount(0);
      else await expect(example).toBeVisible();
    }
  });

  await test.step("CA2: Evolução → abre /evolucao e ← Hoje volta", async () => {
    await page.goto("/");
    await page.getByRole("link", { name: /Evolução/ }).click();
    await expect(page).toHaveURL("/evolucao");
    await page.locator("main").getByRole("link", { name: /Hoje/ }).click();
    await expect(page).toHaveURL("/");
  });

  await test.step("CA1: navegar marca o item ativo e preserva o tema escuro, sem recarregar", async () => {
    await page.goto("/");
    await setThemeCookie(page, "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await bodyBackground(page)).toBe(DARK_BG);
    // Marca na janela: some se a navegação recarregar a página inteira.
    await page.evaluate(() => {
      (window as unknown as { smokeMarker: boolean }).smokeMarker = true;
    });
    const nav = page.getByRole("navigation", { name: "Principal" });
    for (const item of [...NAV_ITEMS.slice(1), ...NAV_ITEMS.slice(0, 1)]) {
      await nav.getByRole("link", { name: item.label }).click();
      await expect(page).toHaveURL(item.path);
      await expect(nav.getByRole("link", { name: item.label })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(await bodyBackground(page)).toBe(DARK_BG);
    }
    expect(
      await page.evaluate(
        () => (window as unknown as { smokeMarker?: boolean }).smokeMarker,
      ),
    ).toBe(true);
  });

  await test.step("tema claro pelo cookie e escuro pelo sistema", async () => {
    await setThemeCookie(page, "light");
    await page.reload();
    expect(await bodyBackground(page)).toBe(LIGHT_BG);
    await page.context().clearCookies({ name: "theme" });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    expect(await bodyBackground(page)).toBe(DARK_BG);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    expect(await bodyBackground(page)).toBe(LIGHT_BG);
  });

  await test.step("CA6: sem rolagem horizontal em 360, 768 e 1440 px", async () => {
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const screen of SCREENS) {
        await page.goto(screen.path);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, `${screen.path} em ${width} px`).toBeLessThanOrEqual(
          0,
        );
      }
    }
  });

  await test.step("CA7: em 1440 px a navegação fica no topo e o conteúdo numa coluna de até 560 px", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const nav = await page
      .getByRole("navigation", { name: "Principal" })
      .boundingBox();
    const main = await page.locator("main").boundingBox();
    expect(nav && main).toBeTruthy();
    if (!nav || !main) return;
    expect(nav.y).toBeLessThan(main.y);
    expect(main.width).toBeLessThanOrEqual(560);
    expect(Math.abs(main.x - (1440 - main.width) / 2)).toBeLessThanOrEqual(1);
  });

  await test.step("no celular a navegação fica na base da tela", async () => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    const nav = await page
      .getByRole("navigation", { name: "Principal" })
      .boundingBox();
    expect(nav).toBeTruthy();
    if (!nav) return;
    expect(Math.round(nav.y + nav.height)).toBeGreaterThanOrEqual(739);
  });

  await test.step("CA3 e CA5: link do manifesto e service worker registrado", async () => {
    await page.goto("/");
    const href = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");
    expect(href).toBe("/manifest.webmanifest");
    const manifest = await page.request.get(href ?? "");
    expect(manifest.ok()).toBe(true);
    expect((await manifest.json()).display).toBe("standalone");
    const scriptUrl = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.active?.scriptURL ?? "";
    });
    expect(new URL(scriptUrl).pathname).toBe("/sw.js");
  });
});
