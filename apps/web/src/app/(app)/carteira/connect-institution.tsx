"use client";

import { useEffect, useState } from "react";
import { PrimaryButton, SecondaryButton, Section } from "../../../components";
import { formatInstantDate } from "../../../lib/format";
import { isSyncStale } from "../../../lib/freshness";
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

/**
 * Estado das contas da conexão (SPEC-113), acrescentado ao rótulo. `ok` e nulo
 * (ainda não tentado) não acrescentam nada.
 */
export function accountsStatusLabel(
  status: ConnectionDto["accountsStatus"],
): string | null {
  if (status === "not_authorized") return "precisa autorizar contas";
  if (status === "failed") return "contas não atualizadas na última tentativa";
  return null;
}

/**
 * Estado dos cartões da conexão (SPEC-115), ao lado do das contas. `ok` e nulo
 * não acrescentam nada.
 */
export function creditCardsStatusLabel(
  status: ConnectionDto["creditCardsStatus"],
): string | null {
  if (status === "not_authorized") return "precisa autorizar cartões";
  if (status === "failed") return "cartões não atualizados na última tentativa";
  return null;
}

/**
 * Estado dos empréstimos da conexão (SPEC-116), ao lado dos de contas e
 * cartões. `ok` e nulo não acrescentam nada.
 */
export function loansStatusLabel(
  status: ConnectionDto["loansStatus"],
): string | null {
  if (status === "not_authorized") return "precisa autorizar empréstimos";
  if (status === "failed") {
    return "empréstimos não atualizados na última tentativa";
  }
  return null;
}

/**
 * Estado das transações da conexão (SPEC-117, visível na SPEC-118), ao lado dos
 * outros recursos. `ok` e nulo não acrescentam nada.
 */
export function transactionsStatusLabel(
  status: ConnectionDto["transactionsStatus"],
): string | null {
  if (status === "not_authorized") return "precisa autorizar transações";
  if (status === "failed") {
    return "transações não atualizadas na última tentativa";
  }
  return null;
}

/**
 * Contas, cartões, empréstimos ou transações precisam de nova autorização: um
 * só "Reautorizar", porque o Connect Token pede todos os produtos.
 */
export function needsReauthorization(connection: ConnectionDto): boolean {
  return (
    connection.accountsStatus === "not_authorized" ||
    connection.creditCardsStatus === "not_authorized" ||
    connection.loansStatus === "not_authorized" ||
    connection.transactionsStatus === "not_authorized"
  );
}

/** Rótulo de uma conexão: estado atual, último conjunto válido e resultado da última tentativa. */
function connectionLabel(connection: ConnectionDto): string {
  const state = currentStateLabel(connection);
  const parts = [state];
  if (connection.imported && state !== "dados importados") {
    parts.push("dados importados");
  }
  // Resultado da última tentativa: quando a última tentativa não adquiriu por
  // completo (rejeições ou falha), explicita — inclusive após reload, e também
  // na primeira aquisição (sem conjunto válido anterior).
  if (connection.lastRejected > 0) {
    parts.push(`${connection.lastRejected} rejeitado(s) na última tentativa`);
  } else if (
    connection.imported &&
    !connection.lastAcquired &&
    state === "dados importados"
  ) {
    parts.push("última tentativa incompleta");
  }
  const accounts = accountsStatusLabel(connection.accountsStatus);
  if (accounts !== null) parts.push(accounts);
  const cards = creditCardsStatusLabel(connection.creditCardsStatus);
  if (cards !== null) parts.push(cards);
  const loans = loansStatusLabel(connection.loansStatus);
  if (loans !== null) parts.push(loans);
  const transactions = transactionsStatusLabel(connection.transactionsStatus);
  if (transactions !== null) parts.push(transactions);
  return parts.join(" · ");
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

/** Mensagem da conexão (ou reconexão): usa `acquired`/`rejected` da tentativa. */
function connectMessage(result: {
  acquired: boolean;
  rejected: number;
  connection: ConnectionDto;
}): string {
  if (result.acquired) return "Instituição conectada.";
  if (result.rejected > 0) {
    return `Instituição conectada, mas ${result.rejected} registro(s) não puderam ser importados.`;
  }
  if (result.connection.status === "LOGIN_ERROR") {
    return "Erro de login; reconecte a instituição.";
  }
  return "Instituição conectada; aguardando os dados da instituição.";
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
  environment,
}: {
  initialConnections: ConnectionDto[];
  environment: "sandbox" | "production";
}) {
  const [connections, setConnections] =
    useState<ConnectionDto[]>(initialConnections);
  const [widget, setWidget] = useState<WidgetState>({ kind: "closed" });
  const [notice, setNotice] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  async function refresh() {
    try {
      const response = await fetch("/api/open-finance/conexoes");
      if (!response.ok) {
        setListError("Não foi possível carregar as conexões.");
        return;
      }
      const data = (await response.json()) as { connections: ConnectionDto[] };
      setConnections(data.connections);
      setListError(null);
    } catch {
      setListError("Não foi possível carregar as conexões.");
    }
  }

  // Relê ao montar: o servidor entrega o primeiro estado e a navegação no
  // cliente pode reutilizar a página em cache. Falha não vira "sem conexões".
  useEffect(() => {
    let active = true;
    fetch("/api/open-finance/conexoes")
      .then((response) => {
        if (!response.ok) throw new Error("falha ao listar");
        return response.json() as Promise<{ connections: ConnectionDto[] }>;
      })
      .then((data) => {
        if (active) {
          setConnections(data.connections);
          setListError(null);
        }
      })
      .catch(() => {
        if (active) setListError("Não foi possível carregar as conexões.");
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
      const result = (await response.json()) as {
        connection: ConnectionDto;
        acquired: boolean;
        rejected: number;
      };
      setWidget({ kind: "closed" });
      setNotice(connectMessage(result));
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
    <Section label="Open Finance" id="open-finance">
      {connections.length === 0 ? (
        <p>
          Conecte uma instituição para trazer as posições e o saldo das contas
          automaticamente.
        </p>
      ) : null}

      {notice !== null && <p role="status">{notice}</p>}

      {listError !== null && <p role="alert">{listError}</p>}

      {connections.length > 0 && (
        <ul>
          {connections.map((connection) => (
            <li key={connection.id}>
              <div>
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
                {needsReauthorization(connection) &&
                  connection.status !== "LOGIN_ERROR" && (
                    <>
                      {" "}
                      {/* Mesmo fluxo de "Reconectar": token com o item e widget em atualização. */}
                      <SecondaryButton
                        type="button"
                        onClick={() => requestToken(connection.itemId)}
                      >
                        Reautorizar
                      </SecondaryButton>
                    </>
                  )}
              </div>
              <p>
                {connection.lastSyncedAt
                  ? `Última sincronização: ${formatInstantDate(connection.lastSyncedAt)}.`
                  : "Ainda não sincronizada."}
                {isSyncStale(connection.lastSyncedAt) &&
                  " Sincronização desatualizada (há mais de 7 dias)."}
              </p>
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
          environment={environment}
          onSuccess={handleSuccess}
          // Mensagem fixa: o texto do widget pode conter detalhes do provedor.
          onError={() =>
            setWidget({
              kind: "error",
              message: "Não foi possível conectar. Tente novamente.",
            })
          }
          onClose={() => setWidget({ kind: "closed" })}
        />
      )}

      {widget.kind === "error" && <p role="alert">{widget.message}</p>}
    </Section>
  );
}
