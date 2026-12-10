/**
 * 记忆整理（D-269）：模型出增 / 改 / 删操作，落到记忆上——编号按给它看的那张表、去重、两类各自封顶；
 * 事件簿只有最近几条常驻 prompt，更早的按她的话捞；删消息时进度下标一起挪。
 */
import { describe, expect, it } from 'vitest';

import { buildChatSystemPromptParts, EVENT_PREFIX, MEMORY_EVENTS_SHOWN, memoryBlockFor, memoryRecallLines } from '@/content/prompts';
import '@/features';
import { applyMemoryKeys, applyMemoryOps, capFacts, catchUpMemories, MEMORY_CATCHUP_QUIET_MS, MEMORY_MAX_EVENTS, MEMORY_MAX_FACTS, parseMemoryOps } from '@/lib/memory';
import type { BondMemory } from '@/lib/types';
import { useAppStore } from '@/store/app-store';
import { bondedCtx, NOW } from './fixtures';

const memoryOf = (facts: string[]): BondMemory => ({ facts, summary: '', summarizedUpTo: 0, factsUpTo: 0, updatedAt: 0 });

describe('parseMemoryOps', () => {
  it('认三种操作；认不出的、缺编号 / 缺文字的丢掉；没写 summary 是 null', () => {
    const r = parseMemoryOps(
      '```json\n{"ops":[{"op":"add","text":" [她] 她怕黑 "},{"op":"replace","n":2,"text":"[约定] 周五火锅"},{"op":"expire","n":3},{"op":"replace","text":"没编号"},{"op":"expire","n":0},{"op":"boom"},"x"]}\n```'
    );
    expect(r).toEqual({
      ops: [
        { op: 'add', text: '[她] 她怕黑' },
        { op: 'replace', n: 2, text: '[约定] 周五火锅' },
        { op: 'expire', n: 3 },
      ],
      summary: null,
    });
    expect(parseMemoryOps('{"ops":[],"summary":" 认识一个月了 "}')).toEqual({ ops: [], summary: '认识一个月了' });
    expect(parseMemoryOps('不是 JSON')).toBeNull();
  });
});

describe('applyMemoryOps', () => {
  const shown = ['[她] 她怕黑', '[约定] 2026-09-06 一起去咖啡馆', '[她] 她在赶稿'];
  it('新增 / 改写的放到最后；改的没写前缀沿用旧的；没前缀的新增算 [她]；删掉的没了', () => {
    const out = applyMemoryOps(shown, shown, [
      { op: 'replace', n: 3, text: '她交稿了，接了下一本' },
      { op: 'expire', n: 2 },
      { op: 'add', text: `${EVENT_PREFIX} 2026-09-06 一起去了街角咖啡馆，她准时到` },
      { op: 'add', text: '3. 她不吃香菜' },
    ]);
    expect(out).toEqual(['[她] 她怕黑', '[她] 她交稿了，接了下一本', `${EVENT_PREFIX} 2026-09-06 一起去了街角咖啡馆，她准时到`, '[她] 她不吃香菜']);
  });
  it('已有的再 add 不重复（空白 / 末尾标点不算差别）；编号超出范围的改当成新增、删当成没事', () => {
    expect(applyMemoryOps(shown, shown, [{ op: 'add', text: '[她] 她怕黑。' }])).toEqual(['[约定] 2026-09-06 一起去咖啡馆', '[她] 她在赶稿', '[她] 她怕黑。']);
    expect(applyMemoryOps(shown, shown, [{ op: 'expire', n: 9 }, { op: 'replace', n: 9, text: '[她] 她养了猫' }])).toEqual([...shown, '[她] 她养了猫']);
  });
  it('整理的这几秒里记忆被别处写过：编号按给模型看的那张表，按原文去现在的表里找', () => {
    const current = ['[节点] 2026-09-05 她把手机递给他看了', ...shown];
    expect(applyMemoryOps(current, shown, [{ op: 'expire', n: 1 }])).toEqual(['[节点] 2026-09-05 她把手机递给他看了', '[约定] 2026-09-06 一起去咖啡馆', '[她] 她在赶稿']);
  });
  it('两类各自封顶：事件簿丢最早的；核心事实先丢最早的 [她]，约定留着', () => {
    const events = Array.from({ length: MEMORY_MAX_EVENTS + 3 }, (_, i) => `${EVENT_PREFIX} e${i}`);
    const core = ['[约定] 周五火锅', ...Array.from({ length: MEMORY_MAX_FACTS + 1 }, (_, i) => `[她] f${i}`)];
    const out = capFacts([...core, ...events]);
    expect(out.filter((f) => f.startsWith(EVENT_PREFIX))).toHaveLength(MEMORY_MAX_EVENTS);
    expect(out).not.toContain(`${EVENT_PREFIX} e2`);
    expect(out).toContain(`${EVENT_PREFIX} e3`);
    expect(out.filter((f) => !f.startsWith(EVENT_PREFIX))).toHaveLength(MEMORY_MAX_FACTS);
    expect(out).toContain('[约定] 周五火锅');
    expect(out).not.toContain('[她] f1');
  });
});

