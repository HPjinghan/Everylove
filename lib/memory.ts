/**
 * 羁绊记忆库（D-016 / D-269）：mem0 式「提取 → 存储 → 注入」，全本地、无后端。
 *
 * 三样东西：
 * 1. 核心事实 —— 关于她 / 关于你们、长期有效的（[她] / [约定] / [答应] / [节点]），上限 MEMORY_MAX_FACTS 条，全部进 prompt；
 * 2. 事件簿 —— 发生过的具体的事（[事]，以日期开头），上限 MEMORY_MAX_EVENTS 条：prompt 里只放最近几条，更早的按她这句话捞（content/prompts/shared.ts）；
 * 3. summary —— 已滑出上下文窗口的更早相处的滚动摘要。
 * 1、2 存在同一个 facts 数组里（靠前缀分），越靠后越新。
 *
 * 整理 = 模型读新对话，对现有条目出「增 / 改 / 删」操作（不重写全表：没有新东西就什么都不动，漏写不会丢旧的，输出也短）。
 *
 * 只在羁绊层（付费）存在：广场层的搭话「几天后过期、他忘记你」是商业承重墙，故意不带记忆。
 * 提取失败/没 key 一律静默放弃，绝不影响聊天本身。正式版服务端代理落地后可整体替换为 mem0 等自托管服务，
 * 对外接口不变（updateBondMemory / bond.memory）。
 */

import { buildMemoryExtractPrompt, EVENT_PREFIX, memoryExtractSystem, NOTES_MEMORY_CONTEXT, outingMemoryContext } from '@/content/prompts';
import { withoutDark } from '@/lib/dark-side';
import { completeText, HISTORY_ROUNDS } from '@/lib/engine';
import type { BondMemory, ChatMessage } from '@/lib/types';
import { findCharacter, useAppStore } from '@/store/app-store';
import { createInflight } from '@/lib/inflight';
import { parseJsonObject } from '@/lib/json';

/** 核心事实上限（全部进 prompt，成本可控） */
export const MEMORY_MAX_FACTS = 30;
/** 事件簿上限（[事]）：只有最近几条和按她的话捞到的进 prompt */
export const MEMORY_MAX_EVENTS = 60;
/** 每隔多少个用户轮次整理一次（后台、不阻塞聊天）；她走开之后由回前台的补整理接住（catchUpMemories） */
export const MEMORY_EVERY_TURNS = 6;
/** 补整理：攒了这么多轮没整理、且会话静了这么久 */
export const MEMORY_CATCHUP_TURNS = 2;
export const MEMORY_CATCHUP_QUIET_MS = 10 * 60_000;
/** 一次补整理最多几段羁绊 */
const MEMORY_CATCHUP_BONDS = 3;
/** 一次整理最多几个操作、一条最长多少字 */
const MEMORY_MAX_OPS = 10;
const FACT_MAX_CHARS = 70;
/** 一条事的检索词最长多少字 */
const KEYS_MAX_CHARS = 60;

/** 事实条目的归一化（去重比较用）：去空白、去末尾标点、小写 */
const normFact = (f: string) => f.replace(/\s+/g, '').replace(/[。.!！?？]+$/, '').toLowerCase();

const isEvent = (f: string) => f.startsWith(EVENT_PREFIX);
const PREFIX = /^\[[^\]\s]{1,4}\]/;

/** 模型对记忆的一个操作：n 是给它看的那张表里的编号（从 1 起） */
export type MemoryOp = { op: 'add'; text: string; keys?: string } | { op: 'replace'; n: number; text: string; keys?: string } | { op: 'expire'; n: number };

/** 解析整理结果：{"ops":[…], "summary"?: "…"}；不是合法 JSON 返回 null，认不出的操作丢掉 */
export function parseMemoryOps(raw: string): { ops: MemoryOp[]; summary: string | null } | null {
  const obj = parseJsonObject<{ ops?: unknown; summary?: unknown }>(raw);
  if (!obj) return null;
  const ops: MemoryOp[] = [];
  for (const o of Array.isArray(obj.ops) ? obj.ops : []) {
    if (!o || typeof o !== 'object') continue;
    const { op, n, text, keys } = o as { op?: unknown; n?: unknown; text?: unknown; keys?: unknown };
    const body = typeof text === 'string' ? text.trim() : '';
    const num = typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : 0;
    const k = typeof keys === 'string' ? keys.replace(/\s+/g, ' ').trim().slice(0, KEYS_MAX_CHARS) : '';
    const more = k ? { keys: k } : {};
    if (op === 'add' && body) ops.push({ op, text: body, ...more });
    else if (op === 'replace' && num && body) ops.push({ op, n: num, text: body, ...more });
    else if (op === 'expire' && num) ops.push({ op, n: num });
    if (ops.length >= MEMORY_MAX_OPS) break;
  }
  return { ops, summary: typeof obj.summary === 'string' ? obj.summary.trim() : null };
}

