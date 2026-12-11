/**
 * ChatEngine 门面（D-086 起是薄的一层）：
 * - 供应商在 core/providers（features/providers.ts 注册 anthropic / qianfan），这里只调 completeChat；
 * - 系统 prompt 由 core/prompt 按分段表装配（content/prompts/ 出文本、features/prompts.ts 定顺序）；
 * - 回复暗号（[解锁手机] / [拆红包]……）由 core/markers 统一剥掉并置位 reply.flags。
 * 系统层规则（情绪暗面路由）在 generateReply 入口执行，任何供应商不可绕过——对应行为树「系统层锁死」。
 * 领养触发是产品触发器（D-008），在 features/adoption.ts，不交给模型。
 * 取路 = 本地 key 直连 > 登录走服务端代理 > 不可用抛错；调用失败直接抛，界面把原因露出来（D-069）。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { DARK_SIDE_PATTERN, darkSideReply, loveStyleByLabel } from '@/content/characters';
import {
  buildChatSystemPromptParts,
  messageContextText,
  NARRATOR_TOKEN,
  NOTE_TOKEN,
  OPENING_STAGE_LINE,
  transcriptBlocks,
  transcriptTail,
  userPartsOf,
  type TranscriptLine,
} from '@/content/prompts';
import { joinPromptParts } from '@/core/prompt';
import { stripReplyMarkers } from '@/core/markers';
import { modes } from '@/core/modes';
import type { Billing } from '@/core/usage';
import {
  AiUnavailableError,
  chatProviderPreference,
  chatProviders,
  chatRoute,
  chatRouteSync,
  completeChat,
  currentChatProvider,
  setChatProviderPreference,
  type AiRoute,
  type ChatTurn,
} from '@/core/providers';
import { parseJsonObject } from '@/lib/json';
import { stripTrailingPeriods } from '@/lib/text';
import type { Character, ChatMessage, EngineContext, EngineReply, UserPart } from '@/lib/types';

// 全部 prompt 文本都在 content/prompts/（D-017/D-087）；这里只负责调用与组装历史。
export { messageContextText } from '@/content/prompts';
export { AiUnavailableError, type AiRoute, type ChatTurn };

/** 角色回话的输出预算（推理模型的供应商会自行加思考余量） */
const REPLY_MAX_TOKENS = 300;

/** 界面用的引擎名 */
export function engineLabel(providerId?: string): string {
  return currentChatProvider(providerId).label;
}

/* ── 引擎偏好（D-106）：设置 → 开发者点「AI 引擎」在已注册供应商之间切换；只存本机（AsyncStorage），不进 store、不进云端快照 ── */
const ENGINE_PREF_KEY = 'everylove-engine-pref';

/** 启动时读回上次的选择（app/_layout 调一次） */
export async function loadEnginePreference(): Promise<void> {
  try {
    const id = await AsyncStorage.getItem(ENGINE_PREF_KEY);
    if (id) setChatProviderPreference(id);
  } catch {}
}

/** 选一家（'' = 跟随工程配置）；立即生效并落盘 */
export function setEnginePreference(id: string): void {
  setChatProviderPreference(id);
  void (id ? AsyncStorage.setItem(ENGINE_PREF_KEY, id) : AsyncStorage.removeItem(ENGINE_PREF_KEY)).catch(() => {});
}

/** 当前偏好的供应商 id（'' = 跟随工程配置） */
export function enginePreference(): string {
  return chatProviderPreference();
}

/** 可选的供应商：id、界面名、当前取路 */
export function engineOptions(): { id: string; label: string; route: AiRoute }[] {
  return chatProviders.list().map((p) => ({ id: p.id, label: p.label, route: chatRouteSync(p) }));
}

/** 某供应商本地直连用的 key（媒体模块判断能否直连百度时用；空 = 没配） */
export function envKey(providerId?: string): string {
  return currentChatProvider(providerId).localKey();
}

/** AI 取路（D-057/D-069）：direct 本地 key 直连 > proxy 登录走服务端代理 > none 不可用。同步近似，界面显示用。 */
export function aiRouteSync(providerId?: string): AiRoute {
  return chatRouteSync(currentChatProvider(providerId));
}

/** 准确判断（发请求前用） */
export async function aiRoute(providerId?: string): Promise<AiRoute> {
  return chatRoute(currentChatProvider(providerId));
}

/** 把调用错误压成一行给界面看（试装口径：错误要看得见） */
export function describeAiError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/\s+/g, ' ').trim().slice(0, 160);
}

