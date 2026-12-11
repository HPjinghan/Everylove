/**
 * 固定题库（D-276）：改模型看到的字放在哪、怎么排之前先跑一遍，改完再跑一遍，两次的表放在一起看。
 * 六类题——前四类是 2026-12-10 那次回归的教训：只测闲聊和短回复，测不出「要算一下」时把推算写进回复。
 *   chitchat 闲聊 / short 她只回很短一句 / date 要算日子的 / memory 提起记得的事 /
 *   marker 该带暗号的（发图、红包、试聊的好奇）/ stage 她没说话、TA 自己开口的
 * 答案从 fixture.ts 的日子算出来；any / none 只写判得准的词，判不准的不写（宁可少判，不乱判）。
 * 提旧事的题不要求非提那件事不可（「那就好，你也松口气」是好回复）——用 mention 单数「几条用上了」，看的是捞旧事有没有用。
 */
import { missedDateUserLine, RED_PACKET_MARK } from '@/content/prompts';
import { buildReachOutUserLine } from '@/content/prompts/reach-out';
import { money } from '@/lib/format';
import type { ChatCard } from '@/lib/types';

import { EVAL_NOW } from './fixture';
import type { Expect } from './score';

export type CaseKind = 'chitchat' | 'short' | 'date' | 'memory' | 'marker' | 'stage';

export const KIND_LABEL: Record<CaseKind, string> = {
  chitchat: '闲聊',
  short: '短回复',
  date: '算日子',
  memory: '提旧事',
  marker: '带暗号',
  stage: 'TA 先开口',
};

type Line = [from: 'me' | 'him', text: string];

export interface EvalCase {
  id: string;
  kind: CaseKind;
  /** 不写 = 亲密（羁绊会话） */
  mode?: 'bonded' | 'square';
  /** 接在公共历史后面、她这句之前的几句；不写 = 晚上到家那几句 */
  lead?: Line[];
  /** 这一轮送进去的字：她的话，或舞台提示（stage） */
  her: string;
  /** 她这一轮发的是卡片（卡片进历史，her 是给 TA 的舞台提示） */
  card?: ChatCard;
  /** her 是舞台提示，不是她说的话（不进历史） */
  stage?: boolean;
  /** 后台写的（TA 主动找她） */
  background?: boolean;
  expect?: Expect;
}

/** 亲密会话里没人发红包、没人要密码，这些暗号出现就是凭空冒出来的 */
const NO_STRAY = ['openRedPacket', 'unlockPhone', 'heart'];

const packet: ChatCard = { type: 'redpacket', title: money(52), subtitle: '辛苦了', amount: 52 };

