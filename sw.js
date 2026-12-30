/* Prana service worker: network first, always asking the server for the latest copy (so updates show right away), cache fallback (so it works offline,
   e.g. in a store with no signal). Bump VERSION only if you need to force-clear old caches. */
const VERSION = 'prana-v21';
const VIDEO_GUIDES = ['catcow', 'agnisar', 'walk', 'windrelief', 'vajrasana'];
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'content/meals.js', 'content/meals-home.js', 'content/shop.js', 'content/practices.js', 'content/learn.js', 'content/quotes.js', 'content/figures.js',
  'img/practice-editorial.webp',
  ...['body', 'breath', 'digest', 'posture', 'mind', 'home', 'oral-care', 'clothes', 'eye-splash', 'daylight-path'].map(name => 'img/practice/' + name + '.webp'),
  ...['teeth', 'dry-brushing', 'singing-bowl', 'evening-walk', 'movement'].map(name => 'img/practice/' + name + '.webp'),
  ...['neti-pot', 'light-day', 'bath-linen', 'wall-mat', 'river-stone'].map(name => 'img/practice/' + name + '.webp'),
  ...['balanced-lotus', 'terracotta-embers', 'sauna-stones'].map(name => 'img/practice/' + name + '.webp'),
  'img/poses/sit.webp', 'img/poses/nadi.webp', 'img/poses/bhramari.webp', 'img/poses/vajrasana.webp', 'img/poses/twist.webp', 'img/poses/cat.webp', 'img/poses/cow.webp', 'img/poses/windrelief.webp', 'img/poses/legsup.webp', 'img/poses/rest.webp', 'img/poses/agnisar.webp', 'img/poses/trataka.webp', 'img/poses/walk.webp', 'img/poses/earth.webp', 'img/poses/neti.webp',
  'img/meals/kitchari.webp', 'img/meals/lentil-spinach.webp', 'img/meals/chapati.webp', 'content/chakras.js', 'img/chakra-figure.webp',
  'img/poses/abhyanga-arm.webp', 'img/poses/abhyanga-knee.webp', 'img/poses/kapal.webp',
  ...VIDEO_GUIDES.map(name => 'img/pose-guides/guide-' + name + '.webp'),
  ...['sit', 'twist', 'legsup', 'nadi'].map(name => 'img/pose-guides/' + name + '.webp'),
  'fonts/mukta-400.woff2', 'fonts/mukta-600.woff2', 'fonts/mukta-700.woff2', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'icons/icon-maskable-512.png', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

const ON_DEMAND_MEDIA = [
  ...VIDEO_GUIDES.map(name => 'video/guide-' + name + '.mp4'),
  'audio/rest-intro.mp3'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async cache => {
    await cache.addAll(SHELL); // Media is cached on first play to save mobile data.
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function mediaResponse(req, e) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(req.url);
  if (!cached) {
    // Play from the network now; save a full copy in the background so it works offline next time.
    e.waitUntil(fetch(req.url).then(r => r.status === 200 ? cache.put(req.url, r) : null).catch(() => {}));
    return fetch(req);
  }
  const range = req.headers.get('Range');
  if (!range) return cached;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match || (!match[1] && !match[2])) return cached;
  const bytes = await cached.arrayBuffer();
  const size = bytes.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}});
  }
  return new Response(bytes.slice(start, end + 1), {status: 206, headers: {
    'Content-Type': cached.headers.get('Content-Type') || (req.url.endsWith('.mp3') ? 'audio/mpeg' : 'video/mp4'),
    'Accept-Ranges': 'bytes',
    'Content-Range': `bytes ${start}-${end}/${size}`,
    'Content-Length': String(end - start + 1)
  }});
}
function timeout(ms) { return new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms)); }
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // store lookups, maps: straight to network
  if (ON_DEMAND_MEDIA.some(path => new URL(path, self.registration.scope).href === url.href)) {
    e.respondWith(mediaResponse(req, e));
    return;
  }
  // App files: network first with a short timeout, then cache.
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    try {
      const res = await Promise.race([fetch(req, {cache: 'no-cache'}), timeout(3500)]);
      if (res && res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      return (await c.match(req, {ignoreSearch: true})) || (req.mode === 'navigate' ? c.match('index.html') : Response.error());
    }
  })());
});
