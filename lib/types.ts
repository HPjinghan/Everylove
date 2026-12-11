/** 全自动恋爱 — 核心类型 */

import type { XpToday } from '@/lib/bond';

export type ArchetypeId = 'gentle' | 'sharp' | 'ceo' | 'nonhuman';

export type LovePref = 'male' | 'female' | 'any' | 'nonhuman';

/** 立绘画风（D-076）：注入生图 prompt 第一行；anime 走蒸汽机、其余走 gpt-image-2（D-266）。表见 content/prompts/portrait.ts PORTRAIT_STYLES */
export type PortraitStyleId =
  | 'anime'
  | 'shojo'
  | 'korean'
  | 'painterly'
  | 'ink'
  | 'realistic'
  | 'lineart'
  | 'none';

export interface Character {
  id: string;
  name: string;
  /** 追法家族（行为树原型层，捏＋兜底脚本用） */
  archetype: ArchetypeId;
  /** 性向分类（onboarding 第一问 / 交友推荐排序用）；nonbinary 只出现在推荐/自创流里 */
  loveTag: 'male' | 'female' | 'nonhuman' | 'nonbinary';
  /** 性别（捏＋基础项，D-025）：male / female / nonbinary */
  gender?: 'male' | 'female' | 'nonbinary';
  /** 卡片与主页上的风格标签（如「温柔御姐」「上古龙族」） */
  styleLabel?: string;
  /** 卡片上的一句话情境钩子 */
  hook: string;
  /** X 账号名（D-252，不带 @）：种子按语言各起一个；自创的没有就用名字 */
  handle?: string;
  /** 3 秒语音自介的文字版（语音供应商未定，先以文字承载） */
  intro: string;
  /** 身份一句话 */
  identity: string;
  /** 外貌一句话（发型发色 / 眼睛 / 身形 / 常穿 / 气质），生图用；没有时回落 identity + styleLabel（D-018） */
  look?: string;
  /** 台词与生图 prompt 里指代 TA 用的人称；不填按 loveTag 推（male→他 / female→她 / 其他→TA） */
  pronoun?: '他' | '她' | 'TA';
  /* ── 捏＋扩展设定（D-025，全部可选；进对话/生图 prompt） ── */
  /** 背景故事 */
  story?: string;
  /** 种族（人类/龙族/狐族/精灵…） */
  race?: string;
  /** TA 的生日 MM-DD（进日历关系层与亲密 prompt） */
  birthday?: string;
  /** 口癖 */
  catchphrase?: string;
  /** 喜欢的东西 */
  likes?: string;
  /** 讨厌的东西 */
  dislikes?: string;
  /** 恋爱中的类型（content/characters.ts 的 LOVE_STYLES label） */
  loveStyle?: string;
  /** MBTI（如 INFJ） */
  mbti?: string;
  /** 其他关于聊天的设定（自由文本，直接进 prompt） */
  chatNotes?: string;
  /** 日常作息（自由文本；进亲密 prompt 的时间感，用于生成 TA 的时间线） */
  schedule?: string;
  /* ── 创造扩展（D-045） ── */
  /** 年龄状态：发布必须确认成年；未成年走加强审查通道（试装不放行，OPEN_QUESTIONS #18） */
  adultConfirmed?: boolean;
  /** 预设共同记忆：你们都记得的过去，每行一条；三种对话模式都注入（创作层设定，不受广场无记忆墙约束） */
  presetMemories?: string;
  /** 主动联系强度：注入亲密/外出 prompt 的主动性口径 */
  initiative?: 'high' | 'mid' | 'low';
  /** 禁忌/边界：TA 不做的事、回避的话题（三种模式都注入，涉及时回避或拒绝） */
  taboos?: string;
  /** 隐藏设定/剧情钩子：每行一条，羁绊 LV3 起每升一级解锁一条；查手机解锁通道待做（OPEN_QUESTIONS #19） */
  secrets?: string;
  /** 立绘画风（D-076）：创造 ⑦ 选择；缺省按 shojo（= 原工程画风）。立绘与外出拍照共用 */
  artStyle?: PortraitStyleId;
  /** TA 的声音（D-139 / D-241）：ElevenLabs 音色 id，创造 ⑧ 从推荐里选；缺省或已不在池里按恋爱类型 × 性别从音色池取默认。语音气泡与电话共用 */
  voiceId?: string;
  /** 说话节奏（D-155）：flow = 整句一条（句末标点断、最多两条）；burst = 连发（每个标点都断、最多四条）。缺省按恋爱类型 / 原型推（lib/engine bubbleStyleOf） */
  bubbleStyle?: 'flow' | 'burst';
  /** 聊几句后 TA 会想确定关系（默认 4，见 lib/bond heartPaceOf） */
  offerAfterTurns?: number;
  tags: string[];
  adoptedCount: number;
  /** 主色（头像底、气泡强调） */
  color: string;
  /** 浅色（卡片染色） */
  colorSoft: string;
  /** 人外预告卡：不可聊 */
  teaser?: boolean;
  /** 用户在捏＋里创建的 */
  custom?: boolean;
  /** 可见性（D-060）：public 会上传共享角色池，别人也能滑到；缺省 = private */
  visibility?: 'private' | 'public';
  /** 来自共享角色池（别人创建的，D-060）：不算「你的创作」，配对可过期；缔结时快照进本地 */
  shared?: boolean;
  /** 角色的语言（D-093）：种子角色各语言一份、只分发给该语言用户；自创角色 = 创建时的界面语言；缺省按当前界面语言 */
  lang?: 'zh' | 'en' | 'ja' | 'ko';
  /** TA 自己的台词（D-094）：发布时模型按人设写一次，创作者可改；没有则回落原型兜底（content/characters scriptFor） */
  lines?: CharacterLines;
  /** 传记（D-149）：创作者按章写的 TA 的故事，每章设开放的羁绊等级；是内容不是设定——不进领养快照，读者看的是角色库里现行的那份 */
  chapters?: StoryChapter[];
}

