/**
 * 打字聊天怎么给模型（D-277）：整段聊天排成一份记录作为一条消息、「这一轮」跟在后面、回复写进 JSON 字段。
 * 锁三件事：① 记录只在末尾长——上一轮的历史块原样是这一轮的前缀（缓存才命中）；② 这一轮的那块不进缓存；
 * ③ 模型没按格式回（网关不强制）时，她看到的仍然只有要发给她的字。
 */
import { describe, expect, it } from 'vitest';

import '@/features';

import { buildChatSystemPromptParts, isStageHint, transcriptBlocks, transcriptTail, userPartsOf } from '@/content/prompts';
import { joinPromptParts } from '@/core/prompt';
import { anthropicMessages } from '@/features/providers';
import { buildTranscriptTurn, replyTextOf } from '@/lib/engine';
import type { ChatMessage } from '@/lib/types';
import { bondedCtx, NOW } from './fixtures';

const msg = (from: 'me' | 'him', text: string, i: number): ChatMessage => ({ id: `m${i}`, from, kind: 'text', text, at: NOW.getTime() + i });

describe('聊天记录的排法', () => {
  it('一条消息一行、从 1 编号；一轮一块，第一块带表头，块与块直接相接', () => {
    const blocks = transcriptBlocks([
      { from: 'her', text: '下班了' },
      { from: 'you', text: '今天挺早' },
      { from: 'her', text: '嗯' },
      { from: 'her', text: '地铁挤死了' },
      { from: 'you', text: '先喝口水' },
      { from: 'you', text: '吃了没' },
    ]);
    expect(blocks).toEqual(['[Recent messages]\n[1] Her: 下班了\n[2] You: 今天挺早\n', '[3] Her: 嗯\n[4] Her: 地铁挤死了\n[5] You: 先喝口水\n[6] You: 吃了没\n']);
  });

  it('TA 先开口的会话：开头那几行是 You，自成一块，不用补舞台提示', () => {
    expect(transcriptBlocks([{ from: 'you', text: '我来了' }, { from: 'her', text: '在吗' }, { from: 'you', text: '在' }])).toEqual([
      '[Recent messages]\n[1] You: 我来了\n',
      '[2] Her: 在吗\n[3] You: 在\n',
    ]);
  });

  it('消息里自己的换行缩进接在下面，不会被看成新的一条', () => {
    expect(transcriptBlocks([{ from: 'her', text: '第一行\n第二行' }])[0]).toBe('[Recent messages]\n[1] Her: 第一行\n    第二行\n');
  });
});

describe('这一轮的那块', () => {
  const turn = '[Now] Friday, September 4, 2026 (2026-09-04), evening 21:30.';
  const her = (...texts: string[]) => texts.map((text) => ({ text }));

  it('她说了一句：编号接着历史 → 空一行 → 这一轮的上下文 → 回哪一条', () => {
    expect(transcriptTail({ count: 4, parts: her('还有几天来着'), turn })).toBe(`[5] Her: 还有几天来着\n\n${turn}\nReply to [5] — JSON: {"text": "...", "marks": "..."}`);
  });

  it('她连发的几条并成一轮：一条一行，一起回；一条里自己的换行还是那一条', () => {
    const tail = transcriptTail({ count: 4, parts: her('今天好累', '主管又改需求\n第三版了'), turn });
    expect(tail).toContain('[5] Her: 今天好累\n[6] Her: 主管又改需求\n    第三版了\n\n');
    expect(tail).toContain('Reply to [5]–[6] — JSON');
  });

  it('没有历史的第一句：表头在这一块里', () => {
    expect(transcriptTail({ count: 0, parts: her('你好'), turn: '' })).toBe('[Recent messages]\n[1] Her: 你好\n\nReply to [1] — JSON: {"text": "...", "marks": "..."}');
  });

  it('舞台提示（TA 主动找她、爽约后说一句）不是她打的字：不带编号，排在这一轮的上下文后面，不说「回哪一条」', () => {
    const hint = '(You thought of her and are sending her a message on your own — this is not a reply.\nDon\'t ask "you there?".)';
    expect(transcriptTail({ count: 2, parts: [{ text: hint, stage: true }], turn })).toBe(`\n${turn}\n${hint}\nWrite what you send her now — JSON: {"text": "...", "marks": "..."}`);
  });

  it('卡片的提示和她紧跟着说的话并成一轮：提示归提示，她的话归她的话', () => {
    expect(transcriptTail({ count: 6, parts: [{ text: '(She shared a location.)', stage: true }, { text: '我到了' }], turn })).toBe(
      `[7] Her: 我到了\n\n${turn}\n(She shared a location.)\nReply to [7] — JSON: {"text": "...", "marks": "..."}`
    );
  });

  it('回合管线说了哪段是什么就照它的：她自己打的英文括号句不会被当成提示', () => {
    expect(userPartsOf('(sigh)', [{ text: '(sigh)' }])).toEqual([{ text: '(sigh)' }]);
    expect(transcriptTail({ count: 2, parts: userPartsOf('(sigh)', [{ text: '(sigh)' }]), turn: '' })).toBe('[3] Her: (sigh)\n\nReply to [3] — JSON: {"text": "...", "marks": "..."}');
  });

  it('没说的（直接调引擎）整段当一段，按写法猜：英文括号句开头的是提示；她的语音 / 照片 / 引用、她自己打的括号是她的话', () => {
    expect(userPartsOf('(You thought of her.)')).toEqual([{ text: '(You thought of her.)', stage: true }]);
    for (const hers of ['(voice) 你在干嘛', '(she sent a photo: a cat on the sofa) 看我的猫', '(replying to "先喝口水") 喝了', '（叹气）好累', '(笑死)', '今天好累\n主管又改需求']) {
      expect(isStageHint(hers)).toBe(false);
      expect(userPartsOf(hers)).toEqual([{ text: hers }]);
    }
    expect(userPartsOf('  ')).toEqual([]);
  });
});

