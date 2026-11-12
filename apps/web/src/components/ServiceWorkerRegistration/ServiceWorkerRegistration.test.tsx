// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceWorkerRegistration } from "./ServiceWorkerRegistration";

const register = vi.fn(() => Promise.resolve({}));

afterEach(() => {
  register.mockClear();
});

Object.defineProperty(navigator, "serviceWorker", {
  configurable: true,
  value: { register },
});

describe("ServiceWorkerRegistration (CA5)", () => {
  it("registra /sw.js quando habilitado (produção)", () => {
    render(<ServiceWorkerRegistration enabled />);
    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("não registra fora de produção", () => {
    render(<ServiceWorkerRegistration enabled={false} />);
    expect(register).not.toHaveBeenCalled();
  });
});