/**
 * 上下文窗口：最近 20 轮完整对话（一轮 = 她说一次 + 他的回应），完整送给模型（D-016）。
 * 更早的相处由记忆库的 summary 承接（仅羁绊层）。
 */
export const HISTORY_ROUNDS = 20;
/**
 * 窗口一档滑动（D-175）：超过 HISTORY_ROUNDS + HISTORY_SLACK 轮才裁，一次裁掉 HISTORY_SLACK 的整数倍轮——
 * 之后 HISTORY_SLACK 轮内起点不动（窗口在 20～25 轮之间）。打字聊天的聊天记录吃缓存（D-277）：起点不动、编号不变，前缀才稳得住。
 */
export const HISTORY_SLACK = 5;

/** 历史里同一方连着发的几条 = 一段；各条原样留着（按轮给时并成一条，排成记录时一条一行） */
interface HistoryRun {
  role: 'user' | 'assistant';
  pieces: string[];
}

/**
 * 窗口里的历史（两种给法共用）：
 * - 系统提示条与空消息（如没台词的图片）不进上下文；
 * - 甩图消息用 spoken 补回他说过的话（否则他会忘记自己刚说了什么）；
 * - 调用方传入的 history 若已含本轮用户消息，去掉以免重复；
 * - 只保留最近 HISTORY_ROUNDS～HISTORY_ROUNDS + HISTORY_SLACK 轮（一档一档滑）。
 */
function historyRuns(history: ChatMessage[], userText: string): HistoryRun[] {
  const msgs = [...history];
  const last = msgs[msgs.length - 1];
  // 本轮用户消息若已在 history 里就去掉（文字直接比；语音/照片比 messageContextText，D-073）
  if (last && last.from === 'me' && (last.text === userText || messageContextText(last) === userText)) {
    msgs.pop();
  }

  const turns: HistoryRun[] = [];
  for (const m of msgs) {
    const content = messageContextText(m);
    if (!content) continue;
    const role = m.from === 'me' ? 'user' : 'assistant';
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) prev.pieces.push(content);
    else turns.push({ role, pieces: [content] });
  }

  // 只留最近 N～N + SLACK 轮：不到 N + SLACK 轮不裁；超过了从头裁掉 SLACK 的整数倍轮——
  // 起点按「从头数第几轮」定，下一次再裁之前不动（从后往前数 N 轮的话每轮都在滑，前缀每轮都变）
  const userTotal = turns.filter((x) => x.role === 'user').length;
  let start = 0;
  if (userTotal > HISTORY_ROUNDS + HISTORY_SLACK) {
    const drop = Math.floor((userTotal - HISTORY_ROUNDS) / HISTORY_SLACK) * HISTORY_SLACK;
    let userSeen = 0;
    for (let i = 0; i < turns.length; i++) {
      if (turns[i].role !== 'user') continue;
      if (userSeen === drop) {
        start = i;
        break;
      }
      userSeen++;
    }
  }
  return turns.slice(start);
}

/**
 * 历史按轮给（通话 / 外出 / 回帖）：同角色连续消息合并成一条；
 * 首条必须是 user（Anthropic 硬性要求；他先开口的会话补一条舞台提示）；本轮的话接在最后。
 */
export function buildTurns(history: ChatMessage[], userText: string): ChatTurn[] {
  const windowed: ChatTurn[] = historyRuns(history, userText).map((r) => ({ role: r.role, content: r.pieces.join('\n') }));

  if (windowed.length && windowed[0].role === 'assistant') {
    windowed.unshift({ role: 'user', content: OPENING_STAGE_LINE });
  }
  const tail = windowed[windowed.length - 1];
  if (tail && tail.role === 'user') tail.content += '\n' + userText;
  else windowed.push({ role: 'user', content: userText });
  return windowed;
}

/**
 * 整段聊天作为一条消息（D-277，打字聊天）：窗口里的历史一条一行排成记录、按轮分块，
 * 后面跟她新发的（或舞台提示）、这一轮的上下文、回哪一条。历史的最后一块打缓存断点——
 * 记录只在末尾长，下一轮读到这里都是缓存价；后台写的（TA 主动）没有下一轮来读，不打。
 */
export function buildTranscriptTurn(
  history: ChatMessage[],
  userText: string,
  turnBlock: string,
  opts: { cache?: boolean; parts?: UserPart[] } = {}
): ChatTurn {
  const lines: TranscriptLine[] = historyRuns(history, userText).flatMap((r) =>
    r.pieces.map((text) => ({ from: r.role === 'user' ? ('her' as const) : ('you' as const), text }))
  );
  const blocks = transcriptBlocks(lines);
  const cacheAt = opts.cache === false ? -1 : blocks.length - 1;
  const parts = [
    ...blocks.map((text, i) => ({ text, ...(i === cacheAt ? { cache: true } : {}) })),
    { text: transcriptTail({ count: lines.length, parts: userPartsOf(userText, opts.parts), turn: turnBlock }) },
  ];
  return { role: 'user', content: parts.map((p) => p.text).join(''), parts };
}

