/**
 * 系统 prompt 的分段表（D-086/D-087）：把 content/prompts/ 各文件里的文本块按模式与顺序装进底座。
 * 文本本身全在 content/prompts/（一般对话 chat.ts、外出 outing.ts、通话 call.ts、记事本 his-notes.ts、通用 shared.ts）；
 * 这里只声明「哪一段、进哪些模式、排第几」。一段只属于一个用途——一般对话与外出各自一份，不在段里按模式切换。
 * 玩法自己的规则（查手机 / 红包）由各自的 features/*.tsx 注册，不在这里。
 * 记事本（note）只共用羁绊层的人设 / 台词样本 / 记忆 / 秘密，不带她的资料卡与聊天规则（D-098）。
 * 稳定段标 `stable: true`（D-175）：装配时稳定段按序在前、动态段在后，供应商拿稳定段作缓存前缀（tests/prompts.test.ts 快照锁定）。
 * 只在某些情况出现的段用 when（D-189：外出陌生人没有记忆 / 秘密 / 身边的人），不注册 -outing 影子段。
 * 逐轮在变的段标 `turn: true`（D-275：此刻几点、按她这句话捞出来的最近的日子、第几句、这里的规矩里的计数）——自成一块排在最后；
 * 打字聊天里这一块不在系统 prompt 里，跟在聊天记录后面（D-277）。日子上的事（第几天、她的生日）都跟着【现在】放在这一块。
 * 不标的动态段要慢变（几轮到一天才变一次）。
 */

import { scriptFor } from '@/content/characters';
import {
  birthdayLine,
  BONDED_LENGTH,
  BONDED_LOVE_RULES,
  BONDED_TIME_RULES,
  bondedIntroLine,
  bondedVoiceBlock,
  boundariesBlock,
  CALL_MANNER,
  CHAT_HARD_RULES_OF,
  CHAT_OUTPUT_FORMAT,
  characterProfileBlock,
  circleBlock,
  encountersBlock,
  hisDaysBlock,
  hisNoteLifeLines,
  hisScheduleBlock,
  HIS_NOTE_MANNER,
  initiativeLine,
  loveStyleTalkLines,
  memoryBlockFor,
  memoryRecallLines,
  noteIntroLine,
  nowLine,
  OUTING_MANNER,
  outingBeatLines,
  outingOutputFormat,
  OUTING_STRANGER_MANNER,
  outingLanguageLines,
  outingIntroLine,
  outingMomentLine,
  outingSceneLine,
  POST_OUTPUT_FORMAT,
  POST_REPLY_MANNER,
  postIntroLine,
  outingVoiceBlock,
  pursuitLine,
  secretsBlock,
  sharedMemoryBlock,
  SQUARE_LENGTH,
  SQUARE_MANNER,
  squareIntroLine,
  squareSituationLines,
  squareVoiceBlock,
  stageLine,
  whereYouAreLines,
  TALK_MANNER,
  TRANSCRIPT_RULES,
  userProfileBlock,
  warmthLine,
  outingNarratorLines,
  placeRuleLines,
  SCENE_MANNER,
  sceneOutputFormat,
  sceneCastLines,
  sceneHeartLines,
  sceneQuietLines,
  sceneIntroLine,
  sceneWhereLine,
} from '@/content/prompts';
import { dateKey } from '@/content/calendar';
import { modes } from '@/core/modes';
import { ORDER, promptSections, type PromptMode } from '@/core/prompt';
import { levelOf } from '@/lib/bond';
import type { EngineContext } from '@/lib/types';

