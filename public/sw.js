// Service worker mínimo: permite instalar o Nexo como app. Não guarda nada em cache (a conversa precisa do servidor).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
