// Keeps the app's own files for offline use. Google and weather answers are never stored here.
const V = 'td-2d70921816fe';
const FILES = ["./","css/app.css","css/rain.svg","fonts/geist-latin-400-normal.woff2","fonts/geist-latin-500-normal.woff2","fonts/geist-latin-600-normal.woff2","fonts/geist-mono-latin-500-normal.woff2","icons/icon-192.png","icons/icon-512.png","index.html","js/academic.js","js/attendance.js","js/backup.js","js/calendar.js","js/classes.js","js/clock.js","js/dial.js","js/exam-screens.js","js/exams.js","js/fit.js","js/folder.js","js/google.js","js/home.js","js/ids.js","js/import-sheet.js","js/main.js","js/model.js","js/notes-db.js","js/notes.js","js/posted.js","js/power.js","js/reminders.js","js/schedule.js","js/settings.js","js/store.js","js/tablet.js","js/ui.js","js/vtop-sync.js","js/vtop.js","js/weather.js","manifest.webmanifest","vendor/pdf/pdf.min.mjs","vendor/pdf/pdf.worker.min.mjs"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('td-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request).then((r) => { if (r.ok && url.pathname.includes('/vendor/')) c.put(e.request, r.clone()); return r; })));
});
