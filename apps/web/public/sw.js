/* HackRadar service worker: shows deadline reminder push notifications. */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "HackRadar", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "HackRadar";
  const options = {
    body: data.body || "You have a HackRadar reminder.",
    data: { url: data.url || "/notifications" },
    tag: data.tag || "hackradar-reminder",
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/notifications";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          if ("navigate" in client) {
            try {
              await client.navigate(target);
            } catch {
              // Ignore navigation errors and just focus the window.
            }
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
