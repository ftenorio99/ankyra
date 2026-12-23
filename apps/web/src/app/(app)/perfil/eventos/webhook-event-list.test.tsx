// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebhookEventDto } from "../../../../server/contracts/open-finance";
import { WebhookEventList } from "./webhook-event-list";
import { receivedLine } from "./webhook-events-text";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const fetchMock = vi.fn();

const PROCESSED: WebhookEventDto = {
  eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  event: "item/created",
  connectorName: "Banco Exemplo",
  receivedAt: "2026-12-13T17:05:00.000Z",
  status: "processed",
  attempts: 1,
  lastError: null,
};

const FAILED: WebhookEventDto = {
  eventId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  event: "item/updated",
  connectorName: null,
  receivedAt: "2026-12-13T16:00:00.000Z",
  status: "failed",
  attempts: 2,
  lastError: "provider-error",
};

beforeEach(() => {
  fetchMock.mockReset();
  navigation.refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WebhookEventList (SPEC-119 CA11)", () => {
  it("RF-75: lista tipo, instituição, estado, recebido em, tentativas e motivo; Reprocessar só no failed", () => {
    render(<WebhookEventList initialEvents={[PROCESSED, FAILED]} />);
    expect(screen.getByText("Conexão criada")).toBeInTheDocument();
    expect(screen.getByText("Banco Exemplo")).toBeInTheDocument();
    expect(screen.getByText("Processado")).toBeInTheDocument();
    expect(
      screen.getByText("Recebido em 13/12/2026 às 14:05 · 1 tentativa"),
    ).toBeInTheDocument();
    expect(screen.getByText("Atualização da conexão")).toBeInTheDocument();
    expect(screen.getByText("Instituição sem nome")).toBeInTheDocument();
    expect(screen.getByText("Falhou")).toBeInTheDocument();
    expect(
      screen.getByText("Recebido em 13/12/2026 às 13:00 · 2 tentativas"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("O Open Finance respondeu com erro."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reprocessar" })).toHaveLength(
      1,
    );
    // O texto bruto do evento não aparece.
    expect(screen.queryByText(/item\//)).not.toBeInTheDocument();
  });

  it("RF-75: tipos e motivos em português; evento desconhecido vira 'Outro aviso'", () => {
    render(
      <WebhookEventList
        initialEvents={[
          { ...PROCESSED, eventId: "1", event: "item/error" },
          { ...PROCESSED, eventId: "2", event: "item/waiting_user_input" },
          { ...PROCESSED, eventId: "3", event: "item/login_succeeded" },
          { ...PROCESSED, eventId: "4", event: "connector/status_updated" },
          { ...PROCESSED, eventId: "5", status: "processing" },
          { ...FAILED, eventId: "6", lastError: "rate-limited" },
          { ...FAILED, eventId: "7", lastError: "item-not-found" },
          { ...FAILED, eventId: "8", lastError: "item-rejected" },
          { ...FAILED, eventId: "9", lastError: "sync-failed" },
          { ...FAILED, eventId: "10", lastError: "processing-timeout" },
        ]}
      />,
    );
    for (const text of [
      "Erro na conexão",
      "Conexão aguardando você",
      "Login confirmado",
      "Outro aviso",
      "Em processamento",
      "O Open Finance limitou as consultas. Tente mais tarde.",
      "A conexão não existe mais na instituição.",
      "A conexão não pertence a este ambiente.",
      "Não foi possível concluir a sincronização.",
      "O processamento não terminou em 15 minutos.",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("RF-75: ao tocar em Reprocessar, espera com 'Reprocessando…' e troca a linha pelo evento devolvido", async () => {
    let resolve!: (response: Response) => void;
    fetchMock.mockReturnValue(
      new Promise<Response>((r) => {
        resolve = r;
      }),
    );
    render(<WebhookEventList initialEvents={[PROCESSED, FAILED]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reprocessar" }));
    const busy = screen.getByRole("button", { name: "Reprocessando…" });
    expect(busy).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/open-finance/eventos/${FAILED.eventId}/reprocessar`,
      { method: "POST" },
    );
    resolve(
      new Response(
        JSON.stringify({
          event: {
            ...FAILED,
            status: "processed",
            attempts: 3,
            lastError: null,
          },
        }),
        { status: 200 },
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByText("Recebido em 13/12/2026 às 13:00 · 3 tentativas"),
      ).toBeInTheDocument(),
    );
    expect(screen.getAllByText("Processado")).toHaveLength(2);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      screen.queryByText("O Open Finance respondeu com erro."),
    ).not.toBeInTheDocument();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("RF-75: com 409, mostra a frase numa região aria-live e recarrega a lista", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 409 }));
    render(<WebhookEventList initialEvents={[FAILED]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reprocessar" }));
    const message = await screen.findByText(
      "Este evento não pode mais ser reprocessado.",
    );
    expect(message).toHaveAttribute("aria-live", "polite");
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("RF-75: com outro erro, mostra a frase e mantém a linha com o botão", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<WebhookEventList initialEvents={[FAILED]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reprocessar" }));
    expect(
      await screen.findByText(
        "Não foi possível reprocessar agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Falhou")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reprocessar" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText(
        "Não foi possível reprocessar agora. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("RF-75: lista vazia mostra a frase e o link para conectar", () => {
    render(<WebhookEventList initialEvents={[]} />);
    expect(screen.getByText("Nenhum evento recebido.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Conectar uma instituição/ }),
    ).toHaveAttribute("href", "/carteira#open-finance");
  });

  it("RF-75: data e hora no fuso de São Paulo, com singular em 1 tentativa", () => {
    expect(receivedLine("2026-12-14T02:30:00.000Z", 1)).toBe(
      "Recebido em 13/12/2026 às 23:30 · 1 tentativa",
    );
  });
});