const TEXT_FIELD = /"text"\s*:\s*"((?:[^"\\]|\\.)*)"?/g;
const MARKS_FIELD = /"marks"\s*:\s*"((?:[^"\\]|\\.)*)"?/g;

/** JSON 字符串里的转义还原；还原不了（截断在转义中间）就只换最常见的两种 */
function unescapeJsonString(s: string): string {
  try {
    return JSON.parse(`"${s}"`) as string;
  } catch {
    return s.replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }
}

/**
 * marks 里的暗号行：只认方括号的，写在里面的别的话不要。忘了写方括号的（「好奇 18」）补上括号，认得出是暗号才要。
 */
function markLinesOf(marks: string): string[] {
  const bracketed = marks.match(/\[[^\]\n]+\]/g);
  if (bracketed) return bracketed;
  return marks
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `[${l}]`)
    .filter((m) => {
      const r = stripReplyMarkers({ texts: [m] });
      return Object.keys(r.flags ?? {}).length + Object.keys(r.values ?? {}).length > 0;
    });
}

/**
 * 正文里单个的换行：写进 JSON 时模型常用它隔开两句（纯文字回复时很少这样），当成同一条里的停顿接起来——
 * 前面有句末标点就直接接，没有就隔一个空格（中文之间的空格会断成两条，D-159）。空行（她看到的两条）与暗号行前面的换行不动。
 */
