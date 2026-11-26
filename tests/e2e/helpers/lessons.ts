import { readdirSync } from "node:fs";
import { resolve } from "node:path";

/** Slugs das lições, na ordem dos arquivos de `content/aprender/`. */
export const LESSON_SLUGS = readdirSync(
  resolve(__dirname, "../../../content/aprender"),
)
  .filter((name) => name.endsWith(".md"))
  .sort()
  .map((name) => name.slice(0, -".md".length));

export const FIRST_LESSON_PATH =
  "/aprender/01-o-desafio-do-investidor-brasileiro";
