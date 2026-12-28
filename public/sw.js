const key = "tutor-static-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches.open(key).then(async (c) => {
      const html = await (await fetch("./")).text();
      const assets = [
        ...html.matchAll(
          /(?:src|href)="([^"]+\/assets\/[\w.-]+\.(?:js|css))"/g,
        ),
      ]
        .map((m) => m[1])
        .filter((x) =>
          new URL(x, self.location).href.startsWith(self.registration.scope),
        );
      await c.addAll(["./", "logo.png", "manifest.webmanifest", ...assets]);
    }),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    !u.href.startsWith(self.registration.scope) ||
    u.search ||
    e.request.method != "GET" ||
    !/^([\w.-]+\.(png|webmanifest)|assets\/[\w.-]+\.(js|css)|index.html)?$/.test(
      u.href.slice(self.registration.scope.length),
    )
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) await (await caches.open(key)).put(e.request, r.clone());
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
