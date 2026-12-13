import { describe, expect, it } from "vitest";
import { messageFor } from "./messages";

describe("mensagens de erro da autenticação", () => {
  it("403 de origem inválida não é exibido como cadastro encerrado", () => {
    expect(messageFor(403, "INVALID_ORIGIN")).toBe(
      "Este não é o endereço do app. Abra o endereço correto e tente de novo.",
    );
  });

  it("403 sem código conhecido não promete que o cadastro encerrou", () => {
    expect(messageFor(403)).toBe("Ação não permitida.");
  });

  it("o cadastro encerrado mantém a mensagem própria", () => {
    expect(messageFor(403, "SIGN_UP_CLOSED")).toBe(
      "O cadastro está encerrado.",
    );
  });

  it("os códigos de validação continuam com a mensagem específica", () => {
    expect(messageFor(400, "PASSWORD_TOO_SHORT")).toBe(
      "A senha precisa ter pelo menos 12 caracteres.",
    );
    expect(messageFor(400, "INVALID_EMAIL")).toBe("Informe um e-mail válido.");
    expect(messageFor(400)).toBe("Confira os dados informados.");
  });
});
