"use client";

import { useEffect, useState } from "react";
import { PrimaryButton, SecondaryButton, Section } from "../../../components";
import type { ConnectionDto } from "../../../server/contracts/open-finance";
import { ConnectWidget } from "./connect-widget";

/**
 * Fluxo mínimo de conexão de instituição (Open Finance), na Carteira. Lista as
 * conexões e oferece conectar, sincronizar novamente (reconsulta) e reconectar.
 */

type WidgetState =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "open"; connectToken: string; itemId?: string }
  | { kind: "error"; message: string };

/**
 * Estado da tentativa atual, a partir dos estados oficiais da Pluggy. Não olha
 * `imported`: o conjunto válido é mostrado à parte, para que uma conexão com
 * erro ou pendência não pareça importação concluída.
 */
function currentStateLabel(connection: ConnectionDto): string {
  if (connection.executionStatus === "USER_AUTHORIZATION_PENDING") {
    return "pendente";
  }
  if (connection.executionStatus === "PARTIAL_SUCCESS") return "dados parciais";
  switch (connection.status) {
    case "UPDATING":
      return "aguardando dados";
    case "WAITING_USER_INPUT":
      return "aguardando autenticação";
    case "WAITING_USER_ACTION":
      return "autorização pendente";
    case "LOGIN_ERROR":
      return "erro de login";
    case "OUTDATED":
      return "erro na última atualização";
    default:
      return connection.imported ? "dados importados" : "pendente";
  }
}

/** Rótulo de uma conexão: estado atual e, se houver, o último conjunto válido. */
function connectionLabel(connection: ConnectionDto): string {
  const state = currentStateLabel(connection);
  if (connection.imported && state !== "dados importados") {
    return `${state} · dados importados`;
  }
  return state;
}

/** Mensagem do re-POST: só anuncia conclusão quando a aquisição foi completa. */
function resyncMessage(result: {
  acquired: boolean;
  rejected: number;
  connection: ConnectionDto;
}): string {
  if (result.acquired) return "Sincronização concluída.";
  if (result.rejected > 0) {
    return `Sincronização incompleta: ${result.rejected} registro(s) rejeitado(s); o conjunto anterior foi mantido.`;
  }
  if (result.connection.status === "LOGIN_ERROR") {
    return "Erro de login; reconecte a instituição.";
  }
  if (result.connection.status === "OUTDATED") {
    return "A última atualização falhou; tente sincronizar novamente.";
  }
  return "Coleta ainda não concluída; o conjunto anterior foi mantido.";
}

async function errorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    erro?: { mensagem?: string };
  } | null;
  return body?.erro?.mensagem ?? fallback;
}

export function ConnectInstitution({
  initialConnections,
}: {
  initialConnections: ConnectionDto[];
}) {
  const [connections, setConnections] =
    useState<ConnectionDto[]>(initialConnections);
  const [widget, setWidget] = useState<WidgetState>({ kind: "closed" });
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    const response = await fetch("/api/open-finance/conexoes");
    if (!response.ok) {
      setConnections([]);
      return;
    }
    const data = (await response.json()) as { connections: ConnectionDto[] };
    setConnections(data.connections);
  }

  // Relê ao montar: o servidor entrega o primeiro estado e a navegação no
  // cliente pode reutilizar a página em cache.
  useEffect(() => {
    let active = true;
    fetch("/api/open-finance/conexoes")
      .then((response) => (response.ok ? response.json() : { connections: [] }))
      .then((data: { connections: ConnectionDto[] }) => {
        if (active) setConnections(data.connections);
      })
      .catch(() => {
        if (active) setConnections([]);
      });
    return () => {
      active = false;
    };
  }, []);

  async function requestToken(itemId?: string) {
    setNotice(null);
    setWidget({ kind: "loading" });
    try {
      const response = await fetch("/api/open-finance/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(itemId ? { itemId } : {}),
      });
      if (!response.ok) {
        const message = await errorMessage(
          response,
          "Não foi possível conectar.",
        );
        setWidget({ kind: "error", message });
        return;
      }
      const data = (await response.json()) as { connectToken: string };
      setWidget({ kind: "open", connectToken: data.connectToken, itemId });
    } catch {
      setWidget({ kind: "error", message: "Não foi possível conectar." });
    }
  }

  async function handleSuccess(data: { item: { id: string } }) {
    setWidget({ kind: "loading" });
    try {
      const response = await fetch("/api/open-finance/conexoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: data.item.id }),
      });
      if (!response.ok) {
        const message = await errorMessage(
          response,
          "Não foi possível importar.",
        );
        setWidget({ kind: "error", message });
        return;
      }
      setWidget({ kind: "closed" });
      setNotice("Instituição conectada.");
      await refresh();
    } catch {
      setWidget({ kind: "error", message: "Não foi possível importar." });
    }
  }

  async function resync(itemId: string) {
    setNotice(null);
    try {
      const response = await fetch("/api/open-finance/conexoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });
      if (response.ok) {
        const data = (await response.json()) as {
          connection: ConnectionDto;
          acquired: boolean;
          rejected: number;
        };
        setNotice(resyncMessage(data));
        await refresh();
      } else {
        setNotice(
          await errorMessage(response, "Não foi possível sincronizar."),
        );
      }
    } catch {
      setNotice("Não foi possível sincronizar.");
    }
  }

  return (
    <Section label="Open Finance">
      <p>
        Conecte uma instituição para trazer as posições automaticamente. O
        mapeamento para as classes entra em uma etapa seguinte.
      </p>

      {notice !== null && <p role="status">{notice}</p>}

      {connections.length > 0 && (
        <ul>
          {connections.map((connection) => (
            <li key={connection.id}>
              {connection.connectorName ?? "Instituição"} ·{" "}
              {connectionLabel(connection)}
              {" — "}
              {connection.status === "LOGIN_ERROR" ? (
                <SecondaryButton
                  type="button"
                  onClick={() => requestToken(connection.itemId)}
                >
                  Reconectar
                </SecondaryButton>
              ) : (
                <SecondaryButton
                  type="button"
                  onClick={() => resync(connection.itemId)}
                >
                  Sincronizar novamente
                </SecondaryButton>
              )}
            </li>
          ))}
        </ul>
      )}

      <PrimaryButton type="button" onClick={() => requestToken()}>
        {connections.length > 0
          ? "Conectar outra instituição"
          : "Conectar instituição"}
      </PrimaryButton>

      {widget.kind === "loading" && <p role="status">Conectando…</p>}

      {widget.kind === "open" && (
        <ConnectWidget
          connectToken={widget.connectToken}
          itemId={widget.itemId}
          onSuccess={handleSuccess}
          onError={(error) =>
            setWidget({ kind: "error", message: error.message })
          }
          onClose={() => setWidget({ kind: "closed" })}
        />
      )}

      {widget.kind === "error" && <p role="alert">{widget.message}</p>}
    </Section>
  );
}
