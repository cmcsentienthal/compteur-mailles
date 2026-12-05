/* Service worker du Compteur de mailles
 *
 * ════════════════════════════════════════════════════════════════════
 *  À CHAQUE MISE EN LIGNE D'UNE NOUVELLE VERSION, CHANGER LE NUMÉRO
 *  CI-DESSOUS. Sinon les personnes qui ont installé l'appli gardent
 *  l'ancien contenu en cache, et tu n'as aucun moyen de le voir.
 * ════════════════════════════════════════════════════════════════════
 */
const VERSION = '1.00.04';

const CACHE = `compteur-mailles-${VERSION}`;
const CACHE_MODELE = 'compteur-modele';   // le modèle de voix (41 Mo), le temps de son installation : jamais effacé ici

const A_PRECHARGER = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './voix.js',
  './capture.js',
  './manifest.json',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './vosk/vosk.wasm.js',
  './vosk/vosk.worker.js',
  './vosk/vosk.wasm'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(A_PRECHARGER);
    await self.skipWaiting();
  })());
});

// Activation : on supprime les caches des versions précédentes (sauf celui du modèle de voix).
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const noms = await caches.keys();
    await Promise.all(noms.filter((n) => n !== CACHE && n !== CACHE_MODELE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const requete = e.request;
  if (requete.method !== 'GET') return;
  const url = new URL(requete.url);
  if (url.origin !== self.location.origin) return;

  // Le modèle de voix : servi depuis la copie téléchargée par la page (avec sa barre de progression),
  // sinon directement par le réseau. Jamais mis dans le cache de l'appli (le moteur le garde de son côté).
  if (url.pathname.includes('/modele/')) {
    e.respondWith((async () => {
      const copie = await (await caches.open(CACHE_MODELE)).match(requete.url);
      return copie || fetch(requete);
    })());
    return;
  }

  // Le reste : le réseau d'abord (toujours la dernière version), le cache en secours (hors ligne).
  e.respondWith((async () => {
    try {
      const reponse = await fetch(requete);
      if (reponse && reponse.ok) {
        const cache = await caches.open(CACHE);
        cache.put(requete, reponse.clone());
      }
      return reponse;
    } catch (err) {
      const enCache = await caches.match(requete, { ignoreSearch: true });
      if (enCache) return enCache;
      if (requete.mode === 'navigate') {
        const accueil = await caches.match('./index.html');
        if (accueil) return accueil;
      }
      throw err;
    }
  })());
});
