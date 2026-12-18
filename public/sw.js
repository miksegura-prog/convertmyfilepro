// Retirement marker for the old /sw.js advertising worker.
// Keep this safe, same-origin file so browsers can replace any cached
// legacy worker. No advertising code, push handlers or external imports.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.registration.unregister());
});
