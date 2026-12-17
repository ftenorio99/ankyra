import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("manifesto do PWA (CA3)", () => {
  const data = manifest();

  it("declara nome, standalone e start_url", () => {
    expect(data.name).toBe("Ankyra");
    expect(data.short_name).toBe("Ankyra");
    // A descrição cita a metodologia, que continua Carteira Âncora (SPEC-32).
    expect(data.description).toBe("Apoio à decisão para a Carteira Âncora.");
    expect(data.display).toBe("standalone");
    expect(data.start_url).toBe("/");
    expect(data.background_color).toBe("#F7E7C6");
    expect(data.theme_color).toBe("#F7E7C6");
  });

  it("traz ícones de 192 e 512 px e um maskable", () => {
    const icons = data.icons ?? [];
    expect(icons.map((icon) => icon.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512"]),
    );
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    for (const icon of icons) {
      expect(icon.src).toMatch(
        /^\/icons\/ankyra-icone-(192|512|maskable-512)\.png$/,
      );
      expect(
        existsSync(resolve(__dirname, "../../public", icon.src.slice(1))),
      ).toBe(true);
    }
  });
});
