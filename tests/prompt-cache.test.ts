/**
 * 历史按轮给的那条路（外出 / 通话 / X 回帖，D-175 / D-275）：系统 prompt 三块——稳定段在最前、作缓存前缀；逐轮在变的
 * （此刻几点、这一轮的提示、按她这句话捞出来的）排在最后，消息只有历史和她这句话。历史还是一来一回的对话时把「这一轮」
 * 拿出去跟在历史后面，她的问题要 TA 算一下，十次有六到十次把心里的推算写进回复，所以不拿出去。
 * 打字聊天走另一条路（整段聊天一条消息，D-277），在 tests/transcript.test.ts。
 */
import { describe, expect, it } from 'vitest';

import '@/features';

import { buildChatSystemPromptParts } from '@/content/prompts';
import { joinPromptParts } from '@/core/prompt';
import type { ChatRequest } from '@/core/providers';
import { buildTurns } from '@/lib/engine';
import type { ChatMessage } from '@/lib/types';
import { bondedCtx, NOW } from './fixtures';

function request(history: ChatMessage[], userText: string, now: Date): ChatRequest & { turn: string } {
  const parts = buildChatSystemPromptParts({ ...bondedCtx, history, userText }, now);
  return { system: joinPromptParts(parts), cachePrefix: parts.stable, turns: buildTurns(history, userText), maxTokens: 500, kind: 'reply', turn: parts.turn };
}

const msg = (from: 'me' | 'him', text: string, i: number): ChatMessage => ({ id: `m${i}`, from, kind: 'text', text, at: NOW.getTime() + i });

describe('稳定段在前、这一轮的在最后', () => {
  const h1 = [msg('me', '下班了', 1), msg('him', '今天挺早', 2)];
  const first = request(h1, '我今天被主管说了', NOW);
  const h2 = [...h1, msg('me', '我今天被主管说了', 3), msg('him', '怎么说的', 4)];
  const second = request(h2, '说我方案太保守', new Date(NOW.getTime() + 3 * 60_000));

  it('隔了三分钟的下一轮：稳定段一字不变，系统 prompt 以它开头；变的只在最后那块', () => {
    expect(second.cachePrefix).toBe(first.cachePrefix);
    expect(first.system.startsWith(first.cachePrefix!)).toBe(true);
    expect(first.turn).toContain('[Now]');
    expect(second.turn).not.toBe(first.turn);
    expect(first.system.endsWith(first.turn)).toBe(true);
    expect(first.system.slice(0, -first.turn.length)).toBe(second.system.slice(0, -second.turn.length));
  });

  it('消息只有历史和她这句话，她的话排最后；上一轮的消息原样是这一轮的前缀', () => {
    expect(first.turns.at(-1)).toEqual({ role: 'user', content: '我今天被主管说了' });
    expect(first.turns.every((t) => typeof t.content === 'string' && !t.content.includes('[Now]'))).toBe(true);
    expect(second.turns.slice(0, first.turns.length)).toEqual(first.turns);
  });
});