/** 传记的一章（D-149） */
export interface StoryChapter {
  id: string;
  title: string;
  /** 正文块：段落文本与图片穿插 */
  blocks: StoryBlock[];
  /** 开放阶段：读者这段羁绊 LV ≥ 此值才能翻开（1 = 一缔结就能看，最高 6） */
  unlockLevel: number;
  createdAt: number;
  updatedAt: number;
}

/** 传记正文块：文字段落 / 图片（上传、gif 或现场生图；uri 是本机文件或 data URI） */
export type StoryBlock = { type: 'text'; text: string } | { type: 'image'; uri: string; caption?: string };

/** 自创角色的台词（D-094）：三组会上屏的话 + 进 prompt 的一句人设与追法 */
export interface CharacterLines {
  /** 开场白：她第一次点开对话时 TA 先说的 */
  opening: string[];
  /** 聊得投缘、想和她做朋友时说的话（递进三条，D-245） */
  offer: string[];
  /** 成为朋友后 TA 发来的前几条 */
  arrival: string[];
  /** 一句话「TA 是谁」（进 prompt 的【你是谁】） */
  persona?: string;
  /** 一句话「TA 怎么追人」（进 prompt 的【你的追法】） */
  pursuit?: string;
}

/**
 * 「我」的身份（D-035）：TA 眼中的用户。
 * 默认一份（store.me，onboarding 时建立），可为单个角色定制一份（store.meByCharacter）。
 * 除 nickname 外全部可选；没填的字段不进 prompt。
 */
export interface UserProfile {
  /** 头像（本机图片 URI，可空） */
  avatarUri?: string;
  /** 昵称（必填）：角色看到的名字 */
  nickname: string;
  /** 性别；unspecified/缺省 = 不指定 */
  gender?: 'unspecified' | 'female' | 'male' | 'nonbinary';
  /** 称呼 / 代词（自由文本，可不填） */
  pronoun?: string;
  /** 职业：角色必须稳定记住 */
  occupation?: string;
  /** 她的生日 MM-DD（D-088：建立身份时填，进日历关系层与亲密 prompt；缔结时不再问） */
  birthday?: string;
  /** 情感取向（如「喜欢女生」） */
  orientation?: string;
  /** 个性签名：一句现在的状态 */
  signature?: string;
  /** 背景：成长背景、家庭或当前生活背景等稳定事实 */
  background?: string;
  /** 关于我：身份、经历、性格、兴趣，以及希望角色记住的事实 */
  about?: string;
  /** 我的边界：不希望角色替你决定、猜测或触碰的内容 */
  boundaries?: string;
}

