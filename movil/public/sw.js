// Guarda la app entera en el dispositivo para que abra sin conexión. sw-archivos.js lo genera la
// compilación con la lista de archivos y una versión que cambia cuando cambia alguno.
importScripts('sw-archivos.js');

const CACHE = `volleystats-${self.VERSION}`;

self.addEventListener('install', (evento) => {
    evento.waitUntil(caches.open(CACHE).then(cache => cache.addAll(self.ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))));
});

self.addEventListener('activate', (evento) => {
    evento.waitUntil(caches.keys().then(nombres => Promise.all(
        nombres.filter(n => n.startsWith('volleystats-') && n !== CACHE).map(n => caches.delete(n))
    )));
});

self.addEventListener('fetch', (evento) => {
    const { request } = evento;
    if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
    const buscada = request.mode === 'navigate' ? './' : request;
    evento.respondWith(caches.open(CACHE).then(cache => cache.match(buscada, { ignoreVary: true })).then(guardada => guardada || fetch(request)));
});
