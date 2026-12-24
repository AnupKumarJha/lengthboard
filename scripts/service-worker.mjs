// SPDX-License-Identifier: GPL-3.0-or-later
// Runs after the site is built. Writes dist/sw.js, which keeps a copy of every file so the site works
// with no connection after the first visit, and makes every page register it.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const walk = (d) =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const path = (from, to) => relative(from, to).split('\\').join('/');

// Every page registers the worker, whichever one a visitor opens first.
writeFileSync(
  'dist/offline.js',
  "navigator.serviceWorker?.register(new URL('sw.js', document.currentScript.src));\n",
);
for (const page of walk('dist').filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(page, 'utf8');
  const tag = `<script defer src="${path(dirname(page), join('dist', 'offline.js'))}"></script>`;
  if (!html.includes(tag)) writeFileSync(page, html.replace('</head>', `${tag}</head>`));
}

const files = walk('dist')
  .filter((f) => !/\.(map|mp4|webm)$|(sw\.js|404\.html|preview\.png)$/.test(f))
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(f));
const { name } = JSON.parse(readFileSync('package.json', 'utf8'));
const version = `${name}-${hash.digest('hex').slice(0, 12)}`;
const list = files.map((f) => `./${path('dist', f)}`);

const worker = `const NAME = ${JSON.stringify(`${name}-`)}, VERSION = ${JSON.stringify(version)}, FILES = ${JSON.stringify(list)};

// Some hosts redirect page.html to page, and browsers refuse to open a page from a stored redirect. Keep a plain copy.
const download = async (file) => {
  const r = await fetch(new Request(file, { cache: file.startsWith('./assets/') ? 'default' : 'reload' }));
  if (!r.ok) throw new Error(file + ' answered ' + r.status);
  return r.redirected ? new Response(await r.blob(), { status: r.status, headers: r.headers }) : r;
};
const stored = async (url) => {
  const cache = await caches.open(VERSION);
  const path = url.pathname.replace(/\\/$/, '');
  for (const key of [url.pathname, path + '.html', path + '/index.html']) {
    const hit = await cache.match(new URL(key, url));
    if (hit) return hit;
  }
};
// Pages: the newest one if the connection answers within 2.5 seconds, otherwise the stored one.
const page = async (request, url) => {
  const copy = await stored(url);
  const network = fetch(request);
  if (!copy) return network;
  return Promise.race([
    network.then((r) => (r.status < 500 ? r : copy), () => copy),
    new Promise((done) => setTimeout(done, 2500, copy)),
  ]);
};

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(VERSION);
  await Promise.all(FILES.map(async (f) => cache.put(f, await download(f))));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const old of await caches.keys()) if (old.startsWith(NAME) && old !== VERSION) await caches.delete(old);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(e.request.mode === 'navigate' ? page(e.request, url) : stored(url).then((hit) => hit ?? fetch(e.request)));
});
`;
writeFileSync('dist/sw.js', worker);
console.log(`service worker: ${list.length} files, version ${version}`);