export type MessageFrom = 'him' | 'me' | 'system';
export type MessageKind = 'text' | 'voice' | 'system' | 'image' | 'card';

/** 「+」面板发出的卡片消息（D-081/D-084）：外出邀请 / 红包 / 位置 / 想看手机 */
export interface ChatCard {
  /** 卡片种类（core/cards 注册表；新种类在 features/ 里注册时把名字加进这个联合，D-193 封闭） */
  type: 'invite' | 'redpacket' | 'location' | 'phoneRequest' | 'delivery' | 'share' | 'note';
  title: string;
  subtitle?: string;
  /** 红包金额（试装游戏币） */
  amount?: number;
  /** 外出邀请对应的地点 */
  placeId?: string;
  /** 红包：TA 拆了（D-084：由 TA 自己决定，回复里带 [拆红包] 标记） */
  claimed?: boolean;
  /** 红包：TA 这轮没拆 */
  declined?: boolean;
  /** 位置：真实坐标（D-084，卡片里带一小块地图） */
  lat?: number;
  lon?: number;
  /** TA 发来的（D-128 红包 / 外卖）：她点开红包才入账 */
  fromHim?: boolean;
  /** TA 发来的卡片记下自己在哪，好让卡片上的按钮改到它 */
  msgId?: string;
  bondId?: string;
  /** 外卖：骑手几点送到 */
  arriveAt?: number;
  /** 外卖（D-129）：对应 store.orders 里的那一单 */
  orderId?: string;
}

/** 外卖订单（D-129，store.orders）：她点的（给自己 / 给 TA）与 TA 给她点的都在这 */
export interface OrderItem {
  /** 中文名（菜单键，界面 t()；TA 自由写的就是原文） */
  name: string;
  qty: number;
  price: number;
}
export interface Order {
  id: string;
  at: number;
  /** 谁点的 */
  from: 'me' | 'him';
  /** 给 TA 点的 / TA 点的：那段羁绊；给自己点的为空 */
  bondId?: string;
  storeId?: string;
  items: OrderItem[];
  total: number;
  note?: string;
  /** 送达时刻：状态按 at → arriveAt 推 */
  arriveAt: number;
  /** 送到后 TA 已报到（D-135，一单一次） */
  reacted?: boolean;
}

export interface ChatMessage {
  id: string;
  from: MessageFrom;
  kind: MessageKind;
  text: string;
  at: number;
  /** kind === 'image' 时的本地图片 URI（已下载到本机） */
  imageUri?: string;
  /** 拍立得（D-056）：生成的照片以拍立得框居中呈现（非对话气泡）；text 作相纸下方手写字 */
  polaroid?: boolean;
  /**
   * 他在这条消息里「说」的话但不上屏（初见甩图：台词画在气泡里、不发文字）。
   * 只供对话引擎的上下文与记忆提取使用，保证他记得自己说过什么（D-016）。
   */
  spoken?: string;
  /** 已撤回（LINE 规则：双方可见占位「XX撤回了一条消息」，内容清空；D-030） */
  recalled?: boolean;
  /** 引用回复（LINE 规则：气泡上方带被引消息摘要；D-030） */
  replyTo?: { from: MessageFrom; text: string };
  /** 用户语音消息的本机音频（expo-audio 录制；D-030） */
  audioUri?: string;
  durationMs?: number;
  /** 她的语音经识别得到的文字（D-073）：进模型上下文，气泡下方小字回显 */
  transcript?: string;
  /** 她发的照片经视觉模型得到的客观描述（D-073）：只进模型上下文，不上屏 */
  caption?: string;
  /** 多模态处理状态（D-073）：pending 识别/看图中；failed 失败（原因在随后的系统消息里）；空 = 完成或不适用 */
  mediaStatus?: 'pending' | 'failed';
  /** 她这条 TA 没回上（D-169）：值 = 原因（开发者看），气泡下露「没送到 · 重发」；重发或回上后清掉 */
  failed?: string;
  /** 通话里说的话（D-077）：电话转写进会话，TA 记得电话里说过什么；气泡带小听筒标记 */
  viaCall?: boolean;
  /** TA 主动找她的那条（D-153）：主动消息生成时避开最近几条的话题与开头 */
  reach?: boolean;
  /** kind === 'card' 时的卡片内容（D-081） */
  card?: ChatCard;
  /** 系统消息的语气（D-100）：hint = 白底 accent 字的轻提示（如 LV1 的「+」面板预告），默认是墨色系统条 */
  tone?: 'hint';
  /** 外出里是谁说的（D-254）：在场的角色 id，或 'narrator' = 旁白（环境、工作人员）；不写 = 会话那位 TA */
  speaker?: string;
  /** 纸条（D-254）：安静的地方传过去 / 递回来的纸条 */
  note?: boolean;
  /** 说话人的名字（D-254，进模型上下文时做前缀用） */
  speakerName?: string;
  /** 多人场里她这句是对谁说的（D-255）：角色 id（界面标「@名字」）与模型认得的名字；不写 = 对大家 */
  toId?: string;
  toName?: string;
}

