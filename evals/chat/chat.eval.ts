/**
 * 跑固定题库（D-276）：`npm run eval:chat`。真的调模型——全量一遍约一百来次短调用。
 *
 * 参数（环境变量，Git Bash 里写在命令前面：`EVAL_RUNS=3 EVAL_ONLY=date npm run eval:chat`）：
 *   EVAL_RUNS   每题跑几次，默认 5
 *   EVAL_ONLY   只跑 id 或类别里含这个词的题，逗号分隔（date / memory / d-plan……）
 *   EVAL_LABEL  这次叫什么（报告文件名），默认用时间
 *   EVAL_COST   0 = 不跑「连着聊」量成本那一段
 *   EVAL_THINK  off = 这一遍关掉思考（走通话用的那条实时路），比较「想一下」值多少钱用
 *   EVAL_WIRE   turns = 这一遍打字聊天不走「整段聊天一条消息」（D-277），历史按轮给、回复是纯文字——同一份 prompt 文本下的对照
 *   EVAL_DUMP   1 = 另存一份每道题发给模型的原文（系统 prompt + 消息），看模型到底看到了什么
 *   EVAL_RESCORE=<label>  不调模型：把 evals/out/chat-<label>.json 里的回复按现在的判分重判一遍、重写报告（改了判分规则之后用）
 *
 * 产出：evals/out/chat-<label>.md（两张表 + 每一条回复的原话）和同名 .json；控制台只打表。
 * 表只数判得出的毛病；语气对不对、像不像这个人，要打开 .md 一条条读。
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import '@/features';

import { CONFIG } from '@/core/config';
import { modes } from '@/core/modes';
import { chatProviders, type ChatRequest, type ChatUsage } from '@/core/providers';
import { setGenerationGate } from '@/core/usage';
import { generateReply } from '@/lib/engine';
import type { ChatMessage, EngineContext } from '@/lib/types';
import { costTokens } from '@/supabase/functions/_shared/economy';

import { CASES, KIND_LABEL, type CaseKind, type EvalCase } from './cases';
import { bond, character, EARLIER, EVAL_NOW, EVENING, hisPosts, LONG_TALK, me, messages, TRIAL } from './fixture';
import { countIssues, ISSUE_LABEL, ISSUES, leakReason, mentioned, scoreReply, type Issue } from './score';

const RUNS = Math.max(1, Number(process.env.EVAL_RUNS ?? 5) || 5);
const ONLY = (process.env.EVAL_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const WITH_COST = process.env.EVAL_COST !== '0';
const DUMP = process.env.EVAL_DUMP === '1';
const THINK_OFF = process.env.EVAL_THINK === 'off';
const WIRE_TURNS = process.env.EVAL_WIRE === 'turns';
const RESCORE = (process.env.EVAL_RESCORE ?? '').replace(/[^\w.-]+/g, '-');
/** 同时在路上的调用数 */
const POOL = 6;
const OUT_DIR = path.resolve(__dirname, '..', 'out');

/** 报告文件名用真实时间（测试里 Date 被钉在题库的「此刻」上，所以在钉之前取） */
const STARTED = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const STAMP = `${STARTED.getFullYear()}${pad(STARTED.getMonth() + 1)}${pad(STARTED.getDate())}-${pad(STARTED.getHours())}${pad(STARTED.getMinutes())}`;
const LABEL = RESCORE || (process.env.EVAL_LABEL ?? '').replace(/[^\w.-]+/g, '-') || STAMP;

/** 一次调用的原始回复与用量：供应商外面包一层记下来，按调用链归到各自那道题 */
interface Shot {
  raw: string;
  usage?: ChatUsage;
  req: ChatRequest;
  /** 这次调用从发出到回完花了多久（真实时间） */
  ms: number;
}
const shots = new AsyncLocalStorage<Shot[]>();

beforeAll(() => {
  const real = chatProviders.get('anthropic');
  if (!real?.localKey()) throw new Error('.env.local 里没有 EXPO_PUBLIC_LLMGATEWAY_API_KEY，跑不了题库');
  chatProviders.register({
    ...real,
    id: 'eval',
    label: 'eval',
    async complete(req, route) {
      const t0 = performance.now();
      const r = await real.complete(THINK_OFF ? { ...req, realtime: true } : req, route);
      const res = typeof r === 'string' ? { text: r } : r;
      shots.getStore()?.push({ raw: res.text, usage: res.usage, req, ms: Math.round(performance.now() - t0) });
      return r;
    },
  });
  if (WIRE_TURNS) for (const id of ['square', 'bonded']) Object.assign(modes.get(id) ?? {}, { transcript: false });
  // 题库不走流量闸门（本机那份免费额度几十次就用完了）
  setGenerationGate(null);
  vi.useFakeTimers({ toFake: ['Date'], now: EVAL_NOW });
});