/** 羁绊层的三个用法：亲密聊天 / 通话 / TA 写记事本——共用人设、台词样本、记忆、秘密（chat.ts 的亲密段） */
export const BONDED_FAMILY: readonly PromptMode[] = ['bonded', 'call', 'note'];
/** 其中「和她说话」的两个：亲密聊天 / 通话——她的资料卡、追法落地、怎么爱她、手机与红包规则只进这两个；记事本不带（D-098） */
export const BONDED_CHAT: readonly PromptMode[] = ['bonded', 'call'];
/** 五种对话（不含记事本）：追法只在对话里；post = X 回帖（D-178） */
const TALK: readonly PromptMode[] = ['square', 'bonded', 'call', 'outing', 'post'];
const POST: readonly PromptMode[] = ['post'];
const SQUARE: readonly PromptMode[] = ['square'];
const OUTING: readonly PromptMode[] = ['outing'];
const NOTE: readonly PromptMode[] = ['note'];
/** 一个人的模式（D-254：多人场 scene 没有「你是谁」——它是主持人，人设在【People here】里） */
const SOLO: readonly PromptMode[] = ['square', 'bonded', 'call', 'outing', 'post', 'note'];
const SCENE: readonly PromptMode[] = ['scene'];

const isStranger = (ctx: EngineContext) => ctx.outing?.kind === 'stranger';
/** 外出里的熟人（赴约 / 偶遇）才有的段：陌生人没有 */
const notStranger = (ctx: EngineContext) => !isStranger(ctx);

/* ── 开头：你是谁（第一行与台词样本按模式各一份） ── */
promptSections.register({ name: 'intro-square', stable: true, modes: SQUARE, order: ORDER.intro, lines: (ctx) => [squareIntroLine(ctx)] });
promptSections.register({ name: 'intro-bonded', stable: true, modes: BONDED_CHAT, order: ORDER.intro, lines: (ctx) => [bondedIntroLine(ctx)] });
promptSections.register({ name: 'intro-note', stable: true, modes: NOTE, order: ORDER.intro, lines: (ctx, env) => [noteIntroLine(ctx, env.now)] });
promptSections.register({ name: 'intro-outing', stable: true, modes: OUTING, order: ORDER.intro, lines: (ctx) => [outingIntroLine(ctx)] });
promptSections.register({ name: 'intro-post', stable: true, modes: POST, order: ORDER.intro, lines: (ctx) => [postIntroLine(ctx)] });
// 你们有多近（D-245）：放在开头的稳定段（等级一周左右才变），羁绊层说话的几种都带；陌生人没有
promptSections.register({ name: 'relation', stable: true, modes: [...BONDED_CHAT, 'outing', 'post'], when: notStranger, order: ORDER.relation, lines: (ctx, env) => whereYouAreLines(ctx, env.now) });
promptSections.register({ name: 'outing-scene', modes: OUTING, order: ORDER.scene, lines: (ctx) => [outingSceneLine(ctx)] });
promptSections.register({ name: 'persona', stable: true, modes: SOLO, order: ORDER.persona, lines: (ctx) => [`[Who you are] ${scriptFor(ctx.character).persona}`] });
promptSections.register({ name: 'pursuit', stable: true, modes: TALK, order: ORDER.pursuit, lines: (ctx) => [`[How you get close to someone] ${pursuitLine(ctx.character)} (Your whole arc over time — not where you start.)`] });
// 恋爱类型的话术包（D-151）：紧跟追法；没选类型不出现。口头习惯 LV2 起才给（D-245），试聊与陌生人只有情绪与雷区
promptSections.register({
  name: 'love-style-talk',
  stable: true,
  modes: TALK,
  order: ORDER.pursuit,
  lines: (ctx, env) => loveStyleTalkLines(ctx.character, env.mode !== 'square' && notStranger(ctx) && (ctx.bond ? levelOf(ctx.bond, env.now.getTime()) : 1) >= 2),
});
promptSections.register({ name: 'profile', stable: true, modes: SOLO, order: ORDER.profile, lines: (ctx) => characterProfileBlock(ctx.character) });
// 身边的人（D-110）只在羁绊层（陌生人偶遇没有）
promptSections.register({ name: 'circle', stable: true, modes: [...BONDED_FAMILY, 'post', 'outing'], when: notStranger, order: ORDER.circle, lines: (ctx, env) => circleBlock(ctx.bond?.circle, env.mode !== 'note') });
// TA 自己的作息（D-119）：羁绊层都知道自己接下来要干嘛
promptSections.register({ name: 'his-schedule', modes: [...BONDED_FAMILY, 'outing'], when: notStranger, order: ORDER.circle, lines: (ctx, env) => hisScheduleBlock(ctx.bond?.hisEvents, dateKey(env.now)) });
// TA 自己最近的日子（D-158）：记事本 + 帖子，紧跟日程；聊天 / 通话 / 外出熟人——记事本模式不带（写本子时另走用户消息）
promptSections.register({ name: 'his-days', turn: true, modes: [...BONDED_CHAT, 'outing'], when: notStranger, order: ORDER.circle, lines: (ctx, env) => hisDaysBlock(ctx, env.now) });
promptSections.register({ name: 'voice-square', stable: true, modes: SQUARE, order: ORDER.voice, lines: (ctx) => squareVoiceBlock(ctx) });
promptSections.register({ name: 'voice-bonded', stable: true, modes: BONDED_FAMILY, order: ORDER.voice, lines: (ctx, env) => bondedVoiceBlock(ctx, env.now) });
promptSections.register({ name: 'voice-outing', stable: true, modes: OUTING, order: ORDER.voice, lines: (ctx, env) => outingVoiceBlock(ctx, env.now) });

