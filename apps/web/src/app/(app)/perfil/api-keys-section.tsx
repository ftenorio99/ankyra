"use client";

import { type FormEvent, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "../../../components";
import { formatInstantDate } from "../../../lib/format";
import type {
  ApiKeyDto,
  CreatedApiKeyDto,
} from "../../../server/contracts/api-keys";
import { PERFIL_TEXT } from "./perfil-text";
import styles from "./perfil.module.css";

type Message = "invalid" | "createFailed" | "revokeFailed" | "copied" | null;

const MESSAGES: Record<Exclude<Message, null>, string> = {
  invalid: PERFIL_TEXT.apiKeyNameInvalid,
  createFailed: PERFIL_TEXT.apiKeyCreateFailed,
  revokeFailed: PERFIL_TEXT.apiKeyRevokeFailed,
  copied: PERFIL_TEXT.apiKeyCopied,
};

/** Tira o valor completo, que só a resposta da criação traz. */
function withoutSecret(created: CreatedApiKeyDto): ApiKeyDto {
  return {
    id: created.id,
    name: created.name,
    prefix: created.prefix,
    scope: created.scope,
    createdAt: created.createdAt,
    lastUsedAt: created.lastUsedAt,
  };
}

/**
 * Chaves de API (SPEC-95): lista, criação e revogação. O valor completo vive
 * só no estado desta tela, depois da criação; recarregar a página o descarta.
 */
export function ApiKeysSection({ initialKeys }: { initialKeys: ApiKeyDto[] }) {
  const [keys, setKeys] = useState(initialKeys);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<{ id: string; key: string } | null>(
    null,
  );
  const [message, setMessage] = useState<Message>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setMessage("invalid");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/chaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!response.ok) {
        setMessage("createFailed");
        return;
      }
      const body = (await response.json()) as CreatedApiKeyDto;
      setKeys((current) => [withoutSecret(body), ...current]);
      setCreated({ id: body.id, key: body.key });
      setName("");
    } catch {
      setMessage("createFailed");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/chaves/${id}`, { method: "DELETE" });
      if (!response.ok) {
        setMessage("revokeFailed");
        return;
      }
      setKeys((current) => current.filter((key) => key.id !== id));
      // Revogada, a chave recém-criada não serve mais: some também o valor.
      setCreated((current) => (current?.id === id ? null : current));
      setConfirming(null);
    } catch {
      setMessage("revokeFailed");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("copied");
    } catch {
      // Sem permissão para a área de transferência: o valor continua à vista.
    }
  }

  return (
    <div className={styles.form}>
      <p className={styles.note}>{PERFIL_TEXT.apiKeysIntro}</p>

      {created !== null ? (
        <div className={styles.newKey}>
          <p className={styles.keyValue}>{created.key}</p>
          <p className={styles.note}>{PERFIL_TEXT.apiKeyShownOnce}</p>
          <SecondaryButton onClick={() => void copy(created.key)}>
            {PERFIL_TEXT.apiKeyCopy}
          </SecondaryButton>
        </div>
      ) : null}

      {keys.length === 0 ? (
        <p className={styles.note}>{PERFIL_TEXT.apiKeysEmpty}</p>
      ) : (
        <ul className={styles.keys}>
          {keys.map((key) => (
            <li key={key.id} className={styles.keyItem}>
              <span className={styles.keyName}>
                {key.name} ({key.prefix}…)
              </span>
              <span className={styles.keyMeta}>
                {PERFIL_TEXT.apiKeyCreatedOn} {formatInstantDate(key.createdAt)}
                {" · "}
                {key.lastUsedAt === null
                  ? PERFIL_TEXT.apiKeyNeverUsed
                  : `${PERFIL_TEXT.apiKeyLastUsed} ${formatInstantDate(key.lastUsedAt)}`}
              </span>
              {confirming === key.id ? (
                <div>
                  <p className={styles.note}>
                    {PERFIL_TEXT.apiKeyRevokeWarning}
                  </p>
                  <PrimaryButton
                    disabled={busy}
                    onClick={() => void revoke(key.id)}
                  >
                    {PERFIL_TEXT.apiKeyRevokeConfirm} {key.name}
                  </PrimaryButton>{" "}
                  <SecondaryButton
                    disabled={busy}
                    onClick={() => setConfirming(null)}
                  >
                    {PERFIL_TEXT.apiKeyCancel}
                  </SecondaryButton>
                </div>
              ) : (
                <div>
                  <SecondaryButton
                    aria-label={`${PERFIL_TEXT.apiKeyRevoke} ${key.name}`}
                    onClick={() => {
                      setMessage(null);
                      setConfirming(key.id);
                    }}
                  >
                    {PERFIL_TEXT.apiKeyRevoke}
                  </SecondaryButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={create} noValidate className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="api-key-name" className={styles.label}>
            {PERFIL_TEXT.apiKeyName}
          </label>
          <input
            id="api-key-name"
            name="name"
            className={styles.input}
            value={name}
            maxLength={120}
            aria-invalid={message === "invalid"}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <PrimaryButton type="submit" disabled={busy}>
          {PERFIL_TEXT.apiKeyCreate}
        </PrimaryButton>
      </form>

      {message === "copied" ? (
        <p role="status" className={styles.status}>
          {MESSAGES.copied}
        </p>
      ) : message !== null ? (
        <p role="alert" className={styles.error}>
          {MESSAGES[message]}
        </p>
      ) : null}
    </div>
  );
}