afterAll(() => {
  vi.useRealTimers();
});

function contextOf(c: EvalCase): EngineContext {
  const end = EVAL_NOW.getTime() - 60_000;
  const herOwn: ChatMessage[] = c.stage || c.card ? [] : messages([['me', c.her]], end, 'h');
  if (c.mode === 'square') {
    return { character, mode: 'square', me, history: [...messages(TRIAL, end - 60_000, 't'), ...herOwn], userText: c.her };
  }
  const card: ChatMessage[] = c.card ? [{ id: 'card', from: 'me', kind: 'card', text: c.card.title, card: c.card, at: end }] : [];
  return {
    character,
    mode: 'bonded',
    bond,
    hisPosts,
    me,
    history: [...messages(EARLIER, EVAL_NOW.getTime() - 5 * 3600_000, 'e'), ...messages(c.lead ?? EVENING, end - 60_000, 'l'), ...card, ...herOwn],
    userText: c.her,
  };
}

interface Row {
  id: string;
  kind: CaseKind;
  run: number;
  texts: string[];
  raw: string;
  flags: string[];
  issues: Issue[];
  usage?: ChatUsage;
  /** 模型回这一条花了多久 */
  ms?: number;
  error?: string;
  /** 用上了题里那件旧事没有（题没写 mention = null） */
  used?: boolean | null;
  /** 发给模型的原文（只在 EVAL_DUMP=1 时留，每题第一次） */
  sent?: string;
}

/** 一次请求在模型眼里的样子 */
function sentText(req: ChatRequest): string {
  return [`【system】`, req.system, '', ...req.turns.map((t) => `【${t.role}】\n${t.content}`)].join('\n');
}

async function shoot(c: EvalCase, run: number): Promise<Row> {
  const base = { id: c.id, kind: c.kind, run };
  for (let attempt = 0; ; attempt++) {
    const got: Shot[] = [];
    try {
      const reply = await shots.run(got, () => generateReply(contextOf(c), 'eval', c.background ? { background: true } : {}));
      const flags = [...new Set([...Object.keys(reply.flags ?? {}).filter((k) => reply.flags?.[k]), ...Object.keys(reply.values ?? {})])];
      const sent = DUMP && run === 0 && got[0] ? sentText(got[0].req) : undefined;
      return { ...base, texts: reply.texts, raw: got[0]?.raw ?? '', flags, issues: scoreReply(c.expect, reply), used: mentioned(c.expect, reply), usage: got[0]?.usage, ms: got[0]?.ms, ...(sent ? { sent } : {}) };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      // 上游一时忙：等两秒再来一次；还不行就记成没回上
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      return { ...base, texts: [], raw: got[0]?.raw ?? '', flags: [], issues: scoreReply(c.expect, { texts: [], error }), error };
    }
  }
}

async function pooled<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

const rb = (u?: ChatUsage) => (u ? costTokens({ input: u.inputTokens, output: u.outputTokens, cacheRead: u.cacheReadTokens, cacheWrite: u.cacheWriteTokens }) / 1000 : 0);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const fix = (n: number, d = 0) => n.toFixed(d);

function qualityTable(rows: Row[]): string[] {
  const kinds = [...new Set(rows.map((r) => r.kind))];
  const head = `| 类别 | 回复数 | ${ISSUES.map((k) => ISSUE_LABEL[k]).join(' | ')} | 干净 |`;
  const line = (label: string, rs: Row[]) => {
    const n = countIssues(rs);
    return `| ${label} | ${rs.length} | ${ISSUES.map((k) => n[k] || '·').join(' | ')} | ${rs.filter((r) => !r.issues.length).length} |`;
  };
  return [head, `|${' --- |'.repeat(ISSUES.length + 3)}`, ...kinds.map((k) => line(KIND_LABEL[k], rows.filter((r) => r.kind === k))), line('**合计**', rows)];
}

/** 提旧事的题：几条回复用上了那件事 */
function mentionLine(rows: Row[]): string[] {
  const ids = [...new Set(rows.filter((r) => typeof r.used === 'boolean').map((r) => r.id))];
  if (!ids.length) return [];
  const part = ids.map((id) => {
    const rs = rows.filter((r) => r.id === id);
    return `${id} ${rs.filter((r) => r.used).length}/${rs.length}`;
  });
  const all = rows.filter((r) => typeof r.used === 'boolean');
  return ['', `用上了题里那件旧事的（不提不算毛病）：${part.join('、')}，合计 ${all.filter((r) => r.used).length}/${all.length}。`];
}

