/* Family Play : service worker des notifications push (Firebase Cloud Messaging).
   Il reçoit les messages quand l'application est fermée ou en arrière-plan et les affiche ;
   un appui sur la notification ouvre l'application. La configuration est publique (comme dans index.html).
   Il sert aussi de service worker de l'application : un seul par portée. Les fichiers de l'application sont lus sur le réseau en priorité
   (toujours la dernière version) et gardés pour ouvrir l'écran même sans connexion ; les données, elles, viennent de la base en direct. */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyB8HXhrtFJyC-zelf3KE4KA2yPKMPbNRII",
  authDomain: "taches-foyer.firebaseapp.com",
  projectId: "taches-foyer",
  storageBucket: "taches-foyer.firebasestorage.app",
  messagingSenderId: "391719656519",
  appId: "1:391719656519:web:d5d2cec57ed372447f2562"
});
firebase.messaging();

const SHELL_CACHE = 'family-play-shell-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'logo.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('family-play-shell-') === 0 && k !== SHELL_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;  // la base et les scripts Firebase ne passent pas par ici
  e.respondWith(
    fetch(r, r.mode === 'navigate' ? {cache: 'no-cache'} : undefined)
      .then(res => { if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(SHELL_CACHE).then(c => c.put(r, copy)); } return res; })
      .catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
