import { describe, expect, it } from "vitest";
import { parseTheme } from "./theme";

describe("parseTheme", () => {
  it("aceita só light e dark", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme(undefined)).toBeUndefined();
    expect(parseTheme("")).toBeUndefined();
    expect(parseTheme("DARK")).toBeUndefined();
    expect(parseTheme("system")).toBeUndefined();
  });
});
