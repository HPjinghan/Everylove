/**
 * 网页版的本机文件（D-278）：expo-file-system 在浏览器里没有实现。这里用 Cache Storage 补一个同名的小文件系统——
 * 文件的地址是本站的 /_fs/doc/…，内容存在缓存里，public/sw.js 把对这些地址的请求答出来，所以 <img> / <audio> 拿地址直接能用，
 * App 里存路径、读路径的代码不用改。只补了工程用到的那几个函数；metro.config.js 只在 web 平台把 'expo-file-system/legacy' 指到这里，
 * App（iOS）不经过这个文件。
 */

const FS_CACHE = 'ringring-fs-v1';
const ROOT = `${globalThis.location?.origin ?? ''}/_fs/`;

export const documentDirectory = `${ROOT}doc/`;
export const cacheDirectory = `${ROOT}cache/`;
export const EncodingType = { UTF8: 'utf8', Base64: 'base64' };
export const FileSystemUploadType = { BINARY_CONTENT: 0, MULTIPART: 1 };

const MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  webm: 'audio/webm',
  json: 'application/json',
  txt: 'text/plain',
};
const mimeOf = (uri) => MIME[(uri.split('?')[0].split('.').pop() ?? '').toLowerCase()] ?? 'application/octet-stream';
/** 是不是这个小文件系统里的地址 */
const mine = (uri) => typeof uri === 'string' && uri.startsWith(ROOT);
const keyOf = (uri) => new URL(uri).pathname;
const open = () => caches.open(FS_CACHE);

function toBytes(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function put(uri, body, type) {
  const headers = { 'content-type': type || mimeOf(uri), 'accept-ranges': 'bytes', 'x-fs-mtime': String(Date.now()) };
  if (body instanceof Blob) headers['content-length'] = String(body.size);
  await (await open()).put(keyOf(uri), new Response(body, { headers }));
}

/** 取内容：自己的地址从缓存取；别的（相册选图的 blob:、data:、网络地址）当场去拿 */
async function blobOf(uri) {
  if (mine(uri)) {
    const hit = await (await open()).match(keyOf(uri));
    if (!hit) throw new Error(`File not found: ${uri}`);
    return hit.blob();
  }
  const res = await fetch(uri);
  if (!res.ok) throw new Error(`Cannot read ${uri.slice(0, 40)}: ${res.status}`);
  return res.blob();
}

export async function getInfoAsync(uri) {
  if (!mine(uri)) {
    try {
      const blob = await blobOf(uri);
      return { exists: true, uri, size: blob.size, isDirectory: false, modificationTime: Date.now() / 1000 };
    } catch {
      return { exists: false, uri, isDirectory: false };
    }
  }
  const hit = await (await open()).match(keyOf(uri));
  if (!hit) return { exists: false, uri, isDirectory: false };
  const size = hit.type === 'opaque' ? 0 : (await hit.blob()).size;
  return { exists: true, uri, size, isDirectory: false, modificationTime: Number(hit.headers.get('x-fs-mtime') || Date.now()) / 1000 };
}

/** 目录是虚的：路径前缀就是目录 */
export async function makeDirectoryAsync() {}

export async function writeAsStringAsync(uri, contents, options = {}) {
  const body = options.encoding === EncodingType.Base64 ? new Blob([toBytes(contents)], { type: mimeOf(uri) }) : new Blob([contents], { type: mimeOf(uri) });
  await put(uri, body);
}

export async function readAsStringAsync(uri, options = {}) {
  const blob = await blobOf(uri);
  return options.encoding === EncodingType.Base64 ? toBase64(await blob.arrayBuffer()) : blob.text();
}

export async function deleteAsync(uri) {
  const cache = await open();
  const key = keyOf(uri);
  if (!key.endsWith('/')) {
    await cache.delete(key);
    return;
  }
  for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith(key)) await cache.delete(req);
}

export async function copyAsync({ from, to }) {
  const blob = await blobOf(from);
  await put(to, blob, blob.type || undefined);
}

export async function moveAsync({ from, to }) {
  await copyAsync({ from, to });
  if (mine(from)) await deleteAsync(from);
}

/** 目录下一层的文件名 */
export async function readDirectoryAsync(dirUri) {
  const prefix = keyOf(dirUri.endsWith('/') ? dirUri : `${dirUri}/`);
  const names = new Set();
  for (const req of await (await open()).keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith(prefix)) names.add(decodeURIComponent(path.slice(prefix.length).split('/')[0]));
  }
  return [...names];
}

/**
 * 下载到本机：对方允许跨域读就按正常响应存；不允许（生图供应商的图床）就按「只能显示、读不出内容」的方式存——
 * <img> 照样能显示，只是之后拿不到它的字节。
 */
export async function downloadAsync(url, fileUri) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    res = await fetch(url, { mode: 'no-cors' });
  }
  if (res.type !== 'opaque' && !res.ok) return { uri: fileUri, status: res.status, headers: {} };
  if (res.type === 'opaque') {
    await (await open()).put(keyOf(fileUri), res);
  } else {
    const blob = await res.blob();
    await put(fileUri, blob, blob.type || undefined);
  }
  return { uri: fileUri, status: 200, headers: {} };
}

export async function uploadAsync(url, fileUri, options = {}) {
  const blob = await blobOf(fileUri);
  const typed = options.mimeType ? new Blob([blob], { type: options.mimeType }) : blob;
  let body = typed;
  if (options.uploadType === FileSystemUploadType.MULTIPART) {
    body = new FormData();
    for (const [k, v] of Object.entries(options.parameters ?? {})) body.append(k, v);
    body.append(options.fieldName ?? 'file', typed, fileUri.split('/').pop() || 'file');
  }
  const res = await fetch(url, { method: options.httpMethod ?? 'POST', headers: options.headers, body });
  return { status: res.status, headers: {}, body: await res.text() };
}