describe('一条消息、几块、断点打在哪', () => {
  const h1 = [msg('me', '下班了', 1), msg('him', '今天挺早', 2)];
  const h2 = [...h1, msg('me', '我今天被主管说了', 3), msg('him', '怎么说的', 4), msg('him', '严重吗', 5)];
  const at = (history: ChatMessage[], userText: string, now: Date) => {
    const parts = buildChatSystemPromptParts({ ...bondedCtx, history, userText }, now);
    return { system: joinPromptParts({ ...parts, turn: '' }), turn: buildTranscriptTurn(history, userText, parts.turn) };
  };
  const first = at(h1, '我今天被主管说了', NOW);
  const second = at(h2, '说我方案太保守', new Date(NOW.getTime() + 3 * 60_000));

  it('隔了三分钟的下一轮：系统 prompt 一字不变（里面没有逐轮在变的）', () => {
    expect(second.system).toBe(first.system);
    // 说明里提到了 [Now] 这个名字；真正的那一行（行首）只在消息里
    expect(first.system).not.toMatch(/^\[Now\] /m);
    expect(first.turn.content).toMatch(/^\[Now\] /m);
  });

  it('上一轮的历史块原样是这一轮的开头；这一轮多出来的正好是一块', () => {
    const a = first.turn.parts!;
    const b = second.turn.parts!;
    expect(a.length).toBe(2);
    expect(b.length).toBe(3);
    expect(b[0].text).toBe(a[0].text);
    expect(b[1].text).toBe('[3] Her: 我今天被主管说了\n[4] You: 怎么说的\n[5] You: 严重吗\n');
    // 上一轮她那句在「这一轮的那块」里的写法，和它进了历史之后的写法一个字不差
    expect(a[1].text.startsWith('[3] Her: 我今天被主管说了\n')).toBe(true);
  });

  it('断点只打在最后一块历史上；这一轮的那块、后台写的不打', () => {
    expect(second.turn.parts!.map((p) => !!p.cache)).toEqual([false, true, false]);
    expect(buildTranscriptTurn(h2, '(You thought of her.)', '[Now] …', { cache: false }).parts!.some((p) => p.cache)).toBe(false);
    // content 就是各块接起来（不按块缓存的供应商只看它）
    expect(second.turn.parts!.map((p) => p.text).join('')).toBe(second.turn.content);
  });

  it('她这句已经在历史里（界面先落了会话）：不重复', () => {
    const t = buildTranscriptTurn([...h1, msg('me', '在吗', 3)], '在吗', '');
    expect(t.content.split('在吗').length - 1).toBe(1);
    expect(t.content).toContain('[3] Her: 在吗\n\nReply to [3]');
  });

  it('发给 Claude：一块一个 text block，标了的那块带 cache_control；没分块的消息照旧是一段字', () => {
    const [m] = anthropicMessages([second.turn]);
    expect(Array.isArray(m.content)).toBe(true);
    const blocks = m.content as { type: string; text: string; cache_control?: unknown }[];
    expect(blocks.map((b) => !!b.cache_control)).toEqual([false, true, false]);
    expect(blocks.every((b) => b.type === 'text' && b.text.length > 0)).toBe(true);
    expect(anthropicMessages([{ role: 'user', content: '喂？' }])).toEqual([{ role: 'user', content: '喂？' }]);
  });
});

