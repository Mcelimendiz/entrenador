// Cache para que la app abra rapido y funcione con mala cobertura en el gimnasio.
const VERSION = 'entrenador-v6';
const PROPIOS = [
  './', 'index.html', 'styles.css', 'config.js', 'manifest.webmanifest',
  'js/app.js', 'js/entreno.js', 'js/motor.js', 'js/ejercicios.js', 'js/geo.js', 'js/pose.js', 'js/voz.js', 'js/db.js',
  'js/camara.js', 'js/mano.js', 'js/graficas.js', 'js/ui.js', 'js/plantillas.js', 'js/correr.js', 'js/come.js', 'js/progreso.js', 'js/plan.js', 'js/guia.js', 'js/anim.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
const EXTERNOS = ['cdn.jsdelivr.net', 'storage.googleapis.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PROPIOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    // red primero: siempre la ultima version si hay conexion
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); return r; })
        .catch(() => caches.match(e.request)),
    );
    return;
  }
  if (EXTERNOS.includes(url.hostname)) {
    // librerias y modelo con version fija: cache primero
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); }
        return r;
      })),
    );
  }
});
