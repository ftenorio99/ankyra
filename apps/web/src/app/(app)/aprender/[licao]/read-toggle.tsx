"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SecondaryButton } from "../../../../components";
import styles from "../../screen.module.css";

/** Estado de leitura da lição, com o botão que marca ou desmarca. */
export function ReadToggle({
  slug,
  initialRead,
}: {
  slug: string;
  initialRead: boolean;
}) {
  const router = useRouter();
  const [read, setRead] = useState(initialRead);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(
        `/api/aprender/${encodeURIComponent(slug)}/lida`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ read: !read }),
        },
      );
      if (!response.ok) {
        setFailed(true);
        return;
      }
      setRead(!read);
      // Descarta o que o roteador guardou: a lista volta com o estado novo.
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <p className={styles.plain} aria-live="polite">
        {read ? "Lida." : "Não lida."}
      </p>
      <div className={styles.footerAction}>
        <SecondaryButton onClick={toggle} disabled={pending}>
          {read ? "Desmarcar" : "Marcar como lida"}
        </SecondaryButton>
      </div>
      {failed ? (
        <p className={styles.note} role="alert">
          Não foi possível salvar. Tente de novo.
        </p>
      ) : null}
    </>
  );
}
