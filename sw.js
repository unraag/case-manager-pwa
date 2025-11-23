const CACHE='case-manager-v4-cache-v1';
const toCache=['./','./index.html','./app.css','./app.js','./manifest.json','./icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(toCache))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => e.respondWith(caches.match(e.request).then(r=> r || fetch(e.request))));
self.addEventListener('message', ev => { const d=ev.data||{}; if(d && d.type==='show-notification'){ self.registration.showNotification(d.title, d.options||{}); } });
self.addEventListener('notificationclick', ev => { ev.notification.close(); ev.waitUntil(clients.matchAll({type:'window'}).then(list => list[0]?list[0].focus():clients.openWindow('./index.html'))); });