function mendLoneNewlines(body: string): string {
  return body
    .split(/\n[ \t]*\n+/)
    .map((para) =>
      para
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .reduce((a, b) => (!a ? b : /^[\[［]/.test(b) ? `${a}\n${b}` : joinPieces(a, b)), '')
    )
    .filter(Boolean)
    .join('\n\n');
}

/**
 * 从模型的回答里取出要发给她的字（D-277：回答是 {"text": "...", "marks": "..."}）——暗号行接在正文后面另起一行，
 * 后面照旧由 core/markers 剥掉、置位。
 * 网关不强制格式，模型偶尔直接回了正文——抠得出字段就用字段里的（对象外面的话一律不要：那是写漏出来的推算），
 * 抠不出就整段当正文。截断的、连着写了两个对象的，把字段一个个抠出来。照着记录写了「[n] You:」名头的去掉。
 */
export function replyTextOf(raw: string): string {
  const trimmed = raw.trim();
  const obj = parseJsonObject<{ text?: unknown; marks?: unknown }>(trimmed);
  let text: string | null = typeof obj?.text === 'string' ? obj.text : null;
  let marks = typeof obj?.marks === 'string' ? obj.marks : '';
  if (text === null && /\{\s*"text"\s*:/.test(trimmed)) {
    const found = [...trimmed.matchAll(TEXT_FIELD)].map((m) => unescapeJsonString(m[1]).trim()).filter(Boolean);
    if (found.length) text = found.join('\n\n');
    marks = [...trimmed.matchAll(MARKS_FIELD)].map((m) => unescapeJsonString(m[1]).trim()).filter(Boolean).join('\n');
  }
  const body = mendLoneNewlines((text ?? trimmed).replace(/^(?:\[\d+\]\s*)?You\s*[:：]\s*/gm, '').trim());
  const markLines = markLinesOf(marks).join('\n');
  return body && markLines ? `${body}\n${markLines}` : body;
}

/**
 * 把模型回复拆成气泡（D-137：分段在客户端做，不指望模型自己用空行）：
 * 1. 先按空行拆（模型自己分好的照用）；1.5 中文之间的空格也当它自己分好的段（D-159「哈哈哈 我知道了 下次」→ 三条，上限放到连发的四条）；
 * 2. 还没拆到 max 条就按句子拆——两句以上的回复在句末标点处断开，长度尽量均衡；
 * 初识 / 外出 / 通话 max = 1 不拆。顺手去掉模型偶尔加的名字前缀（「沈之言：」）与包裹引号。
 * 超过上限时（D-212）不再把剩下的全塞进最后一条，而是把相邻的几段按长度均匀并成 max 条（packBalanced）。
 * 整句的人（D-213）：回复越长条数越多——每条约 BUBBLE_CHARS 字，条数 = max(上限, 总长 ÷ BUBBLE_CHARS)，封顶 BURST_MAX_BUBBLES；
 * 模型自己分的段不够这个数时，长段先按句子拆，句子还长（一整段全是逗号）再在逗号处拆（逗号留在条内，只去掉条尾那个）——不会剩一大坨。
 */
export function splitBubbles(text: string, max: number, name?: string, style: 'flow' | 'burst' = 'flow'): string[] {
  let cap = Math.max(1, max);
  let parts = text
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .map((t) => (name && t.startsWith(name) ? t.replace(/^[^：:]*[：:]\s*/, '') : t))
    .map((t) => t.replace(/^[「"“]([\s\S]*)[」"”]$/, '$1').trim())
    .filter(Boolean);
  if (cap === 1) return parts.slice(0, 1);
  const spaced = parts.flatMap(splitBySpaces);
  if (spaced.length > parts.length) {
    // 模型用空格断的句：每个空格一条，上限放到连发的条数
    cap = Math.max(cap, BURST_MAX_BUBBLES);
    parts = spaced;
  }
  // 连发（D-155）：模型分好的每段再按标点拆
  if (style === 'burst') return packBalanced(parts.flatMap((p) => splitByClauses(p, Infinity)), cap);
  // 整句（D-213）：越长条数越多，每条约 BUBBLE_CHARS 字
  const total = parts.reduce((n, p) => n + textWeight(p), 0);
  const want = Math.min(Math.max(cap, BURST_MAX_BUBBLES), Math.max(cap, Math.ceil(total / BUBBLE_CHARS)));
  if (parts.length === 1 && textWeight(parts[0]) < BUBBLE_CHARS) return splitBySentences(parts[0], cap);
  // 模型自己分好的段数够了就照它的来，只均分不再拆
  if (parts.length >= want) return packBalanced(parts, want);
  const pieces = parts.flatMap((p) => (textWeight(p) >= BUBBLE_CHARS ? splitLong(p) : [p]));
  return packBalanced(pieces, want).map(trimClauseTail);
}

/** 连发 / 空格断句最多几条（D-155 → D-212 从 4 放到 6）；整句的人长回复也封顶在这（D-213） */
export const BURST_MAX_BUBBLES = 6;
/** 整句的人一条气泡大约多长（中日韩一字算 1，拉丁字母 / 数字 / 空格算 0.5）；这么长的段才拆 */
const BUBBLE_CHARS = 36;

/** 长度按读起来的分量算：中日韩一字 1，其余（英文字母、数字、空格、标点）0.5——英文同样的意思字符多一倍 */
function textWeight(s: string): number {
  let n = 0;
  for (const ch of s) n += /[぀-ヿ㐀-䶿一-鿿가-힯ｦ-ﾟ]/.test(ch) ? 1 : 0.5;
  return n;
}

/** 整句的人的长段（D-213）：先按句子拆，还长的句子（全是逗号）再在逗号 / 顿号 / 分号处拆，标点留在原处 */
function splitLong(p: string): string[] {
  return splitBySentences(p, Infinity).flatMap((s) =>
    textWeight(s) >= BUBBLE_CHARS ? (s.match(CLAUSE_RE) ?? [s]).map((c) => c.trim()).filter(Boolean) : [s]
  );
}

/** 条尾留下的逗号 / 顿号 / 分号去掉（在逗号处断开的那一条）；句末标点不动 */
function trimClauseTail(s: string): string {
  return s.replace(/[，,、；;]+$/, '');
}

/** 两段并成一条时的接缝：前一段以中日标点收尾、后一段不是拉丁字 / 数字开头 → 直接接；否则隔一个空格 */
function joinPieces(a: string, b: string): string {
  return /[。！？…～」』），、；]$/.test(a) && !/^[A-Za-z0-9]/.test(b) ? a + b : `${a} ${b}`;
}

/**
 * 多出上限时把相邻的段按长度均匀并成 n 条（D-212）：逐条凑，下一段加进来离平均长度更近就加，否则收口；后面每条至少留一段。
 * 不丢字、不改顺序；不超上限原样返回。
 */
export function packBalanced(pieces: string[], n: number): string[] {
  const items = pieces.map((p) => p.trim()).filter(Boolean);
  if (items.length <= n) return items;
  const lens = items.map(textWeight);
  const target = lens.reduce((a, b) => a + b, 0) / n;
  const out: string[] = [];
  let i = 0;
  for (let k = 0; k < n - 1; k++) {
    let cur = items[i];
    let len = lens[i];
    i++;
    const mustLeave = n - 1 - k;
    while (i < items.length - mustLeave && Math.abs(len + lens[i] - target) <= Math.abs(len - target)) {
      cur = joinPieces(cur, items[i]);
      len += lens[i];
      i++;
    }
    out.push(cur);
  }
  out.push(items.slice(i).reduce(joinPieces));
  return out;
}

/** 中文与日文（汉字 / 假名、半角假名）——韩文不在内：韩语本来就靠空格分词，不能按空格断 */
const CJ_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;
/** 空格前允许的收尾标点、空格后允许的起头标点：「到家了？ 嗯」「好 「行」」都算中文之间的空格 */
const CLOSE_PUNCT = /[。！？…～!?」』）)"”'’]/;
const OPEN_PUNCT = /[「『（("“'‘]/;

/**
 * 空格断句（D-159，Harper：「他回复我的时候如果用空格，你也直接断句发送」）：
 * 只在**中文 / 日文之间**的空格处断——「哈哈哈 我知道了 下次」「はは わかった 今度ね」→ 三条；英文词间、韩语词间、「花了 5.20 块」这种数字旁的空格不动。
 */
export function splitBySpaces(text: string): string[] {
  const chars = [...text];
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch !== ' ' && ch !== '\u3000') {
      cur += ch;
      continue;
    }
    let j = i;
    while (j < chars.length && (chars[j] === ' ' || chars[j] === '\u3000')) j++;
    const before = cur.replace(new RegExp(`${CLOSE_PUNCT.source}+$`), '').slice(-1);
    let k = j;
    while (k < chars.length && OPEN_PUNCT.test(chars[k])) k++;
    const after = chars[k] ?? '';
    if (before && after && CJ_RE.test(before) && CJ_RE.test(after)) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ' ';
    }
    i = j - 1;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [text.trim()].filter(Boolean);
}

/** 说话节奏（D-155）：角色自己设的 > 恋爱类型的 > 原型（毒舌家族连发，其余整句） */
export function bubbleStyleOf(c: Pick<Character, 'bubbleStyle' | 'loveStyle' | 'archetype'>): 'flow' | 'burst' {
  if (c.bubbleStyle) return c.bubbleStyle;
  const style = loveStyleByLabel(c.loveStyle);
  if (style) return style.bubble;
  return c.archetype === 'sharp' ? 'burst' : 'flow';
}

/** 连发的断点：句末标点 + 逗号 / 顿号 / 分号（中英日韩）+ 换行；小数点与千分位逗号不算 */
const CLAUSE_RE = /[^。！？!?…，,、；;\n]+?(?:[。！？!?…]+|[，、；;]|,(?!\d)|\.(?=\s|$)|\n|$)[」』"”'’）)]*\s*/g;

/**
 * 连发（D-155）：每个标点都断开成一条，去掉条末的逗号 / 顿号 / 分号 / 句号（问号感叹号省略号留着）；
 * 超过 max 条时相邻的按长度均匀并（D-212）；一个字的碎片并回前一条（「哈哈哈，嗯」不拆出单独的「嗯」）。
 */
export function splitByClauses(text: string, max = BURST_MAX_BUBBLES): string[] {
  const t = text.trim();
  if (max <= 1 || !t) return [t];
  const raw = (t.match(CLAUSE_RE) ?? []).map((s) => s.trim()).filter(Boolean);
  if (raw.length < 2) return [t];
  const pieces: string[] = [];
  for (const r of raw) {
    const clean = r.replace(/[，,、；;。.]+(?=[」』"”'’）)]*$)/, '').trim();
    if (!clean) continue;
    if (clean.length <= 1 && pieces.length) pieces[pieces.length - 1] += clean;
    else pieces.push(clean);
  }
  return packBalanced(pieces, max);
}

/** 句子：到句末标点（中英日韩）为止，带上后面的引号 / 括号；单换行也算一句的边界 */
// 正文用懒匹配：英文句号不在排除集里（小数点 5.20 要保住），贪婪会一路吃到下一个「！」
// 英文句号：Mr. / Dr. / e.g. 这类缩写后面的点不算句末（D-192）
const SENTENCE_RE = /[^。！？!?…\n]+?(?:[。！？!?…]+|(?<!\b(?:Mr|Mrs|Ms|Dr|St|vs|etc|e\.g|i\.e))\.(?=\s|$)|\n|$)[」』"”'’）)]*\s*/g;
/** 短于这个字数的回复不拆 */
const SPLIT_MIN_CHARS = 8;

/** 两句以上就拆成最多 max 条：在句末标点处断，长度尽量均衡；一句话不拆 */
export function splitBySentences(text: string, max: number): string[] {
  const t = text.trim();
  if (max <= 1 || t.length < SPLIT_MIN_CHARS) return [t];
  // 句子带着自己后面的空格（英文句间的空格不能丢），最后再 trim
  const sentences = (t.match(SENTENCE_RE) ?? []).filter((s) => s.trim());
  if (sentences.length < 2) return [t];
  const n = Math.min(max, sentences.length);
  const lens = sentences.map((s) => s.trim().length);
  const total = lens.reduce((a, b) => a + b, 0);
  const target = total / n;
  // 逐条凑：下一句加进来离目标更近就加，否则收口；最后一条把剩下的全收
  const out: string[] = [];
  let i = 0;
  for (let k = 0; k < n - 1; k++) {
    let cur = sentences[i];
    let len = lens[i];
    i++;
    const mustLeave = n - 1 - k; // 后面每条至少留一句
    while (i < sentences.length - mustLeave && Math.abs(len + lens[i] - target) <= Math.abs(len - target)) {
      cur += sentences[i];
      len += lens[i];
      i++;
    }
    out.push(cur);
  }
  out.push(sentences.slice(i).join(''));
  return out.map((s) => s.trim()).filter(Boolean);
}

/**
 * 聊天模式（初识/亲密）的打字感兜底（D-039）：prompt 已禁（）舞台提示，这里把模型
 * 偶尔仍带出的（动作/神态）剥掉，保证 LINE 打字感。外出模式不走这里（现场描写是合法语法）。
 * 整条只剩舞台提示的气泡直接丢弃；全部剥空则退回原文（宁可有旁白也不能不回话）。
 */
export function stripStageDirections(texts: string[]): string[] {
  const cleaned = texts
    .map((t) =>
      t
        .replace(/（[^（）]*）/g, '')
        // *动作* 与半角 (动作)：只剥里面没有字母数字的（英文句子里的 (aside) 留着）（D-192）
        .replace(/\*[^*\n]{1,40}\*/g, '')
        .replace(/\(([^()]*)\)/g, (whole, inner: string) => (/[A-Za-z0-9]/.test(inner) ? whole : ''))
        .replace(/ {2,}/g, ' ')
        .trim()
    )
    .filter(Boolean);
  return cleaned.length ? cleaned : texts;
}

/** 系统层前置检查：命中暗面路由则绕过一切角色扮演 */
export function darkSideCheck(userText: string): EngineReply | null {
  if (DARK_SIDE_PATTERN.test(userText)) {
    return { texts: [darkSideReply()], darkSide: true };
  }
  return null;
}

/**
 * 通用文本补全（不带角色人设）：供记忆提取/摘要/发帖/回帖/描述解析用，走工程配置的供应商。
 * 没有可用取路抛 AiUnavailableError，调用失败原样抛出——由调用方决定露出还是静默（D-069：不再回落脚本）。
 */
export async function completeText(
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 1200,
  providerId?: string,
  /** 账单归属（D-210）：后台任务缺省平台出；她发起的（如她发帖后的评论，D-252）传 user */
  billing?: Billing
): Promise<string> {
  return completeChat(
    { system: systemPrompt, turns: [{ role: 'user', content: userPrompt }], maxTokens, kind: 'task', ...(billing ? { billing } : {}) },
    providerId
  );
}

/**
 * 角色回一轮：暗面路由 → 装配系统 prompt → 供应商 → 拆气泡（条数与是否剥舞台提示由会话模式决定）→ 剥暗号。
 * 调用失败或没有取路时**抛错**，界面在会话里露出原因（D-069）。
 */
export async function generateReply(
  ctx: EngineContext,
  providerId?: string,
  opts: { background?: boolean; billing?: Billing; onText?: (soFar: string) => void } = {}
): Promise<EngineReply> {
  const dark = darkSideCheck(ctx.userText);
  if (dark) return dark;

  const parts = buildChatSystemPromptParts(ctx);
  // 拆几条 / 剥不剥（）/ 留不留句号 / 要不要实时 / 怎么给历史都由模式声明（D-179 / D-232 / D-277）；没注册的模式按最保守的来
  const policy = modes.get(ctx.mode);
  const transcript = !!policy?.transcript;
  const raw = await completeChat(
    {
      ...(transcript
        ? {
            // 打字聊天（D-277）：系统 prompt 只有稳定段 + 慢变的动态段，逐轮不变；「这一轮」跟在聊天记录后面，整段聊天是一条消息
            system: joinPromptParts({ ...parts, turn: '' }),
            turns: [buildTranscriptTurn(ctx.history, ctx.userText, parts.turn, { cache: !opts.background, parts: ctx.userParts })],
          }
        : {
            // 稳定段 + 慢变的动态段 + 这一轮的，都在系统 prompt 里；历史按轮给、不吃缓存（D-175 / D-275）
            system: joinPromptParts(parts),
            turns: buildTurns(ctx.history, ctx.userText),
          }),
      cachePrefix: parts.stable,
      maxTokens: REPLY_MAX_TOKENS,
      kind: 'reply',
      // 后台写的（TA 主动 / 召回 / 心跳）走便宜那家（D-176）
      ...(opts.background ? { background: true } : {}),
      // 账单归属（D-210）：TA 自己发起的（外卖送到、爽约后说一句）平台出，通话含在分钟里
      ...(opts.billing ? { billing: opts.billing } : {}),
      ...(policy?.realtime ? { realtime: true } : {}),
      ...(opts.onText ? { onText: opts.onText } : {}),
    },
    providerId
  );
  const text = transcript ? replyTextOf(raw) : raw;
  if (!text) throw new Error('empty reply');

  // 外出（D-254）：按说话人分段——旁白、纸条、多人场里的每个人各一条；一个人的一段再按「一个动作 + 一段话」拆（D-256）
  if (policy?.speakerLines) {
    const marked = stripReplyMarkers({ texts: [text] });
    const names = [ctx.character.name, ...(ctx.cast ?? []).map((m) => m.name)];
    // 模型替她说的行不落屏（D-270）：她的昵称（她自己的、各位 TA 叫她的）与 She / 你 这些名头
    const hers = [ctx.me?.nickname, ctx.bond?.nickname, ...(ctx.cast ?? []).map((m) => m.knows?.nickname), ...HER_HEADS].filter((n): n is string => !!n);
    const texts = splitBeats(speakerSegments(marked.texts.join('\n'), names, hers), policy.maxBubbles, names, !ctx.cast?.length);
    return { ...marked, texts: policy.keepTrailingPeriod ? texts : stripTrailingPeriods(texts) };
  }
  const stripStage = policy?.stripStage ?? true;
  // 说话节奏（D-155）：连发的人在亲密模式里最多四条，其余按模式的上限
  const style = bubbleStyleOf(ctx.character);
  const modeMax = policy?.maxBubbles ?? 1;
  const maxBubbles = style === 'burst' && modeMax > 1 ? Math.max(modeMax, BURST_MAX_BUBBLES) : modeMax;
  // 先剥暗号再拆气泡（D-126）：初识只留第一条气泡，写在末尾另起一段的暗号不能跟着丢
  const marked = stripReplyMarkers({ texts: [text] });
  const bubbles = splitBubbles(marked.texts.join('\n\n'), maxBubbles, ctx.character.name, style);
  const texts = stripStage ? stripStageDirections(bubbles) : bubbles;
  // D-145：末尾句号在前端去掉（真人不这样）；要送去合成的模式（通话）留着
  return { ...marked, texts: policy?.keepTrailingPeriod ? texts : stripTrailingPeriods(texts) };
}


/* ── 外出的分行（D-254） ── */

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 模型替她写的行会用的名头（加上她的昵称）：这些行不落屏（D-270） */
const HER_HEADS = ['She', 'Her', 'You', '她', '你'];

/**
 * 按行首记号分段：「旁白：」「纸条：」「名字：」「名字（纸条）：」开一段，没记号的行接在上一段后面。
 * 段落保留规范化后的记号（「名字：……」），会话模式落屏时再拆出说话人。
 * herNames（D-270）：以她的名字开头的行是模型替她说的话——连同后面没记号的行一起丢掉（[暗号] 行除外）。
 */
export function speakerSegments(text: string, names: string[], herNames: string[] = []): string[] {
  const who = [NARRATOR_TOKEN, NOTE_TOKEN, ...names.filter(Boolean).map(escapeRe)].join('|');
  const head = new RegExp(`^\\s*(?:\\*\\*)?(${who})(?:\\*\\*)?\\s*(?:[（(]\\s*${NOTE_TOKEN}\\s*[）)])?\\s*[：:]\\s*`);
  const hers = herNames.filter((n) => n && !names.includes(n)).map(escapeRe);
  const herHead = hers.length ? new RegExp(`^\\s*(?:\\*\\*)?(?:${hers.join('|')})(?:\\*\\*)?\\s*[：:]`, 'i') : null;
  let skipping = false;
  const out: string[] = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(head);
    if (m) {
      skipping = false;
      const note = /[（(]\s*纸条\s*[）)]/.test(m[0]) && m[1] !== NOTE_TOKEN;
      out.push(`${m[1]}${note ? `（${NOTE_TOKEN}）` : ''}：${line.slice(m[0].length).trim()}`);
    } else if (herHead?.test(line)) {
      skipping = true;
    } else if (skipping && !line.startsWith('[')) {
      continue;
    } else if (out.length) {
      out[out.length - 1] += ` ${line}`;
    } else {
      out.push(line);
    }
  }
  return out.filter((s) => s.replace(/^[^：]*：/, '').trim());
}

/** 一对括号里的动作（全角 / 半角） */
const ACTION_RE = /（[^（）]*）|\([^()]*\)/g;
const CJK_RE = /[぀-ヿ㐀-鿿가-힯]/;

/**
 * 一段话按「一个动作 + 一段话」拆（D-256）：括号前已经有话、或已经有一个动作，就从这个括号另起一条；
 * 收尾的那个动作（后面没话了）跟着前一句，不单独成条。
 */
export function beats(body: string): string[] {
  const parts: { action: boolean; text: string }[] = [];
  let last = 0;
  for (const m of body.matchAll(ACTION_RE)) {
    const before = body.slice(last, m.index).trim();
    if (before) parts.push({ action: false, text: before });
    // 中日韩文的动作统一成全角括号（D-257）
    const half = m[0].startsWith('(') && CJK_RE.test(m[0]);
    parts.push({ action: true, text: half ? `（${m[0].slice(1, -1).trim()}）` : m[0] });
    last = m.index + m[0].length;
  }
  const tail = body.slice(last).trim();
  if (tail) parts.push({ action: false, text: tail });
  const out: { text: string; action: boolean; speech: boolean }[] = [];
  parts.forEach((p, i) => {
    const cur = out[out.length - 1];
    const trailing = p.action && i === parts.length - 1 && !!cur?.speech && !cur.action;
    if (!cur || (p.action && (cur.speech || cur.action) && !trailing) || (!p.action && cur.speech)) {
      out.push({ text: p.text, action: p.action, speech: !p.action });
    } else {
      cur.text = joinBeat(cur.text, p.text);
      if (p.action) cur.action = true;
      else cur.speech = true;
    }
  });
  return out.map((b) => b.text);
}

/** 拼回去：两边都是拉丁字母 / 标点时隔一个空格，中日文直接接上 */
function joinBeat(a: string, b: string): string {
  return /[\x21-\x7e]$/.test(a) && /^[\x21-\x7e]/.test(b) ? `${a} ${b}` : `${a}${b}`;
}

/** 旁白与纸条整段一条，不拆 */
const WHOLE_LINE = new RegExp(`^(?:${NARRATOR_TOKEN}|${NOTE_TOKEN}|[^：]*（${NOTE_TOKEN}）)：`);

/**
 * 每段按 beats 拆、各自带回行首记号（D-256）；超过上限时从后往前把同一段相邻的两条并回去（不丢字），直到不超。
 * solo = 一人场：旁白那行里混进了括号动作（模型没换行就接着写 TA 自己），从第一个括号起算 TA 的（D-257）；
 * 多人场分不清是谁的，照旧整行旁白。
 */
export function splitBeats(segments: string[], max: number, names: string[] = [], solo = false): string[] {
  const items: { seg: number; prefix: string; body: string }[] = [];
  segments.forEach((s, seg) => {
    const narrator = `${NARRATOR_TOKEN}：`;
    const paren = s.startsWith(narrator) ? s.slice(narrator.length).search(/[（(]/) : -1;
    if (solo && paren > 0) {
      const cut = narrator.length + paren;
      items.push({ seg, prefix: '', body: s.slice(0, cut).trim() });
      for (const b of beats(s.slice(cut))) items.push({ seg: seg + 0.5, prefix: '', body: b });
      return;
    }
    if (WHOLE_LINE.test(s)) {
      items.push({ seg, prefix: '', body: s });
      return;
    }
    // 行首的「名字：」只认在场的人（speakerSegments 已规范成这个样子）；话里自己带的冒号不算
    const colon = s.indexOf('：');
    const prefix = colon > 0 && names.includes(s.slice(0, colon)) ? s.slice(0, colon + 1) : '';
    for (const b of beats(s.slice(prefix.length))) items.push({ seg, prefix, body: b });
  });
  while (items.length > max) {
    let i = items.length - 1;
    while (i > 0 && items[i].seg !== items[i - 1].seg) i--;
    if (i === 0) {
      items.length = max;
      break;
    }
    items[i - 1].body = joinBeat(items[i - 1].body, items[i].body);
    items.splice(i, 1);
  }
  return items.map((it) => `${it.prefix}${it.body}`);
}
