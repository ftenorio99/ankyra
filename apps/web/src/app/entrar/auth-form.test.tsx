// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

const replace = vi.fn();
const refresh = vi.fn();
const signInEmail = vi.fn();
const signUpEmail = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("../auth-client", () => ({
  authClient: {
    signIn: { email: (...args: unknown[]) => signInEmail(...args) },
    signUp: { email: (...args: unknown[]) => signUpEmail(...args) },
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AuthForm", () => {
  it("mantém rótulos, tipos e campos do modo entrar (CA2)", () => {
    render(<AuthForm mode="sign-in" />);
    expect(screen.getByLabelText("E-mail")).toHaveAttribute("type", "email");
    const password = screen.getByLabelText("Senha");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(password).toHaveAttribute("required");
    expect(screen.getByRole("button", { name: "Entrar" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it("no modo criar acesso usa senha nova com mínimo de 12 caracteres (CA2)", () => {
    render(<AuthForm mode="sign-up" />);
    const password = screen.getByLabelText("Senha");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(password).toHaveAttribute("minlength", "12");
    expect(
      screen.getByRole("button", { name: "Criar acesso" }),
    ).toBeInTheDocument();
  });

  it("mostra o erro em role=alert e reabilita o botão (CA3)", async () => {
    const user = userEvent.setup();
    signInEmail.mockResolvedValueOnce({
      error: { message: "E-mail ou senha incorretos." },
    });
    render(<AuthForm mode="sign-in" />);
    await user.type(screen.getByLabelText("E-mail"), "smoke@exemplo.com");
    await user.type(screen.getByLabelText("Senha"), "senha-errada");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "E-mail ou senha incorretos.",
    );
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("em erro durante o envio, desabilita o botão até a resposta (CA3)", async () => {
    const user = userEvent.setup();
    let resolveSignIn: (value: { error: { message: string } }) => void = () =>
      undefined;
    signInEmail.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSignIn = resolve;
      }),
    );
    render(<AuthForm mode="sign-in" />);
    await user.type(screen.getByLabelText("E-mail"), "smoke@exemplo.com");
    await user.type(screen.getByLabelText("Senha"), "senha-errada");
    const button = screen.getByRole("button", { name: "Entrar" });
    await user.click(button);
    expect(button).toBeDisabled();
    resolveSignIn({ error: { message: "E-mail ou senha incorretos." } });
    await waitFor(() => expect(button).toBeEnabled());
  });

  it("no sucesso do cadastro chama signUp e redireciona para / (CA2)", async () => {
    const user = userEvent.setup();
    signUpEmail.mockResolvedValueOnce({});
    render(<AuthForm mode="sign-up" />);
    await user.type(screen.getByLabelText("E-mail"), "novo@exemplo.com");
    await user.type(screen.getByLabelText("Senha"), "senha-bem-longa-123");
    await user.click(screen.getByRole("button", { name: "Criar acesso" }));
    await waitFor(() =>
      expect(signUpEmail).toHaveBeenCalledWith({
        email: "novo@exemplo.com",
        password: "senha-bem-longa-123",
        name: "Usuário",
      }),
    );
    expect(replace).toHaveBeenCalledWith("/");
    expect(refresh).toHaveBeenCalled();
  });
});