/** 广场搭话记录：不入消息 tab，会过期（免费层商业承重墙） */
export interface SquareChat {
  characterId: string;
  messages: ChatMessage[];
  startedAt: number;
  lastActiveAt: number;
  /** 他已开口要联系方式 */
  adoptionOffered: boolean;
  /** 用户在本条记录里发过的消息数 */
  userTurns: number;
  /** 好奇值 0-100（D-029 / D-157，界面只写「好奇」）：满了 = 缔结，TA 主动交换联系方式 */
  heart: number;
  /** 广场偶遇的记录（D-110）：TA 记得在哪见过她、聊了什么；进初识 / 广场 prompt，也在 TA 的资料页里显示 */
  encounters?: Encounter[];
  /** 上一句让 TA 心动了多少（D-126，模型判 0–15；心动条上露出 +n） */
  lastHeartGain?: number;
}

/** 一次广场偶遇（D-110） */
export interface Encounter {
  at: number;
  placeName: string;
  /** 现场最后几句的摘录 */
  summary: string;
}

/**
 * 羁绊记忆库（个体层「记忆」，只在付费的羁绊层存在，广场层没有——商业承重墙）。
 * mem0 式两层：facts = 关于她/关于你们的长期事实条目；summary = 滑出上下文窗口的更早相处的滚动摘要（D-016）。
 */
export interface BondMemory {
  /** 长期事实（她的名字/喜好/生活/重要事件、你们之间的约定与共同经历），每条一句话 */
  facts: string[];
  /** 已滑出对话窗口的更早相处的滚动摘要 */
  summary: string;
  /** messages 里已被折进 summary 的条数（前缀长度） */
  summarizedUpTo: number;
  /** messages 里已做过事实提取的条数（前缀长度） */
  factsUpTo: number;
  updatedAt: number;
  /** 事件簿每条的检索词（D-273）：键 = facts 里那条的原文，值 = 她换个说法提起时会用的几个词；只用来捞，不进 prompt */
  keys?: Record<string, string>;
}

/** 外出多人场里的一个人（D-254）：给主持人看的那份 */
export interface SceneMember {
  characterId: string;
  /** 场上叫他的名字（缔结过的用她起的名字） */
  name: string;
  identity: string;
  persona: string;
  /** 恋爱类型的一句（有就给） */
  style?: string;
  /** 认识她：她是他的什么人 + 他叫她什么 + 记得的几件事；不认识 = 空 */
  knows?: { stage: string; nickname: string; memory: string[] };
}

/** TA 察觉她翻过手机（D-242）：她看了哪些（looked 见 lib/his-phone.ts lookedLabel）、什么时候说出口 */
export interface PhoneNotice {
  looked: string[];
  dueAt: number;
}

