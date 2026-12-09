// Bump เมื่อ deploy version ใหม่ -- ให้ตรงกับ AppConfig.version ใน js/config.js
const CACHE_NAME = "fastbudget-pwa-v2.18.0";
const APP_SHELL = [
  "./", // index.html
  "./dashboard.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./js/config.js",
  "./js/auth.js",
  "./js/toast.js",
  "./pwa-register.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-192-maskable.png",
  "./icons/icon-512-maskable.png",
  // Critical CDN assets for offline functionality
  "https://cdn.tailwindcss.com",
  "https://cdn.jsdelivr.net/npm/lucide@latest/dist/umd/lucide.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log("Service Worker: Caching App Shell");
      return cache.addAll(APP_SHELL);
    }).catch((err) => console.error("Failed to cache App Shell:", err))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const url = new URL(event.request.url);
  if (url.hostname.endsWith(".supabase.co") || url.pathname.startsWith("/api/")) {
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match("./dashboard.html"))
    );
    return;
  }

  event.respondWith(
    // Strategy: Cache first, then network.
    // This is good for static assets that don't change often.
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request).then((networkResponse) => {
        // If we got a response from the network, cache it for next time.
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseToCache));
        return networkResponse;
      });
    })
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch (e) { /* plain text push */ }
  event.waitUntil(self.registration.showNotification(data.title || "FastBudget", {
    body: data.body || "",
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    tag: "bills",
    data: { url: data.url || "./dashboard.html#bills" }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "./dashboard.html#bills", self.location.href).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(new URL("./dashboard.html", self.location.href).href));
    if (!open) return clients.openWindow(url);
    return open.focus().then((c) => c.navigate(url));
  }));
});
