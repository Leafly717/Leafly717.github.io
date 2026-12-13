/* Leafly 极简零依赖 Service Worker
 * - 带指纹的静态资产与自托管字体（/scss/ /ts/ /js/ /fonts/ /img/ /data/）：Cache-First 永久秒开
 * - HTML 页面导航：Network-First（发版即刻见新，弱网/断网自动回退缓存）
 * - 本地预览（localhost / 127.0.0.1）不注册，零开发干扰
 */
const CACHE_NAME = "leafly-assets-v1";
const HTML_CACHE = "leafly-pages-v1";
const IMMUTABLE_PREFIXES = ["/scss/", "/ts/", "/js/", "/fonts/", "/img/", "/data/"];

self.addEventListener("install", (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((k) => k !== CACHE_NAME && k !== HTML_CACHE)
                        .map((k) => caches.delete(k))
                )
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    if (IMMUTABLE_PREFIXES.some((p) => url.pathname.startsWith(p))) {
        event.respondWith(
            caches.open(CACHE_NAME).then((cache) =>
                cache.match(req).then((hit) => {
                    if (hit) return hit;
                    return fetch(req).then((res) => {
                        if (res.ok && res.type === "basic") {
                            cache.put(req, res.clone());
                        }
                        return res;
                    });
                })
            )
        );
        return;
    }

    if (req.mode === "navigate") {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res.ok && res.type === "basic") {
                        const copy = res.clone();
                        caches.open(HTML_CACHE).then((c) => c.put(req, copy));
                    }
                    return res;
                })
                .catch(() => caches.open(HTML_CACHE).then((c) => c.match(req)))
        );
    }
});