/* ── 时间与此刻 ── */
// 此刻 + 认识第几天：日子上的事放在一起（聊天 / 通话 / 外出熟人带第几天；写记事本、陌生人不带）
promptSections.register({
  name: 'now',
  turn: true,
  modes: [...BONDED_FAMILY, 'outing'],
  order: ORDER.now,
  lines: (ctx, env) => [nowLine(env.now, env.mode !== 'note' && notStranger(ctx) ? stageLine(ctx, env.now) : undefined)],
});
promptSections.register({ name: 'time-rules', stable: true, modes: BONDED_CHAT, order: ORDER.timeRules, lines: () => BONDED_TIME_RULES });
// 她的生日：跟在【现在】下面（同是日子上的事）
promptSections.register({ name: 'birthday', turn: true, modes: BONDED_CHAT, order: ORDER.birthday, lines: (ctx, env) => birthdayLine(ctx, env.now) });
promptSections.register({ name: 'outing-moment', modes: OUTING, order: ORDER.moment, lines: (ctx) => [outingMomentLine(ctx)] });

/* ── 她是谁（初识只给资料卡；陌生人偶遇只给边界，D-035/D-040） ── */
promptSections.register({ name: 'user-square', stable: true, modes: SQUARE, order: ORDER.user, lines: (ctx) => userProfileBlock(ctx.me, 'square') });
promptSections.register({ name: 'user-bonded', stable: true, modes: [...BONDED_CHAT, 'post'], order: ORDER.user, lines: (ctx) => userProfileBlock(ctx.me, 'bonded') });
// 记事本里不放她的资料卡（那会把本子写成恋爱日记），只保留她的边界（红线优先级最高，D-035/D-098）
promptSections.register({ name: 'user-note', stable: true, modes: NOTE, order: ORDER.user, lines: (ctx) => boundariesBlock(ctx.me) });
promptSections.register({
  name: 'user-outing', stable: true,
  modes: OUTING,
  order: ORDER.user,
  lines: (ctx) => (isStranger(ctx) ? boundariesBlock(ctx.me) : userProfileBlock(ctx.me, 'outing')),
});
promptSections.register({ name: 'shared-memory', stable: true, modes: SOLO, order: ORDER.sharedMemory, lines: (ctx) => sharedMemoryBlock(ctx.character) });
// 广场偶遇的记录（D-110）：初识与广场陌生人都记得见过她
promptSections.register({ name: 'encounters', stable: true, modes: ['square', 'outing'], when: (ctx) => ctx.mode === 'square' || isStranger(ctx), order: ORDER.encounters, lines: (ctx) => encountersBlock(ctx) });
promptSections.register({ name: 'square-situation', turn: true, modes: SQUARE, order: ORDER.situation, lines: (ctx) => squareSituationLines(ctx) });

