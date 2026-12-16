/* 指纹资源优先读缓存。导航、字体与其他文件优先联网，离线时复用上一次成功响应。 */
const ASSETS = "leafly-assets-v2";
const PAGES = "leafly-pages-v2";
const assetPath = /^\/(?:scss|ts|js|fonts|img|data|album-thumbs)\//;
const fingerprint = /(?:\.[a-f0-9]{64}|_hu_[a-f0-9]{16})\.\w+$/;

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        // 只清理本站旧版本，同源的其他站点可拥有自己的缓存。
        const old = (await caches.keys()).filter(name =>
            /^leafly-(assets|pages)-v\d+$/.test(name) && name !== ASSETS && name !== PAGES
        );
        await Promise.all(old.map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

async function save(cache, key, response, limit) {
    await cache.put(key, response);
    const entries = await cache.keys();
    const extra = entries.length - limit;
    if (extra > 0) await Promise.all(entries.slice(0, extra).map(item => cache.delete(item)));
}

async function handle(event, url, page) {
    const request = event.request;
    // Hugo 的静态页面共用一份 HTML，不在缓存键里保留搜索词及调试参数。
    const key = page ? url.origin + url.pathname : request;
    const cache = await caches.open(page ? PAGES : ASSETS).catch(() => null);
    const cached = () => cache?.match(key).catch(() => null);
    const immutable = !page && fingerprint.test(url.pathname);
    if (immutable) {
        const hit = await cached();
        if (hit) return hit;
    }
    try {
        const response = await fetch(request);
        if (cache && response.status === 200 && response.type === "basic" && !response.redirected) {
            // 写入失败或达到配额都不能阻止本次在线访问。
            event.waitUntil(save(cache, key, response.clone(), page ? 32 : 128).catch(() => {}));
        }
        return response;
    } catch (error) {
        const hit = await cached();
        if (hit) return hit;
        if (!page) throw error;
        return new Response(
            '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
            '<title>暂时离线 · Leafly</title><main><h1>暂时离线</h1><p>此页尚未缓存，请联网后重试。</p>' +
            '<a href="">重试</a> · <a href="/">返回首页</a></main></html>',
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
        );
    }
}

self.addEventListener("fetch", event => {
    const req = event.request;
    if (req.method !== "GET" || req.headers.has("range")) return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    const page = req.mode === "navigate" && (url.pathname.endsWith("/") || url.pathname.endsWith(".html"));
    if (page || assetPath.test(url.pathname) || (url.pathname.startsWith("/p/") && fingerprint.test(url.pathname))) {
        event.respondWith(handle(event, url, page));
    }
});
