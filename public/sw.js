const key = "tutor-static-v2";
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
  u.hash = "";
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
        if (r.ok) await (await caches.open(key)).put(u.href, r.clone());
        return r;
      })
      .catch(async () => (await caches.open(key)).match(u.href)),
  );
});
