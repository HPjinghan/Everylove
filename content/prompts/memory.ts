/**
 * 羁绊记忆库的整理（D-016/D-018/D-079/D-085/D-269）：系统指令 + 每次整理喂给模型的内容，
 * 以及三种「不是手机聊天」的说明段：外出现场对话、她的记事本。
 */

import { appointmentAtLabel, ON_TIME_TOLERANCE_MIN } from '@/lib/appointments';
import { getLang, type Lang } from '@/lib/i18n';
import type { BondMemory, ChatMessage } from '@/lib/types';

import { EVENT_PREFIX, langName, todayLine, transcript } from './shared';

/**
 * 记忆整理助手的系统指令（D-269）；要求只输出对现有记忆的操作 {"ops": [...], "summary"?: "..."}。
 * 条目带前缀，注入时按前缀分组（见 shared.ts memoryBlockFor）：
 *   [她]  关于她的、长期有效的事
 *   [约定] 你们约好、还没发生的事（含时间）
 *   [答应] TA 答应过她、还没兑现的事
 *   [节点] 重要日期 / 关系里程碑
 *   [事]  发生过的具体的事，以日期开头（事件簿：prompt 里只放最近几条，更早的按她的话捞）
 */
export function memoryExtractSystem(lang: Lang = getLang()): string {
  return [
  '你是恋爱互动应用里「TA」（虚构角色）的记忆整理助手。读新的对话，对 TA 现有的记忆做增、改、删，只输出 JSON。',
  '',
  '记忆是一条条事实：一句话、具体、第三人称（用「她」和 TA 的名字）、不超过 40 字，以五种前缀之一开头：',
  '   [她] 关于她的、长期有效的事：生活与工作、喜好与讨厌、习惯、怕什么、身边的人和她的关系',
  '   [约定] 你们约好、还没发生的事，写清日期地点',
  '   [答应] TA 答应过她、还没兑现的事',
  '   [节点] 重要日期（生日、纪念日）与关系里程碑',
  `   ${EVENT_PREFIX} 发生过的具体的事，以日期开头：她那天怎么了、她说过的重要的话、TA 讲过的关于自己的事`,
  '',
  '操作（现有记忆带编号，n 指编号；没有值得记的就给空数组）：',
  '   {"op":"add","text":"[前缀] …"}             新的一条',
  '   {"op":"replace","n":3,"text":"[前缀] …"}   第 3 条有了更新：情况变了，或可以和新的合成一条',
  '   {"op":"expire","n":5}                       第 5 条不成立了或已经过去：过了日子的 [约定]、兑现了的 [答应]（值得留的另 add 一条 [事] 写发生了什么）',
  '规则：',
  `   - 条目与 summary 都用${langName(lang)}写（她用什么语言聊天，记忆就用什么语言）。`,
  '   - 只动需要动的：已有的别重复 add，没变的别 replace。一次最多 10 个操作。',
  '   - [她] [约定] [答应] [节点] 合计最多 30 条：快满时先合并或 expire 不重要的，再 add。',
  '   - 相对时间一律换算成绝对日期：对话里每一天开头有一行日期，「明天」「周五」「下周一」按那句话所在的那一天、照日历查。例如 2026-08-17 周一那天说的「周五」→「2026-08-21 周五」。',
  '   - 只记对话里确实出现的事，不推测、不编造；寒暄与琐碎的来回不记。',
  `   - ${EVENT_PREFIX} 的 add / replace 另带 "keys"：她以后再提起这件事时会换的说法，4～6 个词、空格隔开，和条目同一种语言，不重复条目里已有的词——她自己的叫法、近义词、这件事的后续（条目「2026-08-03 她妈妈住院做了胆囊手术」→ "keys":"我妈 出院 医院 开刀 生病 恢复"）。其他前缀不带 keys。`,
  '   - 她提到的其他真实的人：只记「她和那个人的关系 / 发生了什么」，转述写成「她说……」，不记对那个人的评价。',
  '   - TA 说的话只记两种：TA 答应她的（[答应]），TA 讲的关于自己的具体的事（[事]，写「TA 的名字 + 说……」）；TA 的安慰、玩笑、猜测不是事实。',
  `   好的例子：[她] 她在一家游戏公司面试三次没过，很想进去 ／ [约定] 2026-08-21 周五晚上一起吃火锅，她不吃香菜 ／ [答应] 沈之言答应火锅不放香菜 ／ ${EVENT_PREFIX} 2026-08-17 她加班到十一点，方案被打回第三版`,
  '   不好的例子：[她] 她很有想法（太泛） ／ [她] 她可能失恋了（对话里没有）',
  '',
  `summary：只有给了「已滑出对话窗口的更早对话」时才写——把它和旧 summary 合成一段不超过 150 字的${langName(lang)}摘要，第三人称，只讲发生了什么、关系走到哪；没给就不要输出 summary。`,
  '',
  '只输出 JSON，格式：{"ops": [...]} 或 {"ops": [...], "summary": "..."}，不要输出任何其他文字或代码块标记。',
  ].join('\n');
}

