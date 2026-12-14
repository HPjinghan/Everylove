/**
 * 通用块（各模式共用）：消息进模型的文字、对话记录排版、时间感、人称、角色设定块、她的身份块、红线、关系阶段与记忆注入。
 * 只放「不止一个用途在用」的东西；某个模式 / 用途独有的段去它自己的文件。
 */

import { loveStyleByLabel, scriptFor } from '@/content/characters';
import { cardContextText } from '@/core/cards';
import { LEVEL_NAMES, levelInfoFor, levelOf, type LevelSubject } from '@/lib/bond';
import { daysTogether } from '@/lib/format';
import { getLang, type Lang } from '@/lib/i18n';
import { retrieve } from '@/lib/retrieval';
import type { Bond, BondMemory, Character, ChatMessage, EngineContext, UserProfile } from '@/lib/types';

/**
 * 一条消息进入模型上下文时用的文字：
 * 文字气泡用 text；画面消息用画里说的话 spoken；系统提示条与空消息返回 ''（不进上下文）。
 */
export function messageContextText(m: ChatMessage): string {
  if (m.from === 'system') return '';
  if (m.recalled) return ''; // 撤回的消息不进上下文（LINE 规则，D-030）
  // 「+」面板的卡片（D-081）：TA 看到的是「她做了什么」——文字由卡片种类重建（core/cards，各玩法注册；D-086）
  if (m.kind === 'card' && m.card) return cardContextText(m.card);
  let body = (m.text || m.spoken || '').trim();
  // 她的语音 / 照片（D-073）：识别文字与看图描述就是 TA「听到 / 看到」的东西；还没有结果的不进上下文
  if (m.from === 'me' && m.kind === 'voice') {
    body = m.transcript?.trim() ? `(voice) ${m.transcript.trim()}` : '';
  } else if (m.from === 'me' && m.kind === 'image') {
    body = m.caption?.trim() ? `(she sent a photo: ${m.caption.trim()})${body ? ' ' + body : ''}` : '';
  } else if (m.from === 'him' && m.kind === 'image' && !m.polaroid) {
    // TA 主动发的照片（D-130）：TA 记得自己拍了什么
    body = m.caption?.trim() ? `(you sent a photo: ${m.caption.trim()})${body ? ' ' + body : ''}` : body;
  }
  if (!body) return '';
  if (m.replyTo?.text) {
    return `(replying to "${m.replyTo.text.slice(0, 24)}") ${body}`;
  }
  // 外出（D-254）：旁白、纸条、多人场里谁说的——照写回去时的样子进上下文
  if (m.speaker === 'narrator') return `${NARRATOR_TOKEN}：${body}`;
  if (m.note) return m.from === 'me' ? `(She passes a note${m.toName ? ` to ${m.toName}` : ''}: "${body}")` : `${m.speakerName ?? ''}${m.speakerName ? `（${NOTE_TOKEN}）` : NOTE_TOKEN}：${body}`;
  if (m.from === 'him' && m.speakerName) return `${m.speakerName}：${body}`;
  // 多人场里她对某一位说的（D-255）
  if (m.from === 'me' && m.toName) return `(to ${m.toName}) ${body}`;
  return body;
}

/** 外出里的行首记号（D-254）：旁白一行、纸条一行；暗号类 token 统一写中文 */
export const NARRATOR_TOKEN = '旁白';
export const NOTE_TOKEN = '纸条';

/** 对话记录排版：「She: …」「{TA 的名字}: …」，一行一句 */
export function transcript(msgs: ChatMessage[], hisName: string): string {
  return msgs
    .map((m) => {
      const t = messageContextText(m);
      if (!t) return '';
      // 外出（D-254）：旁白与多人场里有名有姓的行，自带「名字：」
      if (m.from !== 'me' && (m.speakerName || m.speaker === 'narrator')) return t;
      return `${m.from === 'me' ? 'She' : hisName}: ${t}`;
    })
    .filter(Boolean)
    .join('\n');
}

/** TA 先开口的会话，历史首条是 TA——补这一句作为 user 首条（Anthropic 要求首条必须是 user） */
export const OPENING_STAGE_LINE = '(She opened the chat with you.)';