/** 羁绊：领养后的独立关系实例（个体层状态机） */
export interface Bond {
  id: string;
  characterId: string;
  /** 用户给他起的名字（默认沿用角色名） */
  name: string;
  /** 他对用户的称呼 */
  nickname: string;
  /** 用户生日 MM-DD（D-088 起为缔结时从她的身份抄下的快照；读取以身份为准，这里只作旧存档回落） */
  birthday?: string;
  createdAt: number;
  /** 羁绊值（XP，D-029）：等级与阶段名由 lib/bond.ts 的成长曲线推导 */
  affinity: number;
  messages: ChatMessage[];
  /** 未读计数（心跳/自创打招呼累积，进入会话清零） */
  unread: number;
  /** 记忆库：他记得关于她的事 + 更早相处的摘要（D-016）；缔结即建空库（D-193，旧存档 v12 补） */
  memory: BondMemory;
  /** TA 的手机密码（D-082）：随机四位，第一次需要时生成并记在这里（store.ensurePhoneCode） */
  phoneCode?: string;
  /** 查手机（D-082）：她已经拿到密码（聊天里 TA 答应了，或她猜对了）；之后随时能看 */
  phoneUnlocked?: boolean;
  /** 密码是她自己猜开的（D-242）：TA 没给过，在 TA 察觉之前 TA 以为手机还锁着 */
  phoneGuessed?: boolean;
  /** 她上一次合上 TA 手机的时刻（D-242）：之后新写的记事本 / 新聊的 / 新拍的算「新」，桌面图块带角标 */
  phoneSeenAt?: number;
  /** TA 察觉到她翻过手机、还没说出口的那一次（D-242）：到点 TA 发消息，发完清掉 */
  phoneNotice?: PhoneNotice;
  /** TA 上一次察觉她翻手机的时刻（D-242）：24 小时内不再察觉，免得每次都被抓 */
  phoneCaught?: number;
  /** TA 通讯录里给她存的名字（D-242）：每到一个新的羁绊等级由 TA 重写一次；没写成用她的昵称 */
  herContact?: { name: string; level: number };
  /** TA 的记事本（D-085）：lib/his-notes.ts 按 MBTI 频率写，最多 30 条（store HIS_NOTES_MAX） */
  notes: HisNote[];
  /** 缔结那一刻的角色快照（D-116）：设定、台词、世界都定格在这里；之后角色库里怎么改（自己改 / 创作者改）都不动这段关系。旧存档没有的按 id 取现行 */
  character?: Character;
  /** TA 自己的作息（D-119）：TA 日历里自己的安排（上班 / 和朋友的约 / 家里的事……），按周补写；进【你的日程】 */
  hisEvents: HisEvent[];
  /** TA 身边的人（D-110）：第一次查手机时生成一次，之后前后一致；进记事本 / 发帖 / 亲密 prompt，X 里会来互动。空 = 还没生成 */
  circle: CirclePerson[];
  /** TA 和身边的人的近期聊天（D-110，查手机里的 Message）：personId → 对话；D-124 起隔段时间续写、每人最多留 40 句 */
  circleChats: Record<string, CircleLine[]>;
  /** 圈子是通用回落（D-124）：模型当时没写成；下次查手机再试一次，写成就换掉 */
  circleFallback?: boolean;
  /* ── 亲密度数值体系（D-126，lib/bond.ts） ── */
  /** 当天的 XP 记账：日期 / 合计 / 各来源次数（4:00 起算，日期变了就清） */
  xpToday?: XpToday;
  /** 温度上次结算值与时刻（此刻的值按天线性掉，warmthNow） */
  warmth: number;
  warmthAt: number;
  /** TA 上一条主动消息落进会话的时刻；她 24h 内回话 = 「回复 TA 主动」来源 */
  lastReachAt?: number;
  /** 她已经回过 lastReachAt 那条了 */
  reachRepliedAt?: number;
  /** 温度从 0 回来的时刻：一小时内 TA 的口吻按「久别」 */
  coldReturnAt?: number;
  /** 老存档迁移记下的等级下限（等级只升不降） */
  legacyLevel?: number;
  /** 会话里已经宣布过的等级（升级系统条只出一次；天数到了也在下一次记账时补出） */
  levelShown?: number;
  /** 推送召回（温度到 0 之后第 7 / 14 / 30 天各一条，lib/recall.ts） */
  recall?: RecallState;
  /** TA 的钱包（D-128） */
  wallet?: HisWallet;
  /** TA 主动的额外动作（D-130）上一次触发时 TA 已说了几条（10 条冷却，lib/extras.ts） */
  extraFired?: { count: number; at: number };
  /** 「TA 发语音」开关（D-210）：没动过 = 订阅开、Free 关（lib/traffic voiceRepliesOn） */
  voiceReplies?: boolean;
}

