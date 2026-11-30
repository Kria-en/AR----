/* 校园AR寻宝 Service Worker：离线壳 + 静态资源缓存优先，API 始终走网络。
   版本号在构建时注入，每次部署都会生成新的缓存命名空间，避免旧缓存长期堆积。 */
const VERSION = '__SW_VERSION__'
const SHELL_CACHE = `shell-${VERSION}`
const RUNTIME_CACHE = `runtime-${VERSION}`
const SHELL_ASSETS = ['/index.html', '/manifest.webmanifest', '/icon.svg']
const MAX_RUNTIME_ENTRIES = 80

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)))
})

// 更新由页面提示后主动触发，避免静默刷新打断用户操作
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !key.endsWith(`-${VERSION}`)).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

// 控制运行时缓存体积：超出的按插入顺序删除最旧条目
async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  if (keys.length <= maxEntries) return
  await Promise.all(keys.slice(0, keys.length - maxEntries).map((key) => cache.delete(key)))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return undefined

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return undefined
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    url.pathname.startsWith('/uploads/')
  ) {
    return undefined
  }

  if (request.mode === 'navigate') {
    // HTML 永远优先取网络，避免部署后旧页面引用已删除的构建资源
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          const copy = response.clone()
          caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy))
          return response
        })
        .catch(() => caches.match('/index.html'))
    )
    return undefined
  }

  // 带哈希的构建资源可长期缓存；请求失败时回退缓存
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request)
          .then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone()
              caches
                .open(RUNTIME_CACHE)
                .then((cache) => cache.put(request, copy))
                .then(() => trimCache(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES))
                .catch(() => {})
            }
            return response
          })
          .catch(() => cached)
    )
  )
  return undefined
})