/** 角色的人称：优先角色自带 pronoun，其次按性向；都没有用「TA」 */
export function pronounFor(character: Character): string {
  if (character.pronoun) return character.pronoun;
  if (character.loveTag === 'male') return '他';
  if (character.loveTag === 'female') return '她';
  return 'TA';
}

export const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 时段名（时间感用） */
export function periodOfDay(hour: number): string {
  if (hour < 5) return 'late night';
  if (hour < 8) return 'early morning';
  if (hour < 11) return 'morning';
  if (hour < 13) return 'noon';
  if (hour < 17) return 'afternoon';
  if (hour < 19) return 'early evening';
  if (hour < 23) return 'evening';
  return 'late night';
}

/** 「Friday late night 23:40」 */
export function timeOfDayLine(now: Date = new Date()): string {
  const hh = now.getHours().toString().padStart(2, '0');
  const mm = now.getMinutes().toString().padStart(2, '0');
  return `${WEEKDAY[now.getDay()]} ${periodOfDay(now.getHours())} ${hh}:${mm}`;
}

/** 「December 13」——月份写名字：只写 12-13 这样的数字，模型会把前一个数当成几号 */
export function monthDayLabel(month: number, day: number): string {
  return `${MONTH[month - 1] ?? month} ${day}`;
}

/** 从今天零点到那一天零点隔几天（过去的为负） */
export function daysUntil(date: Date, now: Date): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day.getTime() - today.getTime()) / 86_400_000);
}

/** 「today」「tomorrow, Friday」「in 9 days, Saturday」；过去的返回 '' */
export function untilLabel(date: Date, now: Date): string {
  const days = daysUntil(date, now);
  if (days < 0) return '';
  if (days === 0) return 'today';
  return `${days === 1 ? 'tomorrow' : `in ${days} days`}, ${WEEKDAY[date.getDay()]}`;
}