describe('从回答里取出要发给她的字', () => {
  it('按格式回的：text 是正文，marks 里的暗号另起一行接在后面', () => {
    expect(replyTextOf('{"text": "还有九天，十九号周六下午", "marks": ""}')).toBe('还有九天，十九号周六下午');
    expect(replyTextOf('{"text": "收下了\\n\\n你才辛苦", "marks": "[拆红包]"}')).toBe('收下了\n\n你才辛苦\n[拆红包]');
    expect(replyTextOf('```json\n{"text": "嗯", "marks": "[好奇 22]"}\n```')).toBe('嗯\n[好奇 22]');
  });

  it('没按格式、直接回了正文（网关不强制）：整段就是正文', () => {
    expect(replyTextOf('密码是 4821，别乱翻。\n\n[解锁手机]')).toBe('密码是 4821，别乱翻。\n\n[解锁手机]');
    expect(replyTextOf('好的 {笑}')).toBe('好的 {笑}');
  });

  it('对象外面的话一律不要：那是写漏出来的推算', () => {
    expect(replyTextOf('她问的是看展日期，我直接答。\n{"text": "还有九天", "marks": ""}')).toBe('还有九天');
    expect(replyTextOf('是你生日吧\n{"text": "是你生日吧"}')).toBe('是你生日吧');
  });

  it('marks 里只认方括号的暗号；写了别的话不要', () => {
    expect(replyTextOf('{"text": "等我一下", "marks": "none"}')).toBe('等我一下');
    expect(replyTextOf('{"text": "等我一下", "marks": "send a photo: [发图 东西|桌上的茶杯]"}')).toBe('等我一下\n[发图 东西|桌上的茶杯]');
  });

  it('截断的、连着写了两个对象的：把字段一个个抠出来', () => {
    expect(replyTextOf('{"text": "刚改完卷子，手都酸了\\n期末卷子比去年难一点，不知道学')).toBe('刚改完卷子，手都酸了 期末卷子比去年难一点，不知道学');
    expect(replyTextOf('{"text": "哈哈哈"}\n{"text": "开窗通通风吧"}')).toBe('哈哈哈\n\n开窗通通风吧');
  });

  it('marks 里忘了写方括号：补上括号认得出是暗号才要', () => {
    expect(replyTextOf('{"text": "一般回办公室坐会儿", "marks": "好奇 18"}')).toBe('一般回办公室坐会儿\n[好奇 18]');
    expect(replyTextOf('{"text": "等我一下", "marks": "nothing this turn"}')).toBe('等我一下');
  });

  it('正文里单个的换行当成同一条里的停顿：有句末标点直接接，没有隔一个空格；空行（两条）与暗号行前的换行不动', () => {
    expect(replyTextOf('{"text": "一般就去食堂对面那家小店。\\n你赶稿赶到几点了", "marks": ""}')).toBe('一般就去食堂对面那家小店。你赶稿赶到几点了');
    expect(replyTextOf('{"text": "快一百天了吧\\n你是不是又想问什么", "marks": ""}')).toBe('快一百天了吧 你是不是又想问什么');
    expect(replyTextOf('{"text": "收下了\\n\\n你才辛苦\\n吃东西了吗", "marks": ""}')).toBe('收下了\n\n你才辛苦 吃东西了吗');
    expect(replyTextOf('哦。\n[好奇 0]')).toBe('哦。\n[好奇 0]');
  });

  it('照着记录写了「[n] You:」名头的去掉', () => {
    expect(replyTextOf('[6] You: 周六下午，十九号')).toBe('周六下午，十九号');
    expect(replyTextOf('{"text": "You: 周六下午"}')).toBe('周六下午');
  });
});