/** 给整理助手看的对话：每一天开头一行日期（相对时间按那一天换算，[事] 的日期也从这里来） */
export function datedTranscript(msgs: ChatMessage[], hisName: string): string {
  const out: string[] = [];
  let day = '';
  for (const m of msgs) {
    const line = transcript([m], hisName);
    if (!line) continue;
    const d = todayLine(new Date(m.at));
    if (d !== day) {
      day = d;
      out.push(`— ${d} —`);
    }
    out.push(line);
  }
  return out.join('\n');
}

/** 前一周到后两周的日期与星期，一行：相对时间照着查（模型自己算星期会错一天） */
export function calendarLine(now: Date): string {
  const days: string[] = [];
  for (let i = -7; i <= 14; i++) days.push(todayLine(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)).slice(5));
  return days.join(' · ');
}

/** 每次整理时喂给模型的内容 */
export function buildMemoryExtractPrompt(input: {
  hisName: string;
  nickname: string;
  memory: BondMemory;
  /** 已滑出对话窗口、还没并进 summary 的更早消息 */
  aged: ChatMessage[];
  /** 上次整理之后的新消息 */
  recent: ChatMessage[];
  /** 今天（日历也从这一天排） */
  now?: Date;
  /** 外出（D-079）：这段对话不是手机聊天而是一次见面的现场——说明它是什么、该怎么记（outingMemoryContext） */
  context?: string;
}): string {
  const { hisName, nickname, memory, aged, recent, context } = input;
  const now = input.now ?? new Date();
  return [
    `今天是 ${todayLine(now)}。TA 叫「${hisName}」，TA 叫她「${nickname}」。`,
    `日历（换算日期照着查，不要自己算）：${calendarLine(now)}`,
    memory.facts.length ? `现有记忆（编号供操作引用）：\n${memory.facts.map((f, i) => `${i + 1}. ${f}`).join('\n')}` : '现有记忆：无',
    ...(aged.length
      ? [`现有 summary（可能为空）：${JSON.stringify(memory.summary)}`, `已滑出对话窗口的更早对话（请并入 summary）：\n${datedTranscript(aged, hisName)}`]
      : []),
    ...(context ? [context] : []),
    context
      ? `这段内容（请按上面的说明整理出操作）：\n${datedTranscript(recent, hisName)}`
      : `最近对话（请从中整理出操作）：\n${datedTranscript(recent, hisName)}`,
  ].join('\n\n');
}

/** 外出结束并进记忆时的说明段（D-079）：这是一次赴约 / 偶遇，在哪、什么时候、她准时还是迟到 */
export function outingMemoryContext(o: {
  placeName: string;
  kind: 'date' | 'encounter';
  startedAt: number;
  planAt?: number;
  lateMinutes?: number;
}): string {
  const d = new Date(o.startedAt);
  const when = `${todayLine(d)} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  const late = o.lateMinutes ?? 0;
  const punctual =
    late > ON_TIME_TOLERANCE_MIN
      ? `她晚到了 ${late} 分钟`
      : late < -ON_TIME_TOLERANCE_MIN
        ? `她早到了 ${-late} 分钟`
        : '她准时到了';
  const how =
    o.kind === 'date'
      ? `这是一次赴约${o.planAt ? `（约的是 ${appointmentAtLabel(o.planAt)}，${punctual}）` : ''}`
      : '这是一次偶遇（没有事先约，恰好都在）';
  return `下面不是手机聊天，而是 TA 和她 ${when} 一起在${o.placeName}的现场对话（（）里是动作与现场）。${how}。请把这次见面里发生的事、她说的重要的话、新冒出来的约定记下来（[事] / [她] / [约定]；见面本身记成一条 [事]，赴约要写上她准时还是迟到）。`;
}

/** 她让 TA 看的记事本并进记忆时的说明段（D-085）：当作她说的话整理（[她]） */
export const NOTES_MEMORY_CONTEXT =
  '下面不是聊天，而是她把手机递给 TA 时 TA 看到的她自己的记事本（她写给自己的话）。请把值得长期记住的事记下来（[她]，注明是记事本里写的）；记事本里提到的其他真实的人只记「她和那个人的关系 / 发生了什么」，不记评价。';
