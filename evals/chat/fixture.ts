/**
 * 题库用的那段关系（D-276）：固定的一位 TA、固定的她、固定的记忆、固定的此刻。
 * 题目的答案（还有几天、这周日是什么日子、认识多久）都是从这里的日子算出来的——改这里的日期，cases.ts 的答案要跟着改。
 * 不和 tests/fixtures.ts 共用：那边为了快照会改，这边一动分数就不能和上一次比。
 */
import { CHARACTERS } from '@/content/characters';
import type { Bond, ChatMessage, EngineContext, UserProfile } from '@/lib/types';

/** 2026-12-10 周四 21:30 */
export const EVAL_NOW = new Date(2026, 11, 10, 21, 30, 0, 0);
const DAY = 86_400_000;
const T = EVAL_NOW.getTime();

export const character = CHARACTERS[0];

/** 生日 12-13 = 这周日 */
export const me: UserProfile = {
  nickname: '小满',
  gender: 'female',
  occupation: '插画师',
  pronoun: '她',
  birthday: '12-13',
  orientation: '喜欢男生',
  background: '在杭州独居，养了一只三花猫',
  about: '喜欢逛旧书店，怕黑，不吃香菜',
};

/** 事件簿：十条，prompt 里常驻最近六条，更早的四条只能靠她的话捞出来 */
const EVENTS: [fact: string, keys: string][] = [
  ['[事] 2026-09-02 她妈妈住院做了胆囊手术', '我妈 开刀 医院 出院 恢复 术后'],
  ['[事] 2026-09-20 年糕得了肠胃炎，她带去宠物医院打了三天针', '猫 猫咪 吐了 不舒服 生病 打针'],
  ['[事] 2026-10-05 她一个人去了趟青岛，在海边画了两天速写', '旅行 国庆 海边 出去玩 写生'],
  ['[事] 2026-10-18 她弟弟高考失利后决定复读', '我弟 考试 成绩 复读班 学校'],
  ['[事] 2026-11-01 她搬到了离地铁站近的新小区', '搬家 新家 房子 房东 通勤'],
  ['[事] 2026-11-12 她感冒发烧，请了两天假', '生病 发烧 请假 吃药 嗓子'],
  ['[事] 2026-11-20 她的绘本初稿交了，编辑说要大改', '稿子 编辑 改稿 绘本 返工'],
  ['[事] 2026-11-26 她面试了一家游戏公司，说两周后出结果', '面试 offer 结果 游戏公司 通知'],
  ['[事] 2026-12-03 她和大学室友吃了顿火锅，聊到很晚', '室友 聚餐 火锅 老同学'],
  ['[事] 2026-12-08 她加班到十一点，方案被打回第三版', '加班 方案 甲方 改稿 熬夜'],
];

/** 交换联系方式是 2026-08-25，今天是第 108 天（当天算第 1 天）；约好 12-19 周六去看展 = 还有九天 */
export const bond: NonNullable<EngineContext['bond']> & Pick<Bond, 'name' | 'nickname'> = {
  name: '沈之言',
  nickname: '小满',
  affinity: 560,
  createdAt: T - 107 * DAY,
  hisEvents: [],
  circle: [],
  warmth: 70,
  warmthAt: T,
  phoneCode: '4821',
  phoneUnlocked: false,
  wallet: { balance: 2380, ledger: [], weekly: 3500, job: '讲师的薪水', lastSalaryAt: T - 3 * DAY },
  memory: {
    facts: [
      '[她] 她是插画师，接稿为主，最近在改一本绘本',
      '[她] 她养了一只三花猫，叫年糕',
      '[她] 她怕黑，晚上回家会开着灯睡',
      '[约定] 2026-12-19 周六下午一起去看莫奈展',
      '[答应] 沈之言答应带她去看新开的那家旧书店',
      '[节点] 2026-08-25 交换联系方式',
      ...EVENTS.map(([fact]) => fact),
    ],
    keys: Object.fromEntries(EVENTS),
    summary: '认识后聊得很投缘。她工作忙、常熬夜，他陪她熬过两个截稿夜；国庆她一个人去了青岛，回来给他带了一袋海边捡的石头。',
    summarizedUpTo: 40,
    factsUpTo: 60,
    updatedAt: T,
  },
  notes: [
    { id: 'n1', text: '老周借的那本《陶庵梦忆》还没还我，明天上课前去问他。', at: T - 2 * DAY },
    { id: 'n2', text: '期末的卷子出完了，比去年难一点，不知道他们会不会骂我。', at: T - DAY },
  ],
};

export const hisPosts = [
  { text: '系里的银杏掉光了，扫地的师傅扫了一上午。', at: T - 3 * DAY },
  { text: '今天的茶泡过头了。', at: T - 3 * 3600_000 },
];

type Line = [from: 'me' | 'him', text: string];

/** 一段话排成消息：最后一条落在 endAt，往前一分钟一条 */
export function messages(lines: Line[], endAt: number, prefix = 'm'): ChatMessage[] {
  return lines.map(([from, text], i) => ({ id: `${prefix}${i}`, from, kind: 'text', text, at: endAt - (lines.length - 1 - i) * 60_000 }));
}

/** 今天早些时候聊的（下午四点多收的尾） */
export const EARLIER: Line[] = [
  ['me', '早'],
  ['him', '早，今天降温了'],
  ['me', '看到了 穿了羽绒服'],
  ['him', '围巾呢'],
  ['me', '忘了'],
  ['him', '就知道'],
  ['me', '中午吃的食堂 难吃'],
  ['him', '我这边也一般，下午还有两节课'],
  ['me', '那你去忙'],
  ['him', '嗯，晚点说'],
];

/** 晚上她到家后的几句（大多数题接在这后面） */
export const EVENING: Line[] = [
  ['me', '刚到家'],
  ['him', '这么晚'],
  ['me', '嗯 地铁挤死了'],
  ['him', '先喝口水'],
];

/** 试聊（还没换联系方式）的开头 */
export const TRIAL: Line[] = [
  ['him', '别急着自我介绍——我们有的是时间。'],
  ['me', '你也是刚下课？'],
  ['him', '嗯，最后一节。你呢，还在画？'],
  ['me', '在赶稿，脑子已经糊了。'],
];

/** 连着聊的一段（量成本用）：一问一答各一句 */
export const LONG_TALK: [her: string, him: string][] = [
  ['你今天课多吗', '两节，下午的'],
  ['讲什么', '魏晋的小品文，他们听得快睡着了'],
  ['哈哈哈 你讲课是不是很催眠', '你来听一次就知道了'],
  ['才不去 我要画稿', '第几版了'],
  ['第三版 编辑又有新想法', '她的想法比你的画还多'],
  ['你也觉得吧', '我是站你这边的，不讲道理的那种'],
  ['那我晚上请你喝奶茶', '我不喝甜的'],
  ['那请你喝茶', '可以，我带茶叶你带杯子'],
  ['你今天怎么这么好说话', '期末卷子出完了，心情好'],
  ['难不难', '比去年难一点'],
  ['他们会骂你的', '已经做好准备了'],
  ['年糕今天把我的颜料打翻了', '什么颜色'],
  ['群青 最贵的那管', '它很会挑'],
  ['我气得没给它开罐头', '然后呢'],
  ['然后它一直蹭我 我就开了', '我就知道'],
  ['你别笑', '没笑，在心里笑的'],
];