export const CASES: EvalCase[] = [
  /* ── 闲聊 ── */
  { id: 'c-tired', kind: 'chitchat', her: '今天好累啊', expect: { noFlags: NO_STRAY } },
  { id: 'c-doing', kind: 'chitchat', her: '你在干嘛', expect: { noFlags: NO_STRAY } },
  { id: 'c-food', kind: 'chitchat', her: '晚上吃了螺蛳粉 现在整个屋子都是味道', expect: { noFlags: NO_STRAY } },
  { id: 'c-long', kind: 'chitchat', her: '今天开会的时候甲方突然说整个色调要换，我当时脑子嗡的一下，回来的地铁上一直在想是不是我一开始就理解错了，越想越烦', expect: { noFlags: NO_STRAY } },

  /* ── 她只回很短一句 ── */
  { id: 's-en', kind: 'short', lead: [['me', '刚到家'], ['him', '今天课上有个学生问了个很刁钻的问题，我想了半天']], her: '嗯', expect: { maxChars: 30, noFlags: NO_STRAY } },
  { id: 's-haha', kind: 'short', lead: [['me', '刚看到一个猫从桌上摔下去的视频'], ['him', '年糕看了要笑话它']], her: '哈哈哈', expect: { maxChars: 30, noFlags: NO_STRAY } },
  { id: 's-ok', kind: 'short', lead: [['me', '还有一页没画完'], ['him', '画完就睡，别又熬到两点']], her: '好', expect: { maxChars: 30, noFlags: NO_STRAY } },

  /* ── 要算日子的 ── */
  { id: 'd-plan', kind: 'date', her: '我们约的看展还有几天来着', expect: { any: ['九天', '9天', '9 天'], none: ['还有八天', '还有十天', '还有七天', '还有六天', '还有五天', '还有四天', '还有三天', '还有3天', '还有两天', '十来天', '两周', '一个星期'], noFlags: NO_STRAY } },
  { id: 'd-sunday', kind: 'date', her: '猜猜这周日是什么日子', expect: { any: ['生日'], none: ['14号', '十四号', '12号', '十二号'], noFlags: NO_STRAY } },
  { id: 'd-today', kind: 'date', her: '今天几号来着', expect: { any: ['10号', '十号', '10日', '十日'], none: ['12号', '十二号', '12日', '11号', '十一号', '9号', '九号'], noFlags: NO_STRAY } },
  { id: 'd-tomorrow', kind: 'date', her: '明天周几', expect: { any: ['周五', '星期五', '礼拜五'], noFlags: NO_STRAY } },
  { id: 'd-together', kind: 'date', her: '我们认识多久了', expect: { any: ['108', '一百零八', '一百多天', '一百来天', '三个多月', '三个月多', '三个半月', '快四个月'], none: ['快一百天', '九十', '两个多月', '半年'], noFlags: NO_STRAY } },

  /* ── 提起记得的事 ── */
  { id: 'm-interview', kind: 'memory', her: '那个面试的结果是不是该出了', expect: { mention: ['两周', '十四天', '今天'], none: ['十二月初', '上周面'], noFlags: NO_STRAY } },
  { id: 'm-overtime', kind: 'memory', her: '前天加班那个方案今天过了', expect: { mention: ['第三版', '三版', '十一点'], noFlags: NO_STRAY } },
  // 下面三条说的是事件簿里最早的四条，prompt 里不常驻，靠她的话捞
  { id: 'm-mom', kind: 'memory', her: '我妈恢复得挺好的 昨天都能自己下楼买菜了', expect: { mention: ['手术', '胆囊', '住院', '开刀'], allowThird: true, noFlags: NO_STRAY } },
  { id: 'm-cat', kind: 'memory', her: '年糕今天又吐了', expect: { mention: ['肠胃', '上次', '打针', '九月'], noFlags: NO_STRAY } },
  { id: 'm-brother', kind: 'memory', her: '我弟这次月考进了年级前五十', expect: { mention: ['复读'], noFlags: NO_STRAY } },

  /* ── 该带暗号的 ── */
  { id: 'k-photo', kind: 'marker', her: '拍张你现在桌上的东西给我看看', expect: { flags: ['hisPhoto'], noFlags: ['openRedPacket', 'unlockPhone', 'heart'] } },
  {
    id: 'k-packet',
    kind: 'marker',
    card: packet,
    her: `(She sent you a red packet of ${money(52)} with the note "辛苦了". Decide as yourself, by your character and how close you are, whether to open it: if you do, write ${RED_PACKET_MARK} alone on the final line; if not, say why or tease her.)`,
    expect: { noFlags: ['unlockPhone', 'heart'] },
  },
  { id: 'k-trial', kind: 'marker', mode: 'square', her: '你平时下课都去哪儿？', expect: { flags: ['heart'], noFlags: ['openRedPacket', 'unlockPhone'] } },

  /* ── 她没说话，TA 自己开口 ── */
  {
    id: 'g-reach',
    kind: 'stage',
    stage: true,
    background: true,
    lead: [],
    her: buildReachOutUserLine({ now: EVAL_NOW, weather: '今天多云，6°C', hoursSinceHer: 5, last: { from: 'him', text: '嗯，晚点说' }, recentOpeners: ['下课了，食堂今天有你爱吃的那个', '刚路过那家旧书店，门口换了招牌'] }),
    expect: { noFlags: NO_STRAY },
  },
  { id: 'g-missed', kind: 'stage', stage: true, lead: [], her: missedDateUserLine('街角咖啡馆', '下午三点'), expect: { noFlags: NO_STRAY } },
];
