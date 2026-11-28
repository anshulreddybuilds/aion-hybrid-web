/* AION / Ghost-Math service worker: RETIRED (v18, 29 Nov 2026).
 * Created by Anshul Reddy for #BuildHybridAI 2026.
 *
 * The older AION pages registered a worker here that cached the old home page
 * ("/" = the quote checker) and served it cache-first. Ghost-Math is now "/",
 * and it works without a service worker. Browsers re-check /sw.js on every visit
 * (Firebase serves it with no-cache), so a returning visitor picks up this
 * version, which:
 *   - deletes only the old worker's own caches ("aion-hybrid-shell-*"),
 *   - unregisters itself,
 *   - reloads only tabs that are showing "/" (the old cached home page), so they
 *     get Ghost-Math straight away. That cannot loop: the new home page never
 *     registers a worker. Tabs on the old quote/dashboard pages are not reloaded
 *     (those pages register this file again).
 * The full previous worker is in git history.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.indexOf("aion-hybrid-shell-") === 0).map((k) => caches.delete(k)));
    } catch (e) { /* nothing to clear */ }
    try { await self.registration.unregister(); } catch (e) { /* already gone */ }
    try {
      const tabs = await self.clients.matchAll({ type: "window" });
      tabs.forEach((c) => { try { const p = new URL(c.url).pathname; if (p === "/" || p === "/index.html") c.navigate(c.url); } catch (e) { /* ignore */ } });
    } catch (e) { /* no tabs */ }
  })());
});
/* No fetch handler: every request goes straight to the network. */
