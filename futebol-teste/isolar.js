/* Service worker SÓ desta pasta de teste. O jogo usa threads, que o
   navegador só libera com os cabeçalhos COOP/COEP — e o GitHub Pages não
   deixa configurar cabeçalho. Aqui eles são acrescentados em cada
   resposta. Não guarda nada em cache e não mexe no resto do site: o
   service worker de escopo mais específico ganha do da raiz. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  e.respondWith(fetch(e.request).then(res => {
    if (res.status === 0) return res; // resposta opaca/redirect: não dá pra mexer
    const h = new Headers(res.headers);
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    h.set('Cross-Origin-Embedder-Policy', 'require-corp');
    h.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  }));
});