describe('事件簿进 prompt', () => {
  const events = [
    '2026-08-20 她面试游戏公司第三次没过，哭了一会儿',
    '2026-08-22 沈之言说他周末回老家看母亲',
    ...Array.from({ length: MEMORY_EVENTS_SHOWN }, (_, i) => `2026-09-0${i + 1} 平常的一天 ${i}`),
  ];
  const memory = memoryOf(['[她] 她怕黑', ...events.map((e) => `${EVENT_PREFIX} ${e}`)]);
  it('常驻的只有最近几条；[事] 不混进「关于她」', () => {
    const block = memoryBlockFor(memory).join('\n');
    expect(block).toContain('- About her: 她怕黑');
    expect(block).toContain(`- What happened lately: ${events.slice(-MEMORY_EVENTS_SHOWN).join('; ')}`);
    expect(block).not.toContain('面试');
  });
  it('更早的按她这句话捞出来，放在「这一轮」那块；没提到就不捞；日期不参与比对', () => {
    const bond = { ...bondedCtx.bond!, memory };
    const hit = memoryRecallLines({ bond, userText: '我又去面试了', history: [] });
    expect(hit[0]).toContain('[It comes back to you]');
    expect(hit.slice(1)).toEqual(['- 2026-08-20 她面试游戏公司第三次没过，哭了一会儿']);
    expect(memoryRecallLines({ bond, userText: '晚安', history: [] })).toEqual([]);
    expect(memoryRecallLines({ bond, userText: '08-22 那天', history: [] })).toEqual([]);
    const parts = buildChatSystemPromptParts({ ...bondedCtx, bond, userText: '你母亲身体还好吗' }, NOW);
    expect(parts.turn).toContain('沈之言说他周末回老家看母亲');
    expect(parts.dynamic).not.toContain('回老家');
  });
});

