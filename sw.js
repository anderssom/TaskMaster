// Guarda os arquivos do app para abrir rápido e funcionar como PWA.
// Rede primeiro (pega sempre a versão nova), cache se estiver offline.
// Os dados do Supabase (outro domínio) nunca passam por aqui.
const CACHE = 'taskmaster-v1';
const ARQUIVOS = [
    './',
    'index.html',
    'app.js',
    'icon.svg',
    'manifest.webmanifest',
    'assets/styles.css',
    'assets/vendor/all.min.css',
    'assets/vendor/supabase.js',
    'assets/vendor/Sortable.min.js'
];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys()
            .then((chaves) => Promise.all(chaves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (e.request.method !== 'GET' || url.origin !== location.origin) return;
    e.respondWith(
        fetch(e.request)
            .then((resp) => {
                if (resp.ok) {
                    const copia = resp.clone();
                    caches.open(CACHE).then((c) => c.put(e.request, copia));
                }
                return resp;
            })
            .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
});
