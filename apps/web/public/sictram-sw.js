const cacheActual = "sictram-interfaz-v1";

self.addEventListener("install", (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(cacheActual);
    const respuesta = await fetch("/", { cache: "reload" });
    if (!respuesta.ok) throw new Error("No se pudo preparar la interfaz local.");
    const html = await respuesta.clone().text();
    const recursos = [...new Set([...html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
    await cache.put("/", respuesta);
    await cache.addAll(recursos);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((clave) => clave.startsWith("sictram-interfaz-") && clave !== cacheActual).map((clave) => caches.delete(clave)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (evento) => {
  const solicitud = evento.request;
  const url = new URL(solicitud.url);
  if (solicitud.method !== "GET" || url.origin !== self.location.origin) return;
  if (solicitud.mode === "navigate" && url.pathname === "/") {
    evento.respondWith((async () => {
      try {
        const respuesta = await fetch(solicitud);
        if (respuesta.ok) await (await caches.open(cacheActual)).put("/", respuesta.clone());
        return respuesta;
      } catch {
        return (await caches.match("/")) ?? Response.error();
      }
    })());
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    evento.respondWith((async () => {
      const cache = await caches.open(cacheActual);
      const guardado = await cache.match(solicitud);
      if (guardado) return guardado;
      const respuesta = await fetch(solicitud);
      if (respuesta.ok) await cache.put(solicitud, respuesta.clone());
      return respuesta;
    })());
  }
});