/** 一条事实收拾干净：去掉编号、补前缀（改的那条没写前缀就沿用旧的）、截长 */
function tidyFact(text: string, fallbackPrefix = '[她]'): string {
  const t = text.replace(/^\d+[.、]\s*/, '').trim();
  const withPrefix = PREFIX.test(t) ? t : `${fallbackPrefix} ${t}`;
  return withPrefix.length > FACT_MAX_CHARS ? `${withPrefix.slice(0, FACT_MAX_CHARS - 1)}…` : withPrefix;
}

/** 两类各自封顶：事件簿丢最早的；核心事实先丢最早的 [她]，约定 / 答应 / 节点留到最后 */
export function capFacts(facts: string[]): string[] {
  let out = facts;
  let over = out.filter(isEvent).length - MEMORY_MAX_EVENTS;
  if (over > 0) out = out.filter((f) => !(isEvent(f) && over-- > 0));
  over = out.filter((f) => !isEvent(f)).length - MEMORY_MAX_FACTS;
  if (over > 0) {
    out = out.filter((f) => !(f.startsWith('[她]') && over-- > 0));
    if (over > 0) out = out.filter((f) => !(!isEvent(f) && over-- > 0));
  }
  return out;
}

/**
 * 把操作落到记忆上（D-269）。shown = 给模型看的那张表（编号按它），current = 这一刻真正的表——
 * 两者可能不同（整理的这几秒里外出 / 记事本并入写过），所以按「那条的原文」去 current 里找，找不到的改当成新增、删当成没事。
 * 新增 / 改写的放到最后（越靠后越新）；去重；两类各自封顶。
 */
export function applyMemoryOps(current: string[], shown: string[], ops: MemoryOp[]): string[] {
  let facts = [...current];
  const drop = (text: string) => {
    facts = facts.filter((f) => f !== text);
  };
  const put = (text: string) => {
    const k = normFact(text);
    if (!k) return;
    facts = facts.filter((f) => normFact(f) !== k);
    facts.push(text);
  };
  for (const op of ops) {
    const old = op.op === 'add' ? undefined : shown[op.n - 1];
    if (op.op === 'expire') {
      if (old) drop(old);
      continue;
    }
    if (op.op === 'replace' && old) {
      drop(old);
      put(tidyFact(op.text, old.match(PREFIX)?.[0]));
      continue;
    }
    put(tidyFact(op.text));
  }
  return capFacts(facts);
}

/**
 * 操作里带的检索词落到「那条的原文」上（D-273）：只有事件簿的条目留检索词，条目没了（改写 / 过期 / 封顶挤掉）检索词跟着丢。
 * facts = 这些操作落完之后的表。
 */
export function applyMemoryKeys(prev: Record<string, string> | undefined, facts: string[], shown: string[], ops: MemoryOp[]): Record<string, string> | undefined {
  const next: Record<string, string> = { ...prev };
  for (const op of ops) {
    if (op.op === 'expire' || !op.keys) continue;
    const old = op.op === 'replace' ? shown[op.n - 1] : undefined;
    next[tidyFact(op.text, old?.match(PREFIX)?.[0])] = op.keys;
  }
  const live = new Set(facts.filter(isEvent));
  const kept = Object.entries(next).filter(([fact]) => live.has(fact));
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** 一次整理落到记忆上：条目与检索词一起 */
function withOps(latest: BondMemory, shown: string[], ops: MemoryOp[]): Pick<BondMemory, 'facts' | 'keys'> {
  const facts = applyMemoryOps(latest.facts, shown, ops);
  return { facts, keys: applyMemoryKeys(latest.keys, facts, shown, ops) };
}

export const EMPTY_MEMORY: BondMemory = {
  facts: [],
  summary: '',
  summarizedUpTo: 0,
  factsUpTo: 0,
  updatedAt: 0,
};

const inflight = createInflight();

/** 找到「最近 HISTORY_ROUNDS 轮」在 messages 里的起点下标（之前的都算已滑出窗口） */
function windowStartIndex(msgs: ChatMessage[]): number {
  let userSeen = 0;
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].from === 'me') {
      userSeen++;
      if (userSeen === HISTORY_ROUNDS) return i;
    }
  }
  return 0;
}

