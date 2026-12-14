/**
 * 网页版的跨域放行（D-278）：浏览器里的页面调函数，先发一趟 OPTIONS 预检，回答里还得带上允许的来源，不然浏览器把响应扣下。
 * 只认自己的网页：本机预览（localhost / 127.0.0.1 / [::1]，任意端口）、EAS Hosting 上这个项目的地址、Secrets `WEB_ORIGINS` 里列的（逗号分隔，绑自己的域名时填）。
 * App 的请求不带 Origin，原样走；别的来源不加头，浏览器自己会拦。认人仍然只靠 JWT——这里不是鉴权。
 */

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
/** EAS Hosting：项目的子域名是 ringring-app——正式地址 `ringring-app.expo.app`，每次部署另有一个 `ringring-app--<部署号>.expo.app` */
const HOSTED = /^https:\/\/ringring-app(--[a-z0-9]+)?\.expo\.app$/;
const EXTRA = (Deno.env.get('WEB_ORIGINS') ?? '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export function allowedOrigin(req: Request): string | null {
  const origin = req.headers.get('Origin');
  if (!origin) return null;
  return LOCAL.test(origin) || HOSTED.test(origin) || EXTRA.includes(origin) ? origin : null;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    // 页面要读的响应头：最新钱包（D-217）、通话流式合成的采样率（D-232）
    'Access-Control-Expose-Headers': 'x-wallet, x-sample-rate',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** 包在函数入口外面：预检当场答；其余照常处理，回答补上跨域头 */
export async function withCors(req: Request, handle: (req: Request) => Promise<Response>): Promise<Response> {
  const origin = allowedOrigin(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: origin ? corsHeaders(origin) : {} });
  const res = await handle(req);
  if (!origin) return res;
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders(origin))) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
