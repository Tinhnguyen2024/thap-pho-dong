const CACHE_NAME = "tpd-pwa-shell-v6.11";
const FONT_CACHE_NAME = "tpd-pwa-fonts-v1";
const CDN_CACHE_NAME = "tpd-pwa-cdn-v1";

const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/style.css?v=4.16",
  "./css/tower.css?v=4.14",
  "./css/monk3d.css?v=6.1",
  "./js/main.js?v=6.11",
  "./js/pwa.js?v=4.15",
  "./js/threeLoader.js?v=5.0",
  "./js/tower3d.js?v=6.9",
  "./js/floorMap3d.js?v=6.6",
  "./js/doorCabinet3d.js?v=6.7",
  "./js/monkAgent3d.js?v=6.5",
  "./js/api.js?v=4.14",
  "./js/config.js?v=4.15",
  "./js/localCache.js?v=4.14",
  "./js/settings.js?v=5.2",
  "./js/ui.js?v=4.14",
  "./js/towerMap.js?v=5.3",
  "./js/admin.js?v=5.2",
  "./js/recordEditor.js?v=4.14",
  "./js/f6Helper.js?v=4.14",
  "./js/locationParser.js?v=4.14",
  "./js/lunar.js?v=4.14",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        APP_SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: "reload" }))
        )
      )
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== FONT_CACHE_NAME && key !== CDN_CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function networkFirst(request, { fallbackUrl } = {}) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === "basic") {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached =
      (await cache.match(request)) ||
      (await cache.match(request, { ignoreSearch: true })) ||
      (fallbackUrl ? await cache.match(fallbackUrl) : null);
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === "opaque")) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  return cached || (await fetchPromise);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Cache Google Fonts nhẹ nhàng để hiển thị ổn định khi offline
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE_NAME));
    return;
  }

  // Cache thư viện Three.js từ CDN để tải Tháp 3D & Chú Tiểu 3D siêu nhanh
  if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "unpkg.com") {
    event.respondWith(staleWhileRevalidate(request, CDN_CACHE_NAME));
    return;
  }

  // Không can thiệp vào API bên ngoài (Google Apps Script, Google Drive...)
  if (url.origin !== self.location.origin) return;

  // Điều hướng trang HTML: ưu tiên mạng để luôn nhận bản mới, fallback cache khi mất mạng
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, { fallbackUrl: "./index.html" }));
    return;
  }

  // Biểu tượng ứng dụng: ưu tiên cache và tự làm mới nền
  if (url.pathname.includes("/icons/")) {
    event.respondWith(staleWhileRevalidate(request, CACHE_NAME));
    return;
  }

  // CSS, JS, manifest: ưu tiên mạng, dự phòng cache khi offline
  event.respondWith(networkFirst(request));
});