function userTurnsBetween(msgs: ChatMessage[], from: number, to: number): number {
  let n = 0;
  for (let i = from; i < to && i < msgs.length; i++) if (msgs[i].from === 'me') n++;
  return n;
}

/** 是否到了该提取的时候（新的用户轮次 ≥ MEMORY_EVERY_TURNS） */
export function memoryDue(msgs: ChatMessage[], memory: BondMemory | undefined): boolean {
  const m = memory ?? EMPTY_MEMORY;
  return userTurnsBetween(msgs, m.factsUpTo, msgs.length) >= MEMORY_EVERY_TURNS;
}

/**
 * 后台更新某段羁绊的记忆库。可随时调用（幂等、节流、静默失败）。
 * force=true 忽略轮次节流（开发者面板用）。返回是否真的更新了。
 */
export async function updateBondMemory(bondId: string, force = false): Promise<boolean> {
  if (inflight.has(bondId)) return false;
  const state = useAppStore.getState();
  const bond = state.bonds.find((b) => b.id === bondId);
  const character = bond && findCharacter(bond.characterId);
  if (!bond || !character) return false;

  const memory = bond.memory ?? EMPTY_MEMORY;
  const msgs = bond.messages;
  if (!force && !memoryDue(msgs, memory)) return false;

  const winStart = windowStartIndex(msgs);
  // 危机内容不进记忆（D-167，红线 3）：她命中触发词的那句与固定回复都跳过
  const aged = withoutDark(msgs.slice(memory.summarizedUpTo, Math.max(memory.summarizedUpTo, winStart)));
  const recent = withoutDark(msgs.slice(memory.factsUpTo));
  if (!recent.length && !aged.length) return false;

  const userPrompt = buildMemoryExtractPrompt({
    hisName: bond.name,
    nickname: bond.nickname,
    memory,
    aged,
    recent,
  });

  return inflight.run(bondId, async () => {
  try {
    const raw = await completeText(memoryExtractSystem(), userPrompt);
    const parsed = parseMemoryOps(raw);
    if (!parsed) {
      console.warn('[memory] 整理结果不是合法 JSON，跳过：', raw.slice(0, 120));
      return false;
    }
    // 写回以当下为准（期间外出 / 记事本并入可能写过）；没有操作、摘要也没变就只挪进度，记忆原样（prompt 不变）
    const latest = useAppStore.getState().bonds.find((b) => b.id === bondId)?.memory ?? memory;
    const next: BondMemory = {
      ...(parsed.ops.length ? withOps(latest, memory.facts, parsed.ops) : { facts: latest.facts, keys: latest.keys }),
      summary: aged.length && parsed.summary ? parsed.summary : latest.summary,
      summarizedUpTo: Math.max(memory.summarizedUpTo, winStart),
      factsUpTo: msgs.length,
      updatedAt: Date.now(),
    };
    useAppStore.getState().setBondMemory(bondId, next);
    return true;
  } catch (e) {
    console.warn('[memory] 记忆整理失败，跳过：', e);
    return false;
  }
  }, false);
}

/**
 * 补整理（D-269）：启动 / 回前台时，把「聊了几轮就走开、还没到整理点」的羁绊整理掉——
 * 攒了 MEMORY_CATCHUP_TURNS 轮以上、且会话静了 MEMORY_CATCHUP_QUIET_MS 才动；一次最多几段，其余下次。
 */
export async function catchUpMemories(now = Date.now()): Promise<number> {
  const due = useAppStore
    .getState()
    .bonds.filter((b) => {
      const last = b.messages[b.messages.length - 1];
      if (!last || now - last.at < MEMORY_CATCHUP_QUIET_MS) return false;
      return userTurnsBetween(b.messages, (b.memory ?? EMPTY_MEMORY).factsUpTo, b.messages.length) >= MEMORY_CATCHUP_TURNS;
    })
    .slice(0, MEMORY_CATCHUP_BONDS);
  let done = 0;
  for (const b of due) if (await updateBondMemory(b.id, true)) done++;
  return done;
}

