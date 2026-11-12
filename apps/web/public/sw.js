// Service worker mínimo do Âncora (RF-62): existe para o app ser instalável.
// Não guarda nada em armazenamento do navegador: dados financeiros nunca ficam no aparelho.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Sem tratar "fetch": toda requisição vai direto para a rede, como sem service worker.
