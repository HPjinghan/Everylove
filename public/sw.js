/*
 * 网页版的本机文件（D-278）：App 把照片、立绘、语音存成本站 /_fs/ 下的地址，内容在浏览器的 Cache Storage 里
 * （写入在 scripts/web/file-system-shim.js）。这里把对这些地址的请求从缓存里答出来，<img> / <audio> 拿地址直接能用。
 * 别的请求一概不碰——页面和脚本照旧走网络，不存在「旧版本卡在缓存里」的问题。
 */
const FS_CACHE = 'ringring-fs-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/_fs/')) return;
  event.respondWith(serve(event.request, url.pathname));
});

async function serve(request, key) {
  const cache = await caches.open(FS_CACHE);
  const hit = await cache.match(key);
  if (!hit) return new Response('', { status: 404 });
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range || hit.type === 'opaque') return hit;
  // Safari 放音频是一段一段取的：按 Range 切出来回 206，整段回 200 它不放
  const blob = await hit.blob();
  const size = blob.size;
  let start = range[1] ? Number(range[1]) : 0;
  let end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (!range[1] && range[2]) {
    start = Math.max(0, size - Number(range[2]));
    end = size - 1;
  }
  if (start > end || start >= size) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'content-type': hit.headers.get('content-type') || 'application/octet-stream',
      'content-range': `bytes ${start}-${end}/${size}`,
      'content-length': String(end - start + 1),
      'accept-ranges': 'bytes',
    },
  });
}