/**
 * 外出结束时（D-079）：把这次赴约 / 偶遇的现场对话并进记忆——TA 记得你们一起去过哪、说过什么，赴约记准时还是迟到。
 * 现场消息不在 bond.messages 里，所以不动 factsUpTo / summarizedUpTo，摘要也不动；只落操作。
 */
export async function absorbOutingMemory(
  bondId: string,
  outing: {
    placeName: string;
    kind: 'date' | 'encounter';
    startedAt: number;
    planAt?: number;
    lateMinutes?: number;
    messages: ChatMessage[];
  }
): Promise<boolean> {
  const key = `${bondId}:outing`;
  if (inflight.has(key)) return false;
  const bond = useAppStore.getState().bonds.find((b) => b.id === bondId);
  if (!bond) return false;
  const said = withoutDark(outing.messages.filter((m) => m.from !== 'system'));
  if (!said.some((m) => m.from === 'me' && m.kind === 'text')) return false;
  const memory = bond.memory ?? EMPTY_MEMORY;
  const userPrompt = buildMemoryExtractPrompt({
    hisName: bond.name,
    nickname: bond.nickname,
    memory,
    aged: [],
    recent: said,
    context: outingMemoryContext(outing),
  });

  return inflight.run(key, async () => {
  try {
    const raw = await completeText(memoryExtractSystem(), userPrompt);
    const parsed = parseMemoryOps(raw);
    if (!parsed) {
      console.warn('[memory] 外出记忆结果不是合法 JSON，跳过：', raw.slice(0, 120));
      return false;
    }
    if (!parsed.ops.length) return false;
    // 写回以当下为准（期间常规整理可能写过）；现场消息不在窗口里，摘要不动
    const latest = useAppStore.getState().bonds.find((b) => b.id === bondId)?.memory ?? memory;
    useAppStore.getState().setBondMemory(bondId, { ...latest, ...withOps(latest, memory.facts, parsed.ops), updatedAt: Date.now() });
    return true;
  } catch (e) {
    console.warn('[memory] 外出记忆并入失败，跳过：', e);
    return false;
  }
  }, false);
}

/** 她让 TA 看的记事本（D-085）：当作她说的话提取事实（[她]），summary 不动 */
export async function absorbNotesMemory(
  bondId: string,
  notes: { at: number; text: string }[]
): Promise<boolean> {
  const key = `${bondId}:notes`;
  if (inflight.has(key) || !notes.length) return false;
  const bond = useAppStore.getState().bonds.find((b) => b.id === bondId);
  if (!bond) return false;
  const memory = bond.memory ?? EMPTY_MEMORY;
  const recent: ChatMessage[] = notes.map((n, i) => ({
    id: `note-${i}`,
    from: 'me',
    kind: 'text',
    text: `（记事本 ${new Date(n.at).toLocaleDateString('zh-CN')}）${n.text}`,
    at: n.at,
  }));
  const userPrompt = buildMemoryExtractPrompt({
    hisName: bond.name,
    nickname: bond.nickname,
    memory,
    aged: [],
    recent,
    context: NOTES_MEMORY_CONTEXT,
  });
  return inflight.run(key, async () => {
  try {
    const raw = await completeText(memoryExtractSystem(), userPrompt);
    const parsed = parseMemoryOps(raw);
    if (!parsed?.ops.length) return false;
    const latest = useAppStore.getState().bonds.find((b) => b.id === bondId)?.memory ?? memory;
    useAppStore.getState().setBondMemory(bondId, { ...latest, ...withOps(latest, memory.facts, parsed.ops), updatedAt: Date.now() });
    return true;
  } catch (e) {
    console.warn('[memory] 记事本并入失败，跳过：', e);
    return false;
  }
  }, false);
}

/** 直接写一条事实（不经模型；D-079 爽约这类系统确知的事）：去重、封顶 */
export function addMemoryFact(bondId: string, fact: string): void {
  const bond = useAppStore.getState().bonds.find((b) => b.id === bondId);
  if (!bond) return;
  const memory = bond.memory ?? EMPTY_MEMORY;
  const facts = capFacts([...memory.facts.filter((f) => f !== fact), fact]);
  useAppStore.getState().setBondMemory(bondId, { ...memory, facts, updatedAt: Date.now() });
}