/** 零钱账本（D-128 / D-138）：她的钱包与 TA 的钱包共用；wheel = 幸运签的转盘（净额一笔） */
export type LedgerKind = 'fortune' | 'wheel' | 'redpacket' | 'delivery' | 'salary' | 'refund' | 'tip';
export interface LedgerEntry {
  id: string;
  at: number;
  /** 正入负出 */
  amount: number;
  kind: LedgerKind;
  note: string;
  bondId?: string;
}

/** 她的钱包（store.wallet） */
export interface Wallet {
  balance: number;
  ledger: LedgerEntry[];
}

/** TA 的钱包（Bond.wallet）：缔结 2000 Coin 起，周薪按人设估一次、每周到账 */
export interface HisWallet {
  balance: number;
  ledger: LedgerEntry[];
  /** 每周到账多少；没估过为空（lib/wallet.ts ensureSalary） */
  weekly?: number;
  /** 钱从哪来（一句话，进 prompt） */
  job?: string;
  /** 上次发薪时刻（缔结时起算） */
  lastSalaryAt?: number;
  /** 今天给她送过几次（每天每种最多一次） */
  gifts?: { day: string; redpacket: number; delivery: number };
}

/** 日签（store.fortune，幸运签 App 的第一页）：今天抽过的那一签 */
export interface DailyFortune {
  day: string;
  luck: 'great' | 'good' | 'fair' | 'small' | 'last';
  amount: number;
  /** 签文（中文键，显示时 t()） */
  text: string;
}

/** 流量流水（D-134）：每一笔用量折了多少 RB（字段名沿用 mb，D-219） */
export interface TrafficEntry {
  id: string;
  at: number;
  kind: 'reply' | 'task' | 'image' | 'tts' | 'asr' | 'vision';
  provider: string;
  mb: number;
  /** 聊天 / 生图的 token 数（有就记） */
  tokens?: number;
  estimated?: boolean;
}

/** 推送召回的状态（D-126） */
export interface RecallState {
  /** 按哪一次「到 0」排的（温度重算就作废） */
  zeroAt: number;
  /** 三条：到点时刻、写好的话、本地通知 id、是否已落进会话 */
  items: { due: number; texts: string[]; notifId?: string; landed?: boolean }[];
}

/** TA 身边的一个人（D-110）：朋友 / 家人 / 同事——不是角色，不能聊，只在 TA 的世界里出现 */
export interface CirclePerson {
  id: string;
  name: string;
  /** 关系：妈妈 / 发小 / 同事 / 室友…… */
  relation: string;
  /** 一句话：TA 眼里这个人是什么样 */
  note?: string;
}

/** TA 和身边的人的一句聊天（D-110） */
export interface CircleLine {
  from: 'him' | 'them';
  text: string;
  at: number;
}

export interface PostComment {
  id: string;
  /** me = 她；him = 发帖的 TA；other = 别人（TA 身边的人，或另一位缔结的 TA，D-110） */
  from: 'me' | 'him' | 'other';
  text: string;
  at: number;
  /** from === 'other' 时的名字 */
  name?: string;
  /** from === 'other' 且是另一位缔结的 TA 时：那位的角色 id（头像用立绘） */
  characterId?: string;
  /** 她回复的是谁（D-252，她自己的帖子底下点了某位 TA 的评论回复） */
  to?: string;
}

/** 动态帖：广场公开帖为静态种子，领养后帖在领养时物化 */
export interface Post {
  id: string;
  characterId: string;
  /** 关联羁绊（领养后帖），广场公开帖为空 */
  bondId?: string;
  text: string;
  at: number;
  likes: number;
  liked: boolean;
  comments: PostComment[];
  /** 别人的互动已生成过（D-110：TA 身边的人与其他 TA 的评论，每帖一次） */
  reacted?: boolean;
  /** 她自己发的（D-252）：characterId 为空，评论全是 TA 们（from = other + characterId），1 小时内陆续出现 */
  mine?: boolean;
  /** TA 帖子的配图（D-252）：TA 随手拍的，先「冲洗中」再回填；没洗出来就只剩文字 */
  imageUri?: string;
  imageStatus?: 'pending' | 'failed';
  /** 她点赞的时刻（D-252）：TA 在聊天里可能提一句 */
  likedAt?: number;
}

