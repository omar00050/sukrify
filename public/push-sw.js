/* Web Push handlers, loaded by the main service worker via importScripts. */
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = typeof payload.title === "string" && payload.title ? payload.title : "Sukrify";
  const body = typeof payload.body === "string" ? payload.body : "";
  const options = {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    lang: payload.lang === "en" ? "en" : "ar",
    tag: typeof payload.tag === "string" ? payload.tag : undefined,
    data: {
      url: typeof payload.url === "string" && payload.url.startsWith("/")
        ? payload.url
        : "/dashboard",
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
