"use client";

import { useEffect } from "react";

/** Registra o service worker só em produção (em desenvolvimento ele guardaria código antigo). */
export function ServiceWorkerRegistration({
  enabled = process.env.NODE_ENV === "production",
}: {
  enabled?: boolean;
}) {
  useEffect(() => {
    if (!enabled || !("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sem registro o app continua funcionando; só não fica instalável.
    });
  }, [enabled]);
  return null;
}