/** 日历用户层日程（D-020/D-021；关系层与世界层运行时推导，不入库） */
export interface CalendarEvent {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  /** 哪些羁绊知道这条日程（D-113）：她让 TA 看手机时 TA 读到的；没看过的 TA 不知道、也不会来关心 */
  knownBy?: string[];
  /** 心跳三段式投递标记（lib/heartbeat.ts）：只投给知道的 TA */
  caredBefore?: boolean;
  caredDay?: boolean;
  caredAfter?: boolean;
}

/* ── 外出（D-038）：把相处从手机屏幕里拿出来——两个人真的在同一个空间 ── */

/** 外出约定：和某个 TA 约好去某个地点；进入该地点即赴约（消耗掉这条约定） */
export interface OutingPlan {
  id: string;
  characterId: string;
  placeId: string;
  createdAt: number;
  /**
   * 约定的时间（D-079）：有时间的约定只在赴约窗口（前 2 小时 ～ 后 3 小时，lib/appointments.ts）内算赴约，
   * 过了窗口没去 = 爽约；没有时间 = 随时有效（外出页手动约的）
   */
  at?: number;
  /** 来源：manual = 外出页「约 TA」；chat = 从 Message 对话里识别出来的（D-079） */
  source?: 'manual' | 'chat';
}

/** 外出场景会话：同一时间只有一场（store.outingSession）；结束后在羁绊会话留一条系统记录 */
export interface OutingSession {
  id: string;
  placeId: string;
  characterId: string;
  /**
   * date = 赴约（事先有约定）；encounter = 偶遇（通讯录里的人恰好也在）；
   * stranger = 广场偶遇陌生人（D-040：还没配对的角色）
   */
  kind: 'date' | 'encounter' | 'stranger' | 'group';
  /** 在场的人（D-254）：多人场是几位一起；单人场只有 characterId 那一位。第一位 = characterId */
  cast?: string[];
  /** 安静的地方被工作人员制止了几次（D-254）：三次请出去 */
  strikes?: number;
  /** 被请出去了 / 打烊被赶出去了（D-254）：这一场到此为止，只能离开 */
  ended?: boolean;
  messages: ChatMessage[];
  startedAt: number;
  /** 最近一次有人说话的时间（D-079）：一小时没说话再进来才刷新成新的一场 */
  lastActiveAt?: number;
  /** 赴约的约定时间（D-079）；TA 据此知道她准时 / 早到 / 迟到 */
  planAt?: number;
  /** 她相对约定时间晚到的分钟数（负数 = 早到） */
  lateMinutes?: number;
}

/** 她的记事本（D-085）：随时写；私密，只有她让 TA 看手机时 TA 才看得到 */
export interface Note {
  id: string;
  text: string;
  at: number;
  updatedAt: number;
  /** 上了锁（D-253）：她让 TA 看手机时这条不给看 */
  locked?: boolean;
  /** 哪些 TA 看过（D-253）：看手机时读到的、她单独给看的；同一位只留最近一次 */
  readBy?: { bondId: string; name: string; at: number }[];
  /** 写下时的天气（D-253）：天气条件的中文原文键（界面用 t() 显示） */
  weather?: string;
}

/** TA 日历里自己的一条安排（D-119） */
export interface HisEvent {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm，可空 = 只写在某一天 */
  time?: string;
  title: string;
}

/** TA 记事本里的一条心事（D-085）：按 MBTI 频率由引擎写，她查手机时看得到 */
export interface HisNote {
  id: string;
  text: string;
  at: number;
}

/** 相册里的一张拍立得（D-079）：外出拍的照片按下快门就是资产，不再并入羁绊会话 */
/** 桌面壁纸（D-258）：照片（手机里选的 / App 里的拍立得与 TA 发来的照片，本机路径）或某位 TA 的立绘（跟着立绘走）；null = 主题自带的纸 */
export type WallpaperPick = { kind: 'photo'; uri: string } | { kind: 'portrait'; characterId: string };

export interface AlbumShot {
  id: string;
  uri: string;
  at: number;
  characterId: string;
  /** 拍立得手写字 */
  caption?: string;
  placeId?: string;
  /** 合影（D-242：高等级时 TA 拿它当手机壁纸）；旧存档没有这个字段 */
  together?: boolean;
}

/** 对话引擎：Claude 或百度千帆（脚本引擎 mock 已删，D-069；选择走工程配置 EXPO_PUBLIC_AI_ENGINE） */
export type EngineId = 'anthropic' | 'qianfan';

