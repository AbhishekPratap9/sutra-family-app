/* Sutra service worker: Web Push and notification clicks only. No caching. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Fall through to the default text.
  }
  // Every push must show a notification: Safari revokes permission otherwise.
  event.waitUntil(
    self.registration.showNotification(data.title || "Sutra", {
      body: data.body || "Someone in your family would love to hear from you.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.memberId ? `nudge-${data.memberId}` : "sutra",
      data: { memberId: data.memberId },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const memberId = event.notification.data && event.notification.data.memberId;
  const path = /^[0-9a-f-]{36}$/i.test(memberId || "")
    ? `/dashboard/family/${memberId}`
    : "/dashboard";
  const url = new URL(path, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      // navigate() rejects for windows this worker does not control yet.
      return open.navigate(url).catch(() => self.clients.openWindow(url));
    }),
  );
});
