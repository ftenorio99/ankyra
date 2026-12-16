// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiKeyDto } from "../../../server/contracts/api-keys";
import { ApiKeysSection } from "./api-keys-section";

const KEY = `ank_${"A".repeat(43)}`;
const LISTED: ApiKeyDto = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "notebook",
  prefix: "ank_AAAA",
  scope: "read",
  createdAt: "2026-12-14T15:00:00.000Z",
  lastUsedAt: null,
};

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => fetchMock.mockReset());

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe("Chaves de API no Perfil (SPEC-95 CA15, CA16)", () => {
  it("SPEC-96 CA15: o texto diz que a chave lê e simula, sem gravar, pela CLI ou por um cliente MCP", () => {
    render(<ApiKeysSection initialKeys={[]} />);
    expect(
      screen.getByText(
        "Uma chave lê os seus dados e simula o plano do mês, sem gravar nada, pela linha de comando ou por um cliente MCP.",
      ),
    ).toBeInTheDocument();
  });

  it("CA15: sem chaves, mostra a frase de lista vazia", () => {
    render(<ApiKeysSection initialKeys={[]} />);
    expect(screen.getByText("Nenhuma chave criada.")).toBeInTheDocument();
  });

  it("CA15: lista nome, prefixo, criação e 'Nunca usada' quando o uso é nulo", () => {
    render(
      <ApiKeysSection
        initialKeys={[
          LISTED,
          {
            ...LISTED,
            id: "00000000-0000-4000-8000-000000000002",
            name: "celular",
            lastUsedAt: "2026-12-14T16:00:00.000Z",
          },
        ]}
      />,
    );
    expect(screen.getByText(/notebook \(ank_AAAA…\)/)).toBeInTheDocument();
    expect(screen.getByText(/Nunca usada/)).toBeInTheDocument();
    expect(screen.getAllByText(/Criada em 14 de dez 2026/)).toHaveLength(2);
    expect(screen.getByText(/Último uso 14 de dez 2026/)).toBeInTheDocument();
  });

  it("CA15: criar mostra a chave completa com o aviso e a põe na lista sem o valor", async () => {
    fetchMock.mockResolvedValueOnce(
      json(201, { ...LISTED, name: "tablet", key: KEY }),
    );
    render(<ApiKeysSection initialKeys={[]} />);
    await userEvent.type(screen.getByLabelText("Nome da chave"), "  tablet ");
    await userEvent.click(screen.getByRole("button", { name: "Criar chave" }));

    expect(await screen.findByText(KEY)).toBeInTheDocument();
    expect(
      screen.getByText("Copie a chave agora. Ela não será mostrada de novo."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copiar chave" })).toBeVisible();
    expect(screen.getByText(/tablet \(ank_AAAA…\)/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/chaves");
    expect(JSON.parse(String(init.body))).toEqual({ name: "tablet" });
  });

  it("CA15: ao recarregar (nova montagem com a lista do servidor), a chave completa some", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { ...LISTED, key: KEY }));
    const { unmount } = render(<ApiKeysSection initialKeys={[]} />);
    await userEvent.type(screen.getByLabelText("Nome da chave"), "notebook");
    await userEvent.click(screen.getByRole("button", { name: "Criar chave" }));
    expect(await screen.findByText(KEY)).toBeInTheDocument();
    unmount();
    render(<ApiKeysSection initialKeys={[LISTED]} />);
    expect(screen.queryByText(KEY)).toBeNull();
  });

  it("CA15: o botão copia a chave para a área de transferência", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { ...LISTED, key: KEY }));
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    render(<ApiKeysSection initialKeys={[]} />);
    await user.type(screen.getByLabelText("Nome da chave"), "notebook");
    await user.click(screen.getByRole("button", { name: "Criar chave" }));
    await user.click(
      await screen.findByRole("button", { name: "Copiar chave" }),
    );
    expect(writeText).toHaveBeenCalledWith(KEY);
    expect(await screen.findByText("Chave copiada.")).toBeInTheDocument();
  });

  it("CA16: nome vazio não envia e mostra mensagem em português", async () => {
    render(<ApiKeysSection initialKeys={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Criar chave" }));
    expect(
      screen.getByText("Informe um nome de 1 a 60 caracteres."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("CA16: falha ao criar mostra mensagem e mantém a lista", async () => {
    fetchMock.mockResolvedValueOnce(json(503, { erro: {} }));
    render(<ApiKeysSection initialKeys={[LISTED]} />);
    await userEvent.type(screen.getByLabelText("Nome da chave"), "outra");
    await userEvent.click(screen.getByRole("button", { name: "Criar chave" }));
    expect(
      await screen.findByText(
        "Não foi possível criar a chave agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/notebook/)).toBeInTheDocument();
  });

  it("CA16: revogar pede confirmação antes de enviar; confirmada, a chave sai da lista", async () => {
    fetchMock.mockResolvedValueOnce(json(204));
    render(<ApiKeysSection initialKeys={[LISTED]} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar notebook" }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar a chave notebook" }),
    );
    await waitFor(() => expect(screen.queryByText(/notebook/)).toBeNull());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/chaves/${LISTED.id}`);
    expect(init.method).toBe("DELETE");
    expect(screen.getByText("Nenhuma chave criada.")).toBeInTheDocument();
  });

  it("CA16: revogar a chave recém-criada tira também o valor completo da tela", async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { ...LISTED, key: KEY }))
      .mockResolvedValueOnce(json(204));
    render(<ApiKeysSection initialKeys={[]} />);
    await userEvent.type(screen.getByLabelText("Nome da chave"), "notebook");
    await userEvent.click(screen.getByRole("button", { name: "Criar chave" }));
    expect(await screen.findByText(KEY)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar notebook" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar a chave notebook" }),
    );
    await waitFor(() => expect(screen.queryByText(KEY)).toBeNull());
    expect(screen.queryByRole("button", { name: "Copiar chave" })).toBeNull();
  });

  it("CA16: cancelar a confirmação não envia nada", async () => {
    render(<ApiKeysSection initialKeys={[LISTED]} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar notebook" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(/notebook/)).toBeInTheDocument();
  });

  it("CA16: falha ao revogar mostra mensagem e mantém a lista", async () => {
    fetchMock.mockRejectedValueOnce(new Error("rede"));
    render(<ApiKeysSection initialKeys={[LISTED]} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar notebook" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Revogar a chave notebook" }),
    );
    expect(
      await screen.findByText(
        "Não foi possível revogar a chave agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/notebook \(ank_AAAA…\)/)).toBeInTheDocument();
  });
});