/** 旧结果按现在的判分重判（暗号的 key 当时已经存下了） */
function rescore(rows: Row[]): Row[] {
  return rows.map((r) => {
    const c = CASES.find((x) => x.id === r.id);
    const out = { texts: r.texts, flags: Object.fromEntries(r.flags.map((k) => [k, true])), ...(r.error ? { error: r.error } : {}) };
    return { ...r, issues: scoreReply(c?.expect, out), used: mentioned(c?.expect, out) };
  });
}

function replyLines(rows: Row[], cases: EvalCase[]): string[] {
  const out: string[] = [];
  for (const c of cases) {
    out.push('', `### ${c.id}（${KIND_LABEL[c.kind]}）`, '', c.stage || c.card ? `舞台提示：${c.her.replace(/\n/g, ' ').slice(0, 110)}…` : `她：${c.her}`, '');
    for (const r of rows.filter((x) => x.id === c.id)) {
      const tag = r.issues.length ? `〔${r.issues.map((k) => ISSUE_LABEL[k]).join('、')}〕` : '';
      const flags = r.flags.length ? ` ｛${r.flags.join(' ')}｝` : '';
      out.push(`${r.run + 1}. ${tag}${r.error ? `没回上：${r.error}` : r.texts.join(' ⏎ ')}${flags}`);
      // 有毛病的把模型的原话也留下：外泄是哪一种、暗号写成了什么样
      if (r.issues.length && r.raw) out.push(`   - 原话：${r.raw.replace(/\n/g, ' ⏎ ')}${leakReason(r.texts.join('\n')) ? `（${leakReason(r.texts.join('\n'))}）` : ''}`);
    }
  }
  return out;
}

interface CostTurn {
  her: string;
  usage?: ChatUsage;
  ms?: number;
  error?: string;
}

/** 连着聊六轮，一轮接一轮：第一轮什么都没缓存（她隔了一阵才回来），之后每轮隔一分半 */
async function costRun(): Promise<CostTurn[]> {
  const START = LONG_TALK.length - 6;
  // 这一趟的稳定段加一个独有的记号：前面跑题时写下的缓存蹭不到，第一轮才是真的冷
  const coldMe = { ...me, about: `${me.about}（${process.pid}${Math.round(performance.now())}）` };
  const out: CostTurn[] = [];
  for (let k = START; k < LONG_TALK.length; k++) {
    const now = EVAL_NOW.getTime() + (k - START) * 90_000;
    vi.setSystemTime(now);
    const past = LONG_TALK.slice(0, k).flatMap(([h, m]): ['me' | 'him', string][] => [['me', h], ['him', m]]);
    const her = LONG_TALK[k][0];
    const ctx: EngineContext = {
      character,
      mode: 'bonded',
      bond,
      hisPosts,
      me: coldMe,
      history: [...messages(EARLIER, EVAL_NOW.getTime() - 5 * 3600_000, 'e'), ...messages(past, EVAL_NOW.getTime() - 120_000, 'p'), ...messages([['me', her]], now - 1000, 'h')],
      userText: her,
    };
    const got: Shot[] = [];
    try {
      await shots.run(got, () => generateReply(ctx, 'eval'));
      out.push({ her, usage: got[0]?.usage, ms: got[0]?.ms });
    } catch (e) {
      out.push({ her, error: e instanceof Error ? e.message : String(e) });
    }
  }
  vi.setSystemTime(EVAL_NOW);
  return out;
}

function costTable(turns: CostTurn[]): string[] {
  const rows = turns.map((t, i) => {
    const u = t.usage;
    if (!u) return `| ${i + 1} | ${t.her} | 没回上 | | | | | |`;
    return `| ${i + 1} | ${t.her} | ${u.inputTokens} | ${u.cacheReadTokens ?? 0} | ${u.cacheWriteTokens ?? 0} | ${u.outputTokens} | ${fix(rb(u), 2)} | ${t.ms ? fix(t.ms / 1000, 1) : ''} |`;
  });
  const warm = turns.slice(1).filter((t) => t.usage);
  return [
    '| 轮 | 她说 | 全价输入 | 读缓存 | 写缓存 | 输出 | 折 RB | 等了几秒 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    `第一轮（什么都没缓存）${fix(rb(turns[0]?.usage), 2)} RB；之后连着聊的每轮平均 ${fix(mean(warm.map((t) => rb(t.usage))), 2)} RB（输出平均 ${fix(mean(warm.map((t) => t.usage?.outputTokens ?? 0)))} token，含思考）；模型回一条平均 ${fix(mean(warm.filter((t) => t.ms).map((t) => (t.ms ?? 0) / 1000)), 1)} 秒。`,
  ];
}

