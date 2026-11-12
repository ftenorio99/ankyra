import { describe, expect, it } from "vitest";
import { identity } from "../src";

describe("identity", () => {
  it("devolve o mesmo valor recebido", () => {
    expect(identity(42)).toBe(42);
    const obj = { a: 1 };
    expect(identity(obj)).toBe(obj);
  });
});
