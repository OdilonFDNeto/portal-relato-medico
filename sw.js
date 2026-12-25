// VitaLink & Saúde Humana — service worker v121
// Atualização automática: a versão nova instala, assume o controle na hora
// (skipWaiting + clients.claim) e a página recarrega uma vez ao perceber a
// troca de controlador. Apagar caches antigos NÃO apaga o localStorage,
// então o login lembrado do dono neste aparelho continua guardado.
// Cache SOMENTE do shell estático. Nunca cacheia respostas clínicas,
// chamadas de API (Supabase/Edge Functions), exames, PDFs ou imagens de laudos.
const CACHE = "vitalink-shell-v121";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./logo-vitalink.png",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // cache:"reload" busca o shell novo direto na rede, sem reaproveitar
      // cópia velha do cache HTTP do navegador.
      .then((cache) => Promise.allSettled(
        SHELL.map((url) => cache.add(new Request(url, { cache: "reload" })))
      ))
      // Assume assim que terminar de instalar, sem esperar fechar o app.
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      // Passa a controlar as páginas já abertas; é isso que dispara o
      // "controllerchange" que faz a página recarregar uma vez.
      .then(() => self.clients.claim())
  );
});

// Reserva: se por algum motivo esta versão ficar "waiting", a página pode
// pedir para ela assumir imediatamente.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isShellRequest(url) {
  if (url.origin !== self.location.origin) return false;
  const path = url.pathname;
  return path.endsWith("/") ||
         path.endsWith("/index.html") ||
         path.endsWith("/manifest.webmanifest") ||
         path.endsWith("/logo-vitalink.png") ||
         path.endsWith("/icon-192.png") ||
         path.endsWith("/icon-512.png");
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