/* ── 记忆与秘密（只在羁绊层，商业承重墙；陌生人偶遇没有） ── */
promptSections.register({ name: 'memory', modes: [...BONDED_FAMILY, 'post', 'outing'], when: notStranger, order: ORDER.memory, lines: (ctx, env) => memoryBlockFor(ctx.bond?.memory, env.now) });
// 想起更早的事（D-269）：事件簿里按她这句话捞到的，逐轮在变
promptSections.register({ name: 'memory-recall', turn: true, modes: [...BONDED_CHAT, 'outing'], when: notStranger, order: ORDER.memory, lines: (ctx) => memoryRecallLines(ctx) });
promptSections.register({
  name: 'secrets',
  stable: true,
  modes: [...BONDED_FAMILY, 'outing'],
  when: notStranger,
  order: ORDER.secrets,
  lines: (ctx, env) => secretsBlock(ctx.character, ctx.bond ? levelOf(ctx.bond, env.now.getTime()) : 1),
});

/* ── 分寸与追法的落地 ── */
promptSections.register({ name: 'square-manner', stable: true, modes: SQUARE, order: ORDER.manner, lines: () => SQUARE_MANNER });
promptSections.register({ name: 'love-rules', stable: true, modes: BONDED_CHAT, order: ORDER.manner, lines: () => BONDED_LOVE_RULES });
// 主动性 / 阶段 / 温度：亲密与外出熟人共用（外出里阶段感在主动性之前，与亲密相反）
promptSections.register({
  name: 'initiative',
  stable: true,
  modes: [...BONDED_CHAT, 'outing'],
  when: notStranger,
  order: { default: ORDER.initiative, outing: ORDER.outingInitiative },
  lines: (ctx) => initiativeLine(ctx.character),
});
// 温度（D-126）：疏远 / 久别归来时多一句口吻；热络 / 平常不加字
promptSections.register({
  name: 'warmth',
  modes: [...BONDED_CHAT, 'outing'],
  when: notStranger,
  order: { default: ORDER.warmth, outing: ORDER.outingStage },
  lines: (ctx, env) => warmthLine(ctx, env.now),
});
promptSections.register({ name: 'outing-manner', stable: true, modes: OUTING, order: ORDER.manner, lines: () => OUTING_MANNER });
// X 回帖的写法（D-178）：与各模式的分寸同一个槽位
promptSections.register({ name: 'post-manner', stable: true, modes: POST, order: ORDER.manner, lines: () => POST_REPLY_MANNER });
// 记事本：TA 自己的生活（D-098；她出现多少按分量 D-099）——和聊天的「怎么爱她」占同一个槽位
promptSections.register({ name: 'note-life', stable: true, modes: NOTE, order: ORDER.manner, lines: (ctx, env) => hisNoteLifeLines(ctx.character, ctx.bond ? levelOf(ctx.bond, env.now.getTime()) : undefined) });
promptSections.register({ name: 'stranger-manner', stable: true, modes: OUTING, when: isStranger, order: ORDER.strangerManner, lines: () => OUTING_STRANGER_MANNER });
// 像个人一样说话（D-141）：四种对话共用，在各模式分寸之后、红线之前；记事本不带
promptSections.register({ name: 'talk-manner', stable: true, modes: TALK, order: ORDER.talk, lines: () => TALK_MANNER });

