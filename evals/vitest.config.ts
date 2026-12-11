/**
 * 固定题库（D-276）：真的调模型，要花钱——不在 `npm test` 里，单独跑 `npm run eval:chat`。
 * 走的是 App 自己的那条路（分段表装配 → 供应商的请求体 → 拆气泡 / 剥暗号），量的是她最后看到的字。
 * key 从 .env.local 读进测试进程，不打印；参数见 evals/chat/chat.eval.ts 文件头。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 只取评测用得上的几项，别的 key 不进进程 */
function envLocal(keys: string[]): Record<string, string> {
  const file = path.join(root, '.env.local');
  if (!fs.existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (keys.includes(k)) out[k] = line.slice(eq + 1).trim();
  }
  return out;
}

export default defineConfig({
  root,
  resolve: { alias: { '@': root } },
  test: {
    environment: 'node',
    include: ['evals/**/*.eval.ts'],
    setupFiles: ['evals/setup.ts', 'tests/setup.ts'],
    // 千帆的 key 只为让「TA 能发图」那段规则和线上一样出现在 prompt 里，评测不调生图
    env: envLocal(['EXPO_PUBLIC_LLMGATEWAY_API_KEY', 'EXPO_PUBLIC_ANTHROPIC_MODEL', 'EXPO_PUBLIC_QIANFAN_API_KEY']),
    testTimeout: 40 * 60_000,
    fileParallelism: false,
  },
});
