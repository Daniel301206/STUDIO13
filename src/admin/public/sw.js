const BASE_PATH = "/admin-studio13/";
const INDEX_URL = `${BASE_PATH}index.html`;
const BUILD_ID = "__ADMIN_BUILD_ID__";
const CACHE_PREFIX = "studio13-admin-";
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;
const RESPUESTA_SIN_CONEXION = new Response(
  "<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>Sin conexión</title><body><h1>Sin conexión</h1><p>Conéctate a internet y actualiza el panel.</p></body></html>",
  { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
);
const APP_SHELL = [
  INDEX_URL,
  `${BASE_PATH}icons/icon-180.png`,
  `${BASE_PATH}icons/icon-192.png`,
  `${BASE_PATH}icons/icon-512.png`,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(APP_SHELL.map(async (url) => {
        try {
          const response = await fetch(url, { cache: "no-store" });
          if (response.ok) await cache.put(url, response);
        } catch {
          // La app se instala aunque un recurso no esté disponible en este momento.
        }
      }))),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.body !== null) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE_PATH)) return;
  if (url.searchParams.has("i")) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .catch(() => caches.match(INDEX_URL).then((cached) => cached || RESPUESTA_SIN_CONEXION.clone())),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || new Response(null, { status: 503, statusText: "Sin conexión" }))),
  );
});

const urlSegura = (value, fallback) => {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return fallback;
  return value.startsWith(BASE_PATH) ? value : `${BASE_PATH}${value.slice(1)}`;
};

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    if (event.data) payload = event.data.json();
  } catch {
    // Un push sin JSON válido se muestra con el texto genérico.
  }

  const title = typeof payload.title === "string" && payload.title ? payload.title : "Studio13";
  const body = typeof payload.body === "string" ? payload.body : "Tienes una novedad en el panel.";
  const url = urlSegura(payload.url, `${BASE_PATH}Inicio`);
  const tag = typeof payload.tag === "string" && payload.tag ? payload.tag : "studio13-aviso";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: `${BASE_PATH}icons/icon-192.png`,
      badge: `${BASE_PATH}icons/icon-192.png`,
      tag,
      renotify: false,
      data: {
        url,
        tipo: typeof payload.data?.tipo === "string" ? payload.data.tipo : "aviso",
      },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = urlSegura(event.notification.data?.url, `${BASE_PATH}Inicio`);
  const destino = new URL(url, self.location.origin).href;

  event.waitUntil((async () => {
    const clientes = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const cliente = clientes.find((item) => item.url.startsWith(`${self.location.origin}${BASE_PATH}`));

    if (cliente) {
      await cliente.navigate(destino).catch(() => undefined);
      return cliente.focus();
    }

    return self.clients.openWindow(destino);
  })());
});
