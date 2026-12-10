/**
 * 这一轮的上下文放在缓存断点之后（D-267）：系统 prompt 与历史逐轮不变，供应商的缓存才连历史一起命中。
 * 2026-12-10 线上实测（Haiku 5.5，22 轮短对话）：改之前第二轮只读到稳定段、动态段 + 整段历史每轮按写入价重写；改之后只写新增的一轮。
 */
import { describe, expect, it } from 'vitest';

import '@/features';

import { buildChatSystemPromptParts } from '@/content/prompts';
import { joinPromptParts, turnContextOf } from '@/core/prompt';
import type { ChatRequest } from '@/core/providers';
import { withTurnContext } from '@/features/providers';
import { buildTurns } from '@/lib/engine';
import type { ChatMessage } from '@/lib/types';
import { bondedCtx, NOW } from './fixtures';

function request(history: ChatMessage[], userText: string, now: Date): ChatRequest {
  const parts = buildChatSystemPromptParts({ ...bondedCtx, history, userText }, now);
  return {
    system: joinPromptParts(parts),
    cachePrefix: parts.stable,
    turns: buildTurns(history, userText),
    turnContext: turnContextOf(parts),
    maxTokens: 500,
    kind: 'reply',
  };
}

const msg = (from: 'me' | 'him', text: string, i: number): ChatMessage => ({ id: `m${i}`, from, kind: 'text', text, at: NOW.getTime() + i });

describe('这一轮的上下文在断点之后', () => {
  const h1 = [msg('me', '下班了', 1), msg('him', '今天挺早', 2)];
  const first = request(h1, '我今天被主管说了', NOW);
  const h2 = [...h1, msg('me', '我今天被主管说了', 3), msg('him', '怎么说的', 4)];
  const second = request(h2, '说我方案太保守', new Date(NOW.getTime() + 3 * 60_000));

  it('隔了三分钟的下一轮：系统 prompt 一字不变，上一轮的消息原样是这一轮的前缀', () => {
    expect(second.system).toBe(first.system);
    expect(first.turnContext).toContain('[Now]');
    expect(second.turnContext).not.toBe(first.turnContext);
    expect(first.system).not.toContain('[Now]');
    // 上一轮发出去的每条消息，在这一轮里一字不差地排在最前面
    expect(second.turns.slice(0, first.turns.length)).toEqual(first.turns);
  });

  it('认会话中途 system 消息的模型：断点在她这句上，这一轮的上下文是紧跟其后的一条 system 消息', () => {
    const wire = withTurnContext(first, 'claude-haiku-5-5');
    expect(wire).toHaveLength(first.turns.length + 1);
    const last = wire[wire.length - 1];
    const her = wire[wire.length - 2];
    expect(last).toEqual({ role: 'system', content: first.turnContext });
    expect(her.role).toBe('user');
    expect(her.content).toEqual([{ type: 'text', text: '我今天被主管说了', cache_control: { type: 'ephemeral' } }]);
  });

  it('别的模型：这一轮的上下文是她这条消息里断点之后的一块文字', () => {
    const wire = withTurnContext(first, 'claude-haiku-4-5');
    expect(wire).toHaveLength(first.turns.length);
    expect(wire[wire.length - 1].content).toEqual([
      { type: 'text', text: '我今天被主管说了', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: first.turnContext },
    ]);
  });

  it('没有这一轮的上下文就不加东西', () => {
    const wire = withTurnContext({ ...first, turnContext: '' }, 'claude-haiku-5-5');
    expect(wire).toHaveLength(first.turns.length);
  });
});
