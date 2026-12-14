#!/usr/bin/env node
/**
 * 发网页版（D-278）：`npm run release:web`（先发到一个预览地址）/ `npm run release:web -- --prod`（换到正式地址）
 * 和热更脚本（release-update.mjs，D-183）同一套规矩：
 * 1. 工作区必须干净（expo export 打的是磁盘，不是 HEAD）；
 * 2. 只带 Supabase 公开配置导出（EXPO_NO_DOTENV=1，其余 EXPO_PUBLIC_* 一律不进环境）——网页的包谁都能下载来看；
 * 3. 扫 dist-web 里有没有 .env.local 的任何一个 key 值、或 sk-ant- / bce-v3 / sk_ 这类前缀——有就中止，不发；
 * 4. eas deploy 把这份 dist-web 发到 EAS Hosting。
 * --dirty 跳过第 1 步（自担风险）；--no-deploy 只打包和扫描、不发（本机看一眼：npx serve -s dist-web）。
 * 第一次发要给项目定子域名：--dev-domain=名字（之后的地址都是 名字.expo.app / 名字--部署号.expo.app，定了不用再带）。
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const dirtyOk = args.includes('--dirty');
const prod = args.includes('--prod');
const deploy = !args.includes('--no-deploy');
const devDomain = args.find((a) => /^--dev-domain=[a-z0-9-]+$/.test(a));
const OUT = 'dist-web';
const KEEP = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];

const sh = (cmd, env = process.env) => execSync(cmd, { stdio: 'inherit', env, shell: true });
const out = (cmd) => execSync(cmd, { encoding: 'utf8', shell: true });

/* 1. 工作区干净 */
const status = out('git status --porcelain').trim();
if (status && !dirtyOk) {
  console.error('工作区不干净，expo export 打的是磁盘不是 HEAD：先提交 / 收起。要硬发加 --dirty。\n' + status);
  process.exit(1);
}

/* 2. 读 .env.local：公开配置带上，其余的值记下来当作要扫的秘密 */
const dotenv = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
const kv = {};
for (const line of dotenv.split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (m) kv[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const env = { ...process.env, EXPO_NO_DOTENV: '1' };
for (const k of Object.keys(env)) if (k.startsWith('EXPO_PUBLIC_') && !KEEP.includes(k)) delete env[k];
for (const k of KEEP) if (kv[k]) env[k] = kv[k];
if (!env.EXPO_PUBLIC_SUPABASE_URL || !env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
  console.error('.env.local 里没有 Supabase 公开配置：网页版没有它连不上服务器。');
  process.exit(1);
}
const secrets = Object.entries(kv)
  .filter(([k, v]) => !KEEP.includes(k) && !/_MODEL$/.test(k) && v.length >= 12)
  .map(([k, v]) => ({ name: k, value: v }));
const PATTERNS = [/sk-ant-[A-Za-z0-9_-]{8,}/, /bce-v3\/[A-Za-z0-9_\/-]{8,}/, /\bsk_[A-Za-z0-9]{20,}/];

/* 3. 导出 */
rmSync(OUT, { recursive: true, force: true });
sh(`npx expo export --platform web --output-dir ${OUT} --max-workers 4`, env);

/* 4. 扫：任何一个 key 值或前缀出现 = 泄漏 */
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|json|map|html|css|txt)$/.test(name)) files.push(p);
  }
};
walk(OUT);
let leaked = false;
for (const f of files) {
  const text = readFileSync(f, 'latin1');
  for (const s of secrets) if (text.includes(s.value)) { console.error(`泄漏：${f} 里有 ${s.name} 的值`); leaked = true; }
  for (const re of PATTERNS) if (re.test(text)) { console.error(`泄漏：${f} 匹配 ${re}`); leaked = true; }
}
if (leaked) {
  console.error(`${OUT} 里有上游 key，不发。`);
  process.exit(1);
}
console.log(`${OUT} 干净（扫了 ${files.length} 个文件、${secrets.length} 个值）。`);

/* 5. 发布（eas-cli 只读环境变量里的 EXPO_TOKEN，不读 .env.local：这里替它带上） */
if (!deploy) process.exit(0);
if (!env.EXPO_TOKEN && kv.EXPO_TOKEN) env.EXPO_TOKEN = kv.EXPO_TOKEN;
sh(`npx eas-cli@latest deploy --export-dir ${OUT} --non-interactive${prod ? ' --prod' : ''}${devDomain ? ' ' + devDomain : ''}`, env);
