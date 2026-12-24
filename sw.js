// Jarvis Grafik service worker: ilova qobig'ini keshlash (internetsiz ham ochiladi).
// Binance so'rovlari keshlanmaydi — har doim tarmoqdan.
const VERSION = '1.0.0-202612241405'
const CACHE = 'jg-' + VERSION
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-32.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('jg-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// signal xabari bosilsa — ilova oynasi ochiladi (bor bo'lsa — oldinga)
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus()
      return self.clients.openWindow ? self.clients.openWindow('./') : undefined
    })
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    // avval tarmoq (yangi versiya darhol keladi), internet bo'lmasa — kesh
    // brauzer HTTP keshi (GitHub Pages: max-age=600) eski versiyani 10 daqiqagacha berardi — har doim serverdan tekshiriladi
    e.respondWith(
      fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put('./index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    )
    return
  }
  e.respondWith(caches.match(req).then((r) => r || fetch(req)))
})
