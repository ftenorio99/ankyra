import { describe, expect, it } from "vitest";
import * as marketData from "../src";

describe("@ankyra/market-data", () => {
  it("o workspace está de pé", () => {
    expect(marketData).toBeDefined();
  });
});
