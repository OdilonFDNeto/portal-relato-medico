// RELATÓRIO MÉDICO — service worker v32
// Cache SOMENTE do shell estático. Nunca cacheia respostas clínicas,
// chamadas de API (Supabase/Edge Functions), exames, PDFs ou imagens de laudos.
const CACHE = "relatorio-medico-shell-v32";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isShellRequest(url) {
  if (url.origin !== self.location.origin) return false;
  const path = url.pathname;
  return path.endsWith("/") ||
         path.endsWith("/index.html") ||
         path.endsWith("/manifest.webmanifest") ||
         path.endsWith("/icon.svg");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Só GET do shell estático entra no SW. Todo o resto (API, POST,
  // exames, PDFs, imagens, outros domínios) vai direto para a rede,
  // sem leitura nem escrita em cache.
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (!isShellRequest(url)) return;

  // Shell: rede primeiro (versão nova chega rápido), cache só como reserva offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          // Guarda sem a query (o QR pode trazer parâmetros): só o shell puro.
          const clean = new URL(url.pathname, url.origin).href;
          caches.open(CACHE).then((cache) => cache.put(clean, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(new URL(url.pathname, url.origin).href)
          .then((hit) => hit || caches.match("./index.html"))
          .then((hit) => hit || Response.error())
      )
  );
});