/** 中位数与九成位：模型回一条要等多久（并着跑的，比真机上一条条发略慢，只作相互比较） */
function waitLine(rows: Row[]): string[] {
  const ms = rows.map((r) => r.ms ?? 0).filter(Boolean).sort((a, b) => a - b);
  if (!ms.length) return [];
  const at = (q: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * q))] / 1000;
  return ['', `模型回一条花的时间：中位数 ${fix(at(0.5), 1)} 秒，九成在 ${fix(at(0.9), 1)} 秒以内（${WIRE_TURNS ? '历史按轮给' : '整段聊天一条消息'}${THINK_OFF ? '，关思考' : ''}）。`];
}

describe('固定题库', () => {
  it('跑一遍', async () => {
    const cases = CASES.filter((c) => !ONLY.length || ONLY.some((w) => c.id.includes(w) || c.kind.includes(w)));
    expect(cases.length, 'EVAL_ONLY 没匹配到任何题').toBeGreaterThan(0);
    let rows: Row[];
    let cost: CostTurn[];
    let runs = RUNS;
    if (RESCORE) {
      const old = JSON.parse(fs.readFileSync(path.join(OUT_DIR, `chat-${RESCORE}.json`), 'utf8')) as { runs: number; rows: Row[]; cost: CostTurn[] };
      rows = rescore(old.rows);
      cost = old.cost ?? [];
      runs = old.runs;
    } else {
      const jobs = cases.flatMap((c) => Array.from({ length: RUNS }, (_, run) => ({ c, run })));
      rows = await pooled(jobs, POOL, ({ c, run }) => shoot(c, run));
      cost = WITH_COST ? await costRun() : [];
    }
    const shown = cases.filter((c) => rows.some((r) => r.id === c.id));

    const used = rows.filter((r) => r.usage);
    const header = [
      `# 题库 ${LABEL}`,
      '',
      `${CONFIG.anthropicModel} · ${shown.length} 题 × ${runs} 次 = ${rows.length} 条回复 · ${RESCORE ? '旧结果重判' : STARTED.toLocaleString('zh-CN')} · 题里的「此刻」是 2026-12-10 周四 21:30`,
      '',
      '## 毛病数（一条回复可以同时算几种）',
      '',
      ...qualityTable(rows),
      ...mentionLine(rows),
      ...waitLine(rows),
      '',
      `这一段是并着跑的，缓存互相蹭得到，下面这行只当参考：平均每条全价输入 ${fix(mean(used.map((r) => r.usage?.inputTokens ?? 0)))}、读缓存 ${fix(mean(used.map((r) => r.usage?.cacheReadTokens ?? 0)))}、写缓存 ${fix(mean(used.map((r) => r.usage?.cacheWriteTokens ?? 0)))}、输出 ${fix(mean(used.map((r) => r.usage?.outputTokens ?? 0)))} token。`,
    ];
    const costPart = cost.length ? ['', '## 连着聊：一轮花多少', '', ...costTable(cost)] : [];
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, `chat-${LABEL}.md`), [...header, ...costPart, '', '## 每一条回复', ...replyLines(rows, shown), ''].join('\n'), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, `chat-${LABEL}.json`), JSON.stringify({ label: LABEL, model: CONFIG.anthropicModel, runs, rows: rows.map(({ sent: _sent, ...r }) => r), cost }, null, 1), 'utf8');
    if (DUMP) {
      const sent = rows.filter((r) => r.sent).flatMap((r) => ['', `## ${r.id}`, '', '```', r.sent ?? '', '```']);
      fs.writeFileSync(path.join(OUT_DIR, `chat-${LABEL}-sent.md`), [`# 题库 ${LABEL}：发给模型的原文`, ...sent, ''].join('\n'), 'utf8');
    }
    console.log(['', ...header, ...costPart, '', `每一条回复的原话：evals/out/chat-${LABEL}.md`, ''].join('\n'));

    // 题库是量具，不是门槛：只有全都没回上才算跑坏了
    expect(rows.some((r) => !r.error), '一条都没回上——检查 key 与网络').toBe(true);
  });
});