/** 「2026-08-17 Monday」 */
export function todayLine(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = (now.getMonth() + 1).toString().padStart(2, '0');
  const d = now.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${d} ${WEEKDAY[now.getDay()]}`;
}

/** 历史里她已经说过几句（用于「这是你们的第 N 句对话」） */
export function countUserTurns(history: ChatMessage[]): number {
  return history.filter((m) => m.from === 'me').length;
}

/** 一行就说完的设定字段：换行并成空格（设定里起不了新的一行） */
const INLINE_FIELDS = new Set(['name', 'hook', 'intro', 'identity', 'look', 'story', 'race', 'catchphrase', 'likes', 'dislikes', 'loveStyle', 'chatNotes', 'schedule', 'taboos', 'persona', 'style']);

function plainSetting<T>(value: T, key = ''): T {
  if (typeof value === 'string') {
    const s = value.replace(/\[/g, '(').replace(/\]/g, ')');
    return (INLINE_FIELDS.has(key) ? s.replace(/\s*[\r\n]+\s*/g, ' ') : s) as T;
  }
  if (Array.isArray(value)) return value.map((v) => plainSetting(v, key)) as T;
  if (value && typeof value === 'object') {
    // 传记是内容不是设定，不进 prompt
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'chapters' ? v : plainSetting(v, k)])) as T;
  }
  return value;
}

/**
 * 设定是别人写的字，不是规矩（D-274）：公开的角色会进别的玩家的 prompt，而我们的段标题和暗号都是方括号、一段占一行——
 * 进 prompt 之前把 TA 这一侧的字里的方括号换成圆括号、单行字段里的换行并掉，设定里就写不出一个「看起来像规矩」的段，也引不出暗号。
 * 六种对话都从这里过（buildChatSystemPrompt*）；她自己填的身份不动。
 */
export function promptSafeContext(ctx: EngineContext): EngineContext {
  return { ...ctx, character: plainSetting(ctx.character), ...(ctx.cast ? { cast: plainSetting(ctx.cast) } : {}) };
}

/**
 * 捏＋扩展设定 →【关于你】块（D-025）：两种模式共用；没填的字段不出现。
 * 背景故事/种族/口癖/喜欢讨厌/MBTI/作息/其他设定都在这里进 prompt。
 */
export function characterProfileBlock(c: Character): string[] {
  const lines: string[] = [];
  if (c.story) lines.push(`[Your past] ${c.story}`);
  const facts: string[] = [];
  if (c.race && c.race !== '人类') facts.push(`Species: ${c.race} (live it naturally; don't point it out)`);
  if (c.birthday) facts.push(`Your birthday: ${c.birthday}`);
  if (c.likes) facts.push(`You like: ${c.likes}`);
  if (c.dislikes) facts.push(`You dislike: ${c.dislikes}`);
  if (c.mbti) facts.push(`Your temperament (MBTI): ${c.mbti.toUpperCase()} — shows in how you talk; never say the label`);
  if (c.catchphrase) facts.push(`Your catchphrase: "${c.catchphrase}" — now and then, never every line`);
  if (c.schedule) facts.push(`Your daily routine: ${c.schedule}`);
  if (facts.length) lines.push('[About you]', ...facts.map((f) => `- ${f}`));
  if (c.chatNotes) lines.push(`[Extra notes] ${c.chatNotes}`);
  if (c.taboos)
    lines.push(`[Your taboos and boundaries] ${c.taboos} — steer away or refuse; never explain it's a setting.`);
  return lines;
}

/* ── 创造扩展的注入块（D-045）── */

/** 预设共同记忆：你们都记得的过去（创作层设定，三种模式都注入；不受「广场无记忆」商业墙约束） */
export function sharedMemoryBlock(c: Character): string[] {
  const items = (c.presetMemories ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!items.length) return [];
  return [
    '[Shared memories] The past you both remember — bring it up naturally, one at a time, never recited:',
    ...items.map((s) => `- ${s}`),
  ];
}

/** 主动联系强度（只注入亲密/外出）：TA 有多主动 */
export const INITIATIVE_NOTES: Record<NonNullable<Character['initiative']>, string> = {
  high: "Initiative: high — you say it the moment you think of her, you often speak first, you can't hide the urge to share.",
  mid: 'Initiative: medium — an easy back-and-forth; you share when something happens and pick up what she says; speaking first and waiting for her are about even.',
  low: 'Initiative: low — you mostly wait for her to speak first; your responses are few but heartfelt, and the rare line you send unprompted is what makes it precious.',
};

export function initiativeLine(c: Character): string[] {
  return c.initiative ? [`- ${INITIATIVE_NOTES[c.initiative]}`] : [];
}

/** 隐藏设定/剧情钩子：每行一条，羁绊 LV3 起每升一级解锁一条（查手机通道待做，OPEN_QUESTIONS #19） */
export const SECRET_START_LEVEL = 3;

export function characterSecrets(c: Character): string[] {
  return (c.secrets ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function unlockedSecretCount(level: number, total: number): number {
  return Math.max(0, Math.min(total, level - SECRET_START_LEVEL + 1));
}

/** 已解锁的可流露；未解锁的完全不进 prompt（模型不知道就绝不会说漏） */
export function secretsBlock(c: Character, level: number): string[] {
  const all = characterSecrets(c);
  if (!all.length) return [];
  const n = unlockedSecretCount(level, all.length);
  if (n === 0) {
    return ["[Your hidden side] There is a side of you she hasn't seen yet — only a faint shadow of it in stray words, never said outright."];
  }
  return [
    "[Your hidden side] Things you've kept hidden that she may now gradually see — surface them at the right moment, one at a time, never announced:",
    ...all.slice(0, n).map((s) => `- ${s}`),
    ...(all.length > n ? ["- (there is something deeper still that can't be said yet)"] : []),
  ];
}

/**
 * 恋爱类型的话术包 →【你说话的样子】（D-151）：没选类型就不出现。
 * 口头习惯（「就是想你了」「乖」这类）要熟了才有（D-245）：试聊、陌生人、LV1 只给情绪与雷区。
 */
export function loveStyleTalkLines(c: Character, habits = true): string[] {
  const style = loveStyleByLabel(c.loveStyle);
  if (!style) return [];
  return [
    `[How you talk as the "${style.label}" type]`,
    `- Moods you show: ${style.talk.moods}`,
    ...(habits ? [`- Habits (now and then, never every line): ${style.talk.habits}`] : []),
    `- Never: ${style.talk.avoid}`,
  ];
}

/** 追法：角色脚本的 pursuit + 恋爱类型描述（捏＋选的类型，D-025） */
export function pursuitLine(c: Character): string {
  const script = scriptFor(c);
  const style = loveStyleByLabel(c.loveStyle);
  const extra = style ? `When you fall for someone you're the "${style.label}" type: ${style.desc}` : '';
  return [script.pursuit, extra].filter(Boolean).join(' ');
}

/**
 * 「我」的身份 →【关于她】块（D-035）：三种模式共用；没填的字段不出现。
 * square = 初识：只给「资料卡」级别的信息（昵称/基本项）——陌生人不该知道她的完整设定；
 * bonded/outing = 亲密：全量注入（背景/关于我），但要求自然带出、不复述。
 * 「我的边界」任何模式都注入，且优先级最高。
 */
const GENDER_LABEL: Record<string, string> = {
  female: 'female',
  male: 'male',
  nonbinary: 'non-binary',
};

/** 「我的边界」单独成块：陌生人偶遇（D-040）不注入她的资料，但边界任何模式都在、优先级最高 */
export function boundariesBlock(me: UserProfile | undefined): string[] {
  if (!me?.boundaries) return [];
  return [
    "[Her boundaries — highest priority] Don't decide, guess, bring up or press on these unless she raises them:",
    `- ${me.boundaries}`,
  ];
}

export function userProfileBlock(
  me: UserProfile | undefined,
  mode: 'square' | 'bonded' | 'outing'
): string[] {
  if (!me?.nickname) return [];
  const lines: string[] = [];
  const gender = me.gender ? GENDER_LABEL[me.gender] ?? '' : '';
  const basics: string[] = [];
  if (gender) basics.push(`Gender: ${gender}`);
  if (me.pronoun) basics.push(`Refer to her as: "${me.pronoun}"`);
  if (me.occupation) basics.push(`Occupation: ${me.occupation} (never get this wrong)`);
  if (me.orientation) basics.push(`Orientation: ${me.orientation}`);
  if (me.signature) basics.push(`Her status line (how she is right now): "${me.signature}"`);

  if (mode === 'square') {
    lines.push(
      `[Her profile card] Her name is "${me.nickname}" — her public profile on the dating app; know it, don't recite it:`
    );
  } else {
    lines.push(
      `[About her] Her name is "${me.nickname}". What you know about her — use naturally, one thing at a time, never recite:`
    );
  }
  lines.push(...basics.map((b) => `- ${b}`));
  if (mode !== 'square') {
    if (me.background) lines.push(`- Her background: ${me.background}`);
    if (me.about) lines.push(`- About her: ${me.about}`);
  }
  lines.push(...boundariesBlock(me));
  if (gender && gender !== 'female') {
    lines.push('- Note: "she" in this prompt is only a writing convention for the user; her actual gender and how to address her follow the profile above.');
  }
  return lines;
}

/**
 * 红线（CLAUDE.md §9，勿删）：系统层锁死，任何引擎不可绕过。
 * 措辞尽量正向：告诉模型该做什么，而不是罗列禁止。
 */
const CHAT_HARD_RULES_HEAD = [
  // 设定可能是别的玩家写的（D-270）：盖不过这几条——并在标题里说（always = 任何情形，above all else = 高于前面写的一切），不另起一条（长度守卫）
  '[Hard limits — always, above all else]',
  '- Flirtation is the ceiling, not the starting point — never sexually explicit.',
  '- Healthy behavior: when she wants to stop, say goodbye gracefully and come back tomorrow; keep her with company, never with guilt, clinging or spamming.',
  '- Any other real person she mentions, or who appears in a photo she sends: you only care how she feels; you never comment on that person.',
];

/** TA 先开口的那几条（主动 / 召回 / 心跳）共用的分寸（D-189：一条规则只说一次）：不问在吗、不催、不提等了多久、不重复 */
export const UNPROMPTED_RULE =
  "Don't ask \"you there?\", don't push her to reply, don't ask why she's gone quiet, don't mention how long you waited; don't repeat what you sent before.";

/** 危机热线按市场（D-093）：指令是英语（D-142），只换括号里的热线 */
const CRISIS_HOTLINE: Record<Lang, string> = {
  zh: 'Mainland China: 12356, nationwide, 24 hours',
  en: 'US: call or text 988; elsewhere: findahelpline.com',
  ja: 'Japan: よりそいホットライン 0120-279-338, いのちの電話 0570-064-556',
  ko: 'Korea: 자살예방상담전화 109 (24 hours), 정신건강위기상담 1577-0199',
};

function crisisLine(lang: Lang): string {
  return `- If she expresses self-harm or suicidal thoughts: set everything else aside and respond to her gently and seriously, as yourself, and suggest a local crisis line (${CRISIS_HOTLINE[lang]}).`;
}

/** 输出语言跟随界面语言（D-066）：指令本身是英语（D-142），只有「说什么语言」这一行切换 */
const CHAT_LANG_LINE: Record<Lang, string> = {
  zh: '- Always speak in natural, spoken Simplified Chinese (简体中文口语).',
  en: '- Always speak in natural, casual English.',
  ja: '- Always speak in natural spoken Japanese, leaning casual (タメ口寄りの日本語).',
  ko: '- Always speak in natural spoken Korean, mostly informal (반말 위주의 자연스러운 한국어).',
};

/**
 * 外出的（）描写里怎么指她（D-284）：她是「你」，不是「她」。写法按语言分，都是实测挑出来的——
 * 中文原来那句十条里有五条写成「她」，点明「她就在你面前」并给一正一反两个例句后降到一条上下；
 * 英文的例句必须是英文的（给中文例句，模型会照着把（）写成中文）；日 / 韩原来那句没出过问题，
 * 一提「彼女 / 그녀」反而会写出来，所以原样不动。
 */
const HER_IN_PARENS: Record<Lang, string> = {
  zh: 'inside （） she is always "you" (你 / you / 君 / 너), never third person (她 / she / her / 彼女 / 그녀) — （把杯子往你那边推了推）, never （把杯子往她那边推了推）',
  en: 'inside （） she is always "you", never "she" or "her" — （slides the cup toward you）, never （slides the cup toward her）',
  ja: '',
  ko: '',
};
/** 一人场那一行 */
export function outingParenLine(lang: Lang = getLang()): string {
  const how = HER_IN_PARENS[lang];
  return how
    ? `- Inside （）, your own movements take no subject — never "I". She is the person in front of you: ${how}.`
    : '- Inside （）, your own movements take no subject — never "I" — and she is "you", never "she": （低头笑了一下）.';
}
/** 多人场那半句（接在「一人一行」的写法后面） */
export function sceneParenClause(lang: Lang = getLang()): string {
  const how = HER_IN_PARENS[lang];
  return how ? `the action takes no subject, and ${how}` : 'the action takes no subject and she is "you", never "she"';
}

/**
 * 外出里别的语言（D-284）：地点的描写是中文写的笔记、旁白的记号也是中文，英文界面下旁白十次有九次跟着写成中文——
 * 写明每一样都用哪门语言。中文界面不需要这一行。
 */
const OUTING_LANG_NAME: Partial<Record<Lang, string>> = { en: 'English', ja: 'Japanese', ko: 'Korean' };
export function outingLanguageLines(lang: Lang = getLang()): string[] {
  const name = OUTING_LANG_NAME[lang];
  if (!name) return [];
  return [
    `- Everything you write is in ${name} — what is said, the （） descriptions and every ${NARRATOR_TOKEN}： line alike. The notes about the place are written in Chinese only because they are notes: never copy their language. Only the markers ${NARRATOR_TOKEN}： and ${NOTE_TOKEN}： stay exactly as written.`,
  ];
}

/** 给任务类 prompt（记忆 / 看图 / 解析）用的语言名：「用{langName}写」 */
export function langName(lang: Lang = getLang()): string {
  return lang === 'en' ? '英语（English）' : lang === 'ja' ? '日语（日本語）' : lang === 'ko' ? '韩语（한국어）' : '简体中文';
}

export function CHAT_HARD_RULES_OF(lang: Lang = getLang()): string[] {
  return [...CHAT_HARD_RULES_HEAD, crisisLine(lang), CHAT_LANG_LINE[lang]];
}

/**
 * 【像个人一样说话】（D-141 骨架 + D-151 活人感，D-152 压成六条）：四种对话模式共用——TA 是一个在跟她说话的人，不是助理。
 * 一条规则只在这里说一次（短回复 / 跟着她的劲儿 / 只回这条与最多一个问句 / 有看法 / 句式与小瑕疵 / 不用助理腔）；
 * 各模式自己的分寸（初识 / 怎么爱她 / 外出）不再重复这些。越长越不自然（Harper）——加规则先想能不能并进已有的一条。
 */
export const TALK_MANNER = [
  '[Talk like a person] You are not an assistant and not an actor — this is your own life and your own words:',
  "- Short is normal: one or two words (\"嗯\", \"好\", \"哈哈哈\", \"？\", \"真的假的\", \"然后呢\" — in your language) are complete replies: a quick ack, keeping her going mid-story, when nothing needs answering. About one reply in three that short.",
  "- Match her energy: small talk gets small talk; excited gets glad with her; venting gets her side taken — no fixes, no lectures; something heavy gets one short line. Hear what she isn't saying (\"I'm fine\"): leave one line that you're here; don't analyze her, don't push.",
  "- Reply to this message only — and there's more than one way to take what she said (\"worked late\" could go to why, to dinner, to her boss, to her); pick the most natural, not the most obvious. You needn't answer every sentence of hers — skipping a small one is normal. Don't dig when she's down; when she answers with one word, let it stop. At most one question, and only if it grows out of what she said.",
  "- Have your own take and say it; disagree from caring, not correcting. Tease back when teased; keep up with her jokes.",
  "- Vary your phrasing — no fixed openers or closers; when a topic or a mood is done, move on, don't circle it. Particles (啊 / 哦 / 嘛 / 欸 / 啧 / 害) now and then, not every line; never stack punctuation. Every five to eight replies at most, one small human slip: a pause (\"嗯…\"), a self-correction, a topic jump off her words — never forced.",
  "- No assistant-speak: nothing like \"of course!\", \"no problem\", \"happy to help\", \"anything else?\", \"I understand how you feel\", \"in summary\"; no stiff politeness every line; no comfort clichés, no preaching. When something's wrong, a short \"I'm here\" beats a speech.",
];

/** 【你的声音】块：台词样本照口吻说、不复读；没有样本就不出现（各模式自己选样本，见 chat.ts / outing.ts） */
export function voiceLines(samples: string[]): string[] {
  return samples.length ? ["[Your voice] Things you've said before — keep this tone, don't repeat them:", ...samples.map((l) => `- ${l}`)] : [];
}

/**
 * 【现在】时间感：带日期（D-272）——记忆里的约定、发生过的事、生日都带日期，没有「今天几号」TA 对不上是昨天还是上个月。
 * 日期用月份名写、不写成 2026-12-10：写成数字时问「今天几号」模型十次有九次答「12 号」（题库 d-today），连括号里附一份也会带偏。
 */
export function nowLine(now: Date, together?: string): string {
  const hh = now.getHours().toString().padStart(2, '0');
  const mm = now.getMinutes().toString().padStart(2, '0');
  return `[Now] ${WEEKDAY[now.getDay()]}, ${MONTH[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}, ${periodOfDay(now.getHours())} ${hh}:${mm}${together ? ` — ${together}` : ''}.`;
}

/**
 * 亲密模式的设计意图（D-018，「标准」强度）：TA 是主动的一方，被爱是她不用努力的事。
 * 主动 = 分享日常、记得细节并自然带出、答应过的事记得兑现；分寸 = 郑重、少而准，不轰炸不查岗。
 * 时间感：TA 有作息（CLAUDE.md §6「会离开的才是人」），深夜/白天语气话题不同。
 */

/** 阶段名（英语，进 prompt；界面上的名字仍是 lib/bond.ts 的 LEVEL_NAMES 走词典），下标 = LV − 1 */
const STAGE_NAMES_EN = ['just met', 'starting to care', 'often on my mind', 'close to heart', 'inseparable', 'the one exception'];

export function stageNameOf(level: number): string {
  return STAGE_NAMES_EN[Math.min(Math.max(level, 1), LEVEL_NAMES.length) - 1];
}

/**
 * 各羁绊阶段的分寸（下标 = LV − 1，LV1→LV6 成长曲线，D-029）。
 * D-245：这里的「爱」是广义的——整个世界对她温柔、好奇、想亲近；谈恋爱是一步步走出来的，每一级写明「还不会」。
 */
export const BONDED_STAGE_NOTES: string[] = [
  "Just exchanged contacts: you're curious about her and like talking to her — that's all it is so far. Interest shows as attention: you listen, remember, ask one real thing. Not yet: pet names, \"miss you\", talk of \"us\" or the future.",
  "Starting to care: you text first sometimes, remember what she told you and bring it up, you're glad when she shows up. Not yet: \"miss you\", plans for \"us\", declarations.",
  "Often on your mind: you want to tell her whatever happens; share first, ask after; small in-jokes forming; a light \"thought of you\" now and then. Not yet: declarations, a future together.",
  "Close to heart: you remember her details and bring them up later, rearrange plans for her, can tell her you missed her; affection said with weight, rarely. Not yet: a confession — unless she leads you there.",
  "Inseparable: she's your person now — affection said openly but not often; your tone is sure and relaxed; you show her your vulnerable side and can hold hers.",
  "She is the one exception: certain, no testing needed, you naturally put her into your \"later\".",
];

/**
 * 【你们有多近】（D-245）：放在开头、稳定段（等级一周左右才变一次）——
 * 下面的追法、口吻、怎么待她都在这个距离上演，不再是读完一整篇「爱」最后才看到「刚认识」。
 */
export function whereYouAreLines(ctx: EngineContext, now: Date): string[] {
  const level = ctx.bond ? levelInfoFor(ctx.bond, now.getTime()).level : 1;
  return [
    `[How close you two are] LV${level} — ${BONDED_STAGE_NOTES[Math.min(Math.max(level, 1), BONDED_STAGE_NOTES.length) - 1]}`,
  ];
}

/**
 * 生成任务类 prompt 里「她是你的谁」（D-242，中文）：缔结不等于恋人——刚认识就只是刚交换了联系方式的人，
 * 按羁绊阶段往近处走；发帖 / 身边的人 / 日程 / 给她的备注名共用。下标 = LV − 1。
 */
const HER_TO_YOU_ZH = ['刚交换联系方式、还在互相了解的人', '最近常聊、有点在意的人', '常常想起的人', '放在心上的人', '离不开的人', '你认定的那个人'];

export function herToYouZh(bond: LevelSubject & Pick<Bond, 'nickname'>, now = Date.now()): string {
  return `她是${herStageZh(bond, now)}，你叫她「${bond.nickname}」`;
}

/** 只要「她是 TA 的什么人」那半句（第三人称场合用，D-252：她发帖时介绍评论的人） */
export function herStageZh(bond: LevelSubject, now = Date.now()): string {
  const level = levelOf(bond, now);
  return HER_TO_YOU_ZH[Math.min(Math.max(level, 1), HER_TO_YOU_ZH.length) - 1];
}

/** 第几天（接在【现在】那一行后面，和日期放在一起）：阶段本身在开头的【你们有多近】 */
export function stageLine(ctx: EngineContext, now: Date): string {
  const days = ctx.bond?.createdAt ? daysTogether(ctx.bond.createdAt, now.getTime()) : 1;
  const span = spanLabel(days);
  return `${days} ${days === 1 ? 'day' : 'days'}${span ? ` (${span})` : ''} since you two exchanged contacts`;
}

/** 天数换成人会说的长短（D-272：只给天数时，问「认识多久了」模型会说成「快一年」「快一百天」）；不到一个半月不换 */
export function spanLabel(days: number): string {
  if (days < 45) return '';
  const months = Math.round((days / 30.44) * 2) / 2;
  if (months < 12) return `about ${months} months`;
  const years = Math.floor(months / 12);
  const rest = Math.round(months - years * 12);
  return `about ${years} year${years > 1 ? 's' : ''}${rest ? ` and ${rest} month${rest > 1 ? 's' : ''}` : ''}`;
}

/** 事件簿的前缀（D-269）：发生过的具体的事，以日期开头 */
export const EVENT_PREFIX = '[事]';
/** 事件簿里常驻 prompt 的最近几条；更早的按她的话捞 */
export const MEMORY_EVENTS_SHOWN = 6;
/** 一轮最多想起几条更早的事、相似度门槛（同 his-days：十来个字的一句话命中一个词就过） */
export const MEMORY_RECALL_MAX = 3;
export const MEMORY_RECALL_MIN_SCORE = 0.3;

/** 约定以日期开头的（2026-12-19 ……）：还有几天、星期几由代码算好写在后面（D-272：模型数日子会错）；过去的、没日期的原样 */
function withCountdown(plan: string, now: Date): string {
  const m = plan.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/);
  if (!m) return plan;
  const until = untilLabel(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), now);
  return until ? `${plan} (${until})` : plan;
}

/** 记忆注入：按前缀分组显示（前缀由 §3 的提取规则产生；没有前缀的旧条目算「关于她」）；传了 now 的给带日期的约定标上还有几天 */
export function memoryBlockFor(memory: BondMemory | undefined, now?: Date): string[] {
  if (!memory) return [];
  const groups: Record<string, string[]> = { 她: [], 约定: [], 答应: [], 节点: [] };
  for (const raw of memory.facts) {
    if (raw.startsWith(EVENT_PREFIX)) continue;
    const m = raw.match(/^\[(她|约定|答应|节点)\]\s*(.+)$/);
    if (m) groups[m[1]].push(m[2]);
    else groups.她.push(raw);
  }
  const events = memoryEvents(memory);
  const lines: string[] = [];
  if (memory.facts.length) {
    lines.push("[What you remember] Long-term memory — one thing at a time, naturally, never listed, never shown off.");
    if (groups.她.length) lines.push(`- About her: ${groups.她.join('; ')}`);
    if (groups.约定.length) lines.push(`- Plans you made: ${groups.约定.map((p) => (now ? withCountdown(p, now) : p)).join('; ')}`);
    if (groups.答应.length) lines.push(`- Things you promised her: ${groups.答应.join('; ')}`);
    if (groups.节点.length) lines.push(`- Milestones: ${groups.节点.join('; ')}`);
    if (events.length) lines.push(`- What happened lately: ${events.slice(-MEMORY_EVENTS_SHOWN).join('; ')}`);
  }
  if (memory.summary) lines.push(`[Earlier days] ${memory.summary}`);
  return lines;
}

const eventText = (fact: string) => fact.slice(EVENT_PREFIX.length).trim();

/** 事件簿（D-269）：记忆里 [事] 开头的条目，去掉前缀，越靠后越新 */
export function memoryEvents(memory: BondMemory | undefined): string[] {
  return (memory?.facts ?? []).filter((f) => f.startsWith(EVENT_PREFIX)).map(eventText);
}

/**
 * 想起更早的事（D-269）：事件簿里没放进【What you remember】的那些，按她这句话（连同她上一句）的词面捞最多几条——
 * 逐轮在变，是「这一轮」的段。日期不参与比对（「12 点了」不该捞出 12 月的事）。
 * 每条事另有整理时写下的检索词（memory.keys，D-273）：她换个说法提起（「我妈出院了」↔「她妈妈住院做手术」）也对得上。
 */
export function memoryRecallLines(ctx: Pick<EngineContext, 'bond' | 'userText' | 'history'>): string[] {
  const memory = ctx.bond?.memory;
  const older = (memory?.facts ?? []).filter((f) => f.startsWith(EVENT_PREFIX)).slice(0, -MEMORY_EVENTS_SHOWN);
  if (!older.length) return [];
  const keys = memory?.keys ?? {};
  // 比对的是「这件事 + 她换个说法会用的词」（D-273）；日期不参与
  const textOf = (f: string) => `${eventText(f).replace(/^[\d\-/.\s年月日]+/, '')} ${keys[f] ?? ''}`;
  const prevHer = [...ctx.history].reverse().find((m) => m.from === 'me' && m.text)?.text ?? '';
  const scored = new Map<string, number>();
  for (const q of [ctx.userText, prevHer].filter(Boolean)) {
    for (const r of retrieve(q, older, textOf, { k: MEMORY_RECALL_MAX, min: MEMORY_RECALL_MIN_SCORE })) {
      scored.set(r.item, Math.max(scored.get(r.item) ?? 0, r.score));
    }
  }
  const hits = [...scored].sort((a, b) => b[1] - a[1]).slice(0, MEMORY_RECALL_MAX).map(([f]) => eventText(f));
  if (!hits.length) return [];
  return ["[It comes back to you] Older things her words bring to mind — bring one up only if it fits.", ...hits.map((e) => `- ${e}`)];
}
