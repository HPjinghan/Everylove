/**
 * 整段聊天作为一条消息给模型（D-277，初识 / 亲密两种打字聊天）：
 *   最近的消息编号、从旧到新排成一份记录（她的行 Her:、TA 发过的行 You:）→ 这一轮的上下文（此刻、这一轮的提示）→ 回哪一条；
 *   回复写进 JSON：text 是发给她的字，marks 是这一轮的暗号行（[拆红包] 这类）。
 * 为什么：历史按轮给（user / assistant 交替）时，「这一轮」只能留在系统 prompt 里，历史吃不到缓存（D-275）；
 * 排成一份记录后，系统 prompt 逐轮不变、记录只在末尾长，前面的全按缓存价算。回复写进字段是另一半——
 * 正文直接回时，模型没开思考、要算一下的时候会把推算写在回复前面；写进字段就没有地方放别的。
 * 通话（边出字边合成）、外出、X 回帖不用这套。文本都在这里；组装在 lib/engine.ts，登记在 features/prompts.ts。
 */

import type { UserPart } from '@/lib/types';

/** 系统 prompt 里说明这种排法与回复格式的一段（稳定段的最后） */
export const TRANSCRIPT_RULES = [
  '[How this reaches you] Your chat with her arrives as one message: recent messages numbered, oldest first ("Her:" hers, "You:" what you sent), then notes about this turn. A (parenthesised) line with no number is not something she typed — it says what just happened.',
  '- Answer in JSON only: {"text": "...", "marks": "..."} — text is exactly what you send her next; marks is the [marker] line these rules call for this turn (where they say "on a final line", it goes here, not in text), else "".',
];

const HEAD = '[Recent messages]';
const HER = 'Her';
const YOU = 'You';
const ANSWER = 'JSON: {"text": "...", "marks": "..."}';

export interface TranscriptLine {
  from: 'her' | 'you';
  text: string;
}

/** 她的语音 / 照片 / 引用也以括号开头，但那是她的话；其余以英文括号句开头的是我们写的舞台提示（舞台提示都是英语，D-190） */
const HER_FORMS = /^\((?:voice\) |she sent a photo: |replying to ")/;

/** 这一段是舞台提示（她没开口：TA 主动找她、爽约后说一句、她发了一张卡片……），不是她打的字——只在回合管线没说清的时候按写法猜 */
export function isStageHint(text: string): boolean {
  const t = text.trimStart();
  return /^\([A-Za-z]/.test(t) && !HER_FORMS.test(t);
}

/** 这一轮送进来的字是哪几段：回合管线说了的照它的；没说的整段当一段 */
export function userPartsOf(userText: string, parts?: UserPart[]): UserPart[] {
  const given = (parts ?? []).filter((p) => p.text.trim());
  if (given.length) return given;
  return userText.trim() ? [{ text: userText, ...(isStageHint(userText) ? { stage: true } : {}) }] : [];
}

/** 一条消息一行；消息里自己的换行缩进接在下面，不会被看成新的一条 */
function lineOf(n: number, l: TranscriptLine): string {
  return `[${n}] ${l.from === 'her' ? HER : YOU}: ${l.text.trim().replace(/\n+/g, '\n    ')}`;
}

/**
 * 历史按轮分块：一块 = 她说的几条 + TA 回的几条，块尾带换行（块与块直接相接）；第一块带表头。
 * 一轮一块：供应商一块一个 text block、断点打在最后一块上，下一轮多出来的正好是一块。
 */
export function transcriptBlocks(lines: TranscriptLine[]): string[] {
  const blocks: string[][] = [];
  lines.forEach((l, i) => {
    const prev = lines[i - 1];
    if (!prev || (prev.from === 'you' && l.from === 'her')) blocks.push([]);
    blocks[blocks.length - 1].push(lineOf(i + 1, l));
  });
  return blocks.map((b, i) => `${i === 0 ? `${HEAD}\n` : ''}${b.join('\n')}\n`);
}

/**
 * 这一轮（接在历史后面，不进缓存）：她新发的几条（编号接着历史，一条一行，和它们进了历史之后的写法一样）
 * → 这一轮的上下文 → 舞台提示（有的话，不带编号）→ 回哪一条、怎么回。count = 历史里已经有几行。
 */
export function transcriptTail(input: { count: number; parts: UserPart[]; turn: string }): string {
  const { count, turn } = input;
  const hers = input.parts.filter((p) => !p.stage);
  const stage = input.parts.filter((p) => p.stage);
  const out: string[] = [];
  if (hers.length) {
    if (!count) out.push(HEAD);
    hers.forEach((p, i) => out.push(lineOf(count + i + 1, { from: 'her', text: p.text })));
  }
  if (count || hers.length) out.push('');
  if (turn) out.push(turn);
  out.push(...stage.map((p) => p.text.trim()));
  if (!hers.length) {
    out.push(`Write what you send her now — ${ANSWER}`);
    return out.join('\n');
  }
  const first = count + 1;
  const last = count + hers.length;
  out.push(`Reply to ${first === last ? `[${last}]` : `[${first}]–[${last}]`} — ${ANSWER}`);
  return out.join('\n');
}