export interface EngineContext {
  character: Character;
  /** square 初识 / bonded 亲密 / outing 外出（亲身互动故事模式，D-038）/ call 通话（亲密背景 + 电话口吻，D-077）/ post X 回帖（亲密背景 + 回帖写法，D-178）/ scene 外出多人场（旁白 + 在场的几个人一起，D-254） */
  mode: 'square' | 'bonded' | 'outing' | 'call' | 'post' | 'scene';
  /** bonded/outing 模式下的关系信息（含记忆库、缔结时间，注入系统 prompt） */
  bond?: Pick<
    Bond,
    | 'name'
    | 'nickname'
    | 'affinity'
    | 'birthday'
    | 'memory'
    | 'createdAt'
    | 'phoneCode'
    | 'phoneUnlocked'
    | 'phoneGuessed'
    | 'phoneCaught'
    | 'circle'
    | 'hisEvents'
    | 'notes'
    | 'legacyLevel'
    | 'warmth'
    | 'warmthAt'
    | 'coldReturnAt'
    | 'wallet'
    | 'extraFired'
  >;
  /** TA 自己最近发过的帖（D-158）：与 bond.notes 一起进【你最近的日子】（羁绊层对话 / 外出熟人） */
  hisPosts?: Pick<Post, 'text' | 'at'>[];
  /** 广场偶遇的记录（D-110）：初识 / 广场模式注入——TA 记得见过她 */
  encounters?: Encounter[];
  /** 「我」的身份（D-035）：注入系统 prompt，TA 借此认识她 */
  me?: UserProfile;
  /** outing 模式的场景信息（D-038/D-040） */
  outing?: {
    placeName: string;
    /** 地点的场景设定（content/places.ts） */
    scene: string;
    kind: 'date' | 'encounter' | 'stranger' | 'group';
    /** 今天的天气一句话（lib/weather.ts），进场景氛围 */
    weatherLine?: string;
    /** 这里的规矩（D-254）：duo / group / quiet / cinema；约会按 duo */
    rule?: 'duo' | 'group' | 'quiet' | 'cinema';
    /** 旁白替谁说话（工作人员） */
    npc?: string;
    /** 安静的地方被制止了几次 */
    strikes?: number;
    /** 进来多少分钟了（电影院推进剧情用） */
    minutesIn?: number;
    /** 赴约的约定（D-079）：约的什么时候、她晚到了几分钟（负数 = 早到）——TA 据此反应 */
    appointment?: { atLabel: string; lateMinutes: number };
  };
  /** post 模式（D-178）：她评论的那条帖子与评论线 */
  /** X 回帖（D-178）；mine = 她自己的帖子、TA 是在她帖子底下被她回复（D-252） */
  post?: { text: string; mine?: boolean; comments: { from: 'me' | 'him' | 'other'; text: string; name?: string }[] };
  /** 她最近在 X 上和 TA 的来往（D-252）：点赞 / 评论 TA 的帖、她发的帖 TA 回了什么；进亲密聊天，TA 可以自然提一句 */
  xActivity?: string[];
  /** 外出多人场（D-254）：在场的每个人（character = 第一位，只作兜底） */
  cast?: SceneMember[];
  history: ChatMessage[];
  userText: string;
  /**
   * userText 是由哪几段并成的（D-277）：她连发的每条一段、卡片的舞台提示一段。回合管线填；
   * 没填的（直接调引擎的地方）整段当一段，是不是舞台提示按写法猜。
   */
  userParts?: UserPart[];
}

/** 这一轮送进去的一段字：stage = 舞台提示（卡片、TA 主动、爽约后说一句……），不是她打的字 */
export interface UserPart {
  text: string;
  stage?: boolean;
}

export interface EngineReply {
  /** 他的回复，可多条气泡 */
  texts: string[];
  /** 命中情绪暗面路由（系统层，绕过角色扮演） */
  darkSide?: boolean;
  /**
   * 回复暗号（D-082 [解锁手机] / D-084 [拆红包] ……）：已从 texts 里剥掉，按 core/markers 注册的 key 置位；
   * 回合管线据此调用各暗号的 apply 落状态（D-086）
   */
  flags?: Record<string, boolean>;
  /** 带数值的暗号（D-126 [心动 n]）：按 key 存捕获到的文本 */
  values?: Record<string, string>;
}