describe('事件簿的检索词（D-273）', () => {
  const E1 = `${EVENT_PREFIX} 2026-08-03 她妈妈住院做了胆囊手术`;
  const E2 = `${EVENT_PREFIX} 2026-08-05 她养的三花猫年糕去了宠物医院`;
  it('整理结果里的 keys 认下来：压成一行、限长；没写就没有', () => {
    const r = parseMemoryOps(`{"ops":[{"op":"add","text":"${E1}","keys":" 我妈  出院\\n医院 "},{"op":"add","text":"[她] 她怕黑"},{"op":"replace","n":1,"text":"${E2}","keys":123}]}`);
    expect(r?.ops).toEqual([
      { op: 'add', text: E1, keys: '我妈 出院 医院' },
      { op: 'add', text: '[她] 她怕黑' },
      { op: 'replace', n: 1, text: E2 },
    ]);
  });
  it('检索词跟着那条事：新增 / 改写的记下，条目没了的丢掉，不是事件簿的不留', () => {
    const ops = parseMemoryOps(`{"ops":[{"op":"add","text":"${E1}","keys":"我妈 出院"},{"op":"add","text":"[她] 她怕黑","keys":"黑"}]}`)!.ops;
    const facts = applyMemoryOps([], [], ops);
    const keys = applyMemoryKeys(undefined, facts, [], ops);
    expect(keys).toEqual({ [E1]: '我妈 出院' });
    // 第 1 条改写：旧的检索词丢掉、新的记在新原文上；没带 keys 的改写不留旧词
    const again = parseMemoryOps(`{"ops":[{"op":"replace","n":1,"text":"${E2}","keys":"猫咪 不舒服"}]}`)!.ops;
    const facts2 = applyMemoryOps(facts, facts, again);
    expect(applyMemoryKeys(keys, facts2, facts, again)).toEqual({ [E2]: '猫咪 不舒服' });
    const gone = parseMemoryOps('{"ops":[{"op":"expire","n":1}]}')!.ops;
    expect(applyMemoryKeys(keys, applyMemoryOps(facts, facts, gone), facts, gone)).toBeUndefined();
  });
  it('她换个说法提起也想得起来；检索词不进 prompt', () => {
    const filler = Array.from({ length: MEMORY_EVENTS_SHOWN }, (_, i) => `${EVENT_PREFIX} 2026-09-0${i + 1} 平常的一天 ${i}`);
    const plain = memoryOf([E1, E2, ...filler]);
    const keyed: BondMemory = { ...plain, keys: { [E1]: '我妈 出院 医院 开刀', [E2]: '猫咪 不舒服 看病' } };
    const ask = (memory: BondMemory, userText: string) => memoryRecallLines({ bond: { ...bondedCtx.bond!, memory }, userText, history: [] }).slice(1);
    expect(ask(plain, '我妈出院了')).toEqual([]);
    expect(ask(keyed, '我妈出院了')).toEqual(['- 2026-08-03 她妈妈住院做了胆囊手术']);
    expect(ask(keyed, '猫咪好像又不舒服')).toEqual(['- 2026-08-05 她养的三花猫年糕去了宠物医院']);
    expect(ask(keyed, '晚安')).toEqual([]);
    const parts = buildChatSystemPromptParts({ ...bondedCtx, bond: { ...bondedCtx.bond!, memory: keyed }, userText: '我妈出院了' }, NOW);
    expect([parts.stable, parts.dynamic, parts.turn].join('\n')).not.toContain('开刀');
  });
});

describe('补整理（回前台）', () => {
  it('攒了几轮没整理、会话静够久的才整理；刚说过话的不动', async () => {
    useAppStore.getState().resetAll();
    const bondId = useAppStore.getState().createBond({ characterId: 'shen-zhiyan', name: '沈之言', nickname: '小满' });
    const at = NOW.getTime();
    useAppStore.getState().appendBond(bondId, [
      { id: 'q1', from: 'me', kind: 'text', text: '我下周要搬家', at },
      { id: 'a1', from: 'him', kind: 'text', text: '搬去哪', at: at + 1 },
      { id: 'q2', from: 'me', kind: 'text', text: '城东，离公司近', at: at + 2 },
    ]);
    // 没有可用的引擎：整理静默失败，返回 0；这里只验门槛
    expect(await catchUpMemories(at + 60_000)).toBe(0);
    expect(useAppStore.getState().bonds.find((b) => b.id === bondId)!.memory?.factsUpTo ?? 0).toBe(0);
    expect(await catchUpMemories(at + MEMORY_CATCHUP_QUIET_MS + 60_000)).toBe(0);
  });
});

describe('删消息时记忆进度下标一起挪', () => {
  it('删了进度之前的一条，factsUpTo / summarizedUpTo 各减一；之后的不动', () => {
    useAppStore.getState().resetAll();
    const bondId = useAppStore.getState().createBond({ characterId: 'shen-zhiyan', name: '沈之言', nickname: '小满' });
    const bond = () => useAppStore.getState().bonds.find((b) => b.id === bondId)!;
    const base = bond().messages.length;
    useAppStore.getState().appendBond(bondId, [
      { id: 'x1', from: 'me', kind: 'text', text: '1', at: 1 },
      { id: 'x2', from: 'him', kind: 'text', text: '2', at: 2 },
      { id: 'x3', from: 'me', kind: 'text', text: '3', at: 3 },
    ]);
    useAppStore.getState().setBondMemory(bondId, { facts: [], summary: '', summarizedUpTo: base + 1, factsUpTo: base + 2, updatedAt: 0 });
    useAppStore.getState().deleteMessage({ bondId }, 'x1');
    expect(bond().memory?.summarizedUpTo).toBe(base);
    expect(bond().memory?.factsUpTo).toBe(base + 1);
    useAppStore.getState().deleteMessage({ bondId }, 'x3');
    expect(bond().memory?.factsUpTo).toBe(base + 1);
  });
});