/* ── 红线与输出格式（红线段对应 CLAUDE.md §9，勿删） ── */
promptSections.register({ name: 'hard-rules', stable: true, modes: 'all', order: ORDER.hardRules, lines: () => CHAT_HARD_RULES_OF() });
promptSections.register({ name: 'output-chat', stable: true, modes: ['square', 'bonded'], order: ORDER.output, lines: () => CHAT_OUTPUT_FORMAT });
promptSections.register({ name: 'output-call', stable: true, modes: ['call'], order: ORDER.output, lines: () => CALL_MANNER });
promptSections.register({ name: 'output-note', stable: true, modes: ['note'], order: ORDER.output, lines: () => HIS_NOTE_MANNER });
promptSections.register({ name: 'output-outing', stable: true, modes: OUTING, order: ORDER.output, lines: () => outingOutputFormat() });
promptSections.register({ name: 'output-post', stable: true, modes: POST, order: ORDER.output, lines: () => POST_OUTPUT_FORMAT });
promptSections.register({ name: 'length-square', stable: true, modes: SQUARE, order: ORDER.length, lines: () => [SQUARE_LENGTH] });
promptSections.register({ name: 'length-bonded', stable: true, modes: ['bonded'], order: ORDER.length, lines: () => BONDED_LENGTH });
// 打字聊天怎么到 TA 手上、怎么回（D-277）：稳定段的最后；哪些模式走这套排法由模式自己声明（transcript）
promptSections.register({
  name: 'wire-chat',
  stable: true,
  modes: ['square', 'bonded'],
  when: (ctx) => !!modes.get(ctx.mode)?.transcript,
  order: ORDER.length + 5,
  lines: () => TRANSCRIPT_RULES,
});

/* ── 外出的规矩、旁白与纸条（D-254）：一人场接在外出的写法后面；多人场是主持人的一整套 ── */
promptSections.register({ name: 'outing-rules', turn: true, modes: OUTING, order: ORDER.manner + 2, lines: (ctx) => placeRuleLines(ctx.outing) });
// 场面推一小步（D-270）：每隔几句给一次，逐轮在变
promptSections.register({ name: 'outing-beat', turn: true, modes: OUTING, order: ORDER.manner + 3, lines: (ctx) => outingBeatLines(ctx) });
promptSections.register({ name: 'outing-narrator', stable: true, modes: OUTING, order: ORDER.output + 1, lines: (ctx) => outingNarratorLines(ctx.outing) });

promptSections.register({ name: 'scene-intro', stable: true, modes: SCENE, order: ORDER.intro, lines: () => [sceneIntroLine()] });
promptSections.register({ name: 'scene-cast', stable: true, modes: SCENE, order: ORDER.persona, lines: (ctx) => sceneCastLines(ctx.cast) });
promptSections.register({ name: 'scene-her', stable: true, modes: SCENE, order: ORDER.user, lines: (ctx) => boundariesBlock(ctx.me) });
promptSections.register({ name: 'scene-manner', stable: true, modes: SCENE, order: ORDER.manner, lines: () => SCENE_MANNER });
promptSections.register({ name: 'scene-heart', stable: true, modes: SCENE, order: ORDER.markers, lines: (ctx) => sceneHeartLines(ctx.cast) });
promptSections.register({ name: 'scene-output', stable: true, modes: SCENE, order: ORDER.output, lines: () => [...sceneOutputFormat(), ...outingLanguageLines()] });
promptSections.register({ name: 'scene-where', modes: SCENE, order: ORDER.scene, lines: (ctx) => [sceneWhereLine(ctx)] });
promptSections.register({ name: 'scene-now', turn: true, modes: SCENE, order: ORDER.now, lines: (_ctx, env) => [nowLine(env.now)] });
promptSections.register({ name: 'scene-rules', turn: true, modes: SCENE, order: ORDER.manner + 2, lines: (ctx) => placeRuleLines(ctx.outing, true) });
promptSections.register({ name: 'scene-beat', turn: true, modes: SCENE, order: ORDER.manner + 3, lines: (ctx) => outingBeatLines(ctx, true) });
// 久没出声的那位（D-270）
promptSections.register({ name: 'scene-quiet', turn: true, modes: SCENE, order: ORDER.manner + 4, lines: (ctx) => sceneQuietLines(ctx) });
