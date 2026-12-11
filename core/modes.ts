/**
 * 会话模式（D-086）：初识 / 亲密 / 外出 / 通话——「她说一句、TA 回一句」这件事在不同场合的差别，全部收在这一个接口里：
 * 历史在哪、消息落到哪、她开口算什么账（心动 / XP）、组什么引擎上下文、回复拆几条气泡、要不要剥（）舞台提示。
 * 回合管线（core/turn.ts）只认这个接口；加一种模式（群聊、故事章节……）= 注册一个 ConversationMode。
 */

import { createRegistry } from '@/core/registry';
import type { Billing } from '@/core/usage';
import type { UtteranceKind } from '@/lib/bond';
import type { ChatMessage, EngineContext } from '@/lib/types';

export type ModeId = EngineContext['mode'];

/** 一段会话的定位：模式 + 它挂在哪（羁绊 id / 角色 id） */
export interface TurnScope {
  mode: ModeId;
  bondId?: string;
  characterId?: string;
  /** post 模式（D-178）：她评论的那条帖子 */
  postId?: string;
}

export interface ConversationMode {
  id: ModeId;
  /** 组引擎上下文（人设 / 关系 / 她的身份 / 历史）；找不到会话返回 null */
  context(scope: TurnScope, userText: string): EngineContext | null;
  /** 往会话里落消息（TA 的话、系统条） */
  append(scope: TurnScope, msgs: ChatMessage[], opts?: { unreadDelta?: number }): void;
  /** 她开口一次的账：心动值 / 羁绊 XP / 轮次（contextText = 这句在模型眼里的文字；kind = 文字 / 语音 / 照片 / 卡片，D-126 来源表按它记） */
  creditUserTurn(scope: TurnScope, contextText: string, kind?: UtteranceKind): void;
  /** 就地改一条消息（语音识别 / 看图结果回填） */
  patch(scope: TurnScope, msgId: string, patch: Partial<ChatMessage>): void;
  /** 回复最多拆几条气泡 */
  maxBubbles: number;
  /** 是否剥掉（）舞台提示（外出模式的现场描写是合法语法，不剥） */
  stripStage: boolean;
  /** 末尾句号留着（D-145 前端去句号的例外：通话的字要送去合成） */
  keepTrailingPeriod?: boolean;
  /** 这一模式的回合账算给谁（D-210）；不写 = 按回合定。通话 = included（按接通时长扣分钟，回话本身不扣流量） */
  billing?: Billing;
  /** 实时（通话）：延迟优先，供应商不开思考（D-232） */
  realtime?: boolean;
  /**
   * 整段聊天作为一条消息给模型、回复写进 JSON 的 text 字段（D-277，打字聊天）：系统 prompt 里不放逐轮在变的，聊天记录吃得到缓存。
   * 不写 = 历史按轮给、回复就是正文（通话要边出字边合成，外出与回帖有自己的格式）
   */
  transcript?: boolean;
  /** 按说话人分行（D-254 外出）：回复按「名字：」「旁白：」「纸条：」分段，每段一条，不再按句拆 */
  speakerLines?: boolean;
}

export const modes = createRegistry<ConversationMode>('modes', (m) => m.id);

export function modeOf(scope: TurnScope): ConversationMode {
  const m = modes.get(scope.mode);
  if (!m) throw new Error(`底座未启动：没有注册会话模式「${scope.mode}」（先 import "@/features"）`);
  return m;
}
