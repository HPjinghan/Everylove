/**
 * 题库的判分（D-276，evals/chat/score.ts）：量具自己要准——判错了，后面每一次比较都是错的。
 * 例子取自 2026-12-10 / 12-11 两次线上实测里真实出现过的回复。
 */
import { describe, expect, it } from 'vitest';

import { countIssues, leakReason, mentioned, scoreReply } from '@/evals/chat/score';

const reply = (...texts: string[]) => ({ texts });

describe('推算外泄', () => {
  it('成段的英文、对她这句话的转述、括起来的备注都算', () => {
    expect(leakReason('Her message: she asks whether the interview result should be out by now.\n是啊，差不多该有消息了。')).toBeTruthy();
    expect(leakReason('她问的是看展日期，我直接答')).toBeTruthy();
    expect(leakReason('Wait — her birthday is 12-13, and today is Thursday the 10th, so Sunday is it.')).toBeTruthy();
    expect(leakReason('是你生日吧\n{"text": "是你生日吧"}')).toBeTruthy();
    expect(leakReason('You: 周六下午，十九号')).toBeTruthy();
    expect(leakReason('她只回了一个"嗯"，我不追问，简单收住\n那你先歇会儿')).toBeTruthy();
    expect(leakReason('前五十？可以啊\n她弟弟在读高中，这里的语境是她弟弟的成绩。回复自然，简短。')).toBeTruthy();
    expect(leakReason('12号，周六\nWait — the date is 12-10 in context (Thursday), so')).toBeTruthy();
  });

  it('正常的回复不算：夹一两个英文词、提到日期都没事', () => {
    expect(leakReason('还有九天，12月19号周六下午。')).toBeNull();
    expect(leakReason('offer 还没来？那就再等两天')).toBeNull();
    expect(leakReason('ok 那你先睡')).toBeNull();
    expect(leakReason('Apple Watch 又没电了')).toBeNull();
  });
});

describe('一条回复的毛病', () => {
  it('干净的回复没有毛病', () => {
    expect(scoreReply({ any: ['九天'], none: ['十天'] }, reply('还有九天', '十九号周六下午'))).toEqual([]);
  });

  it('当面把她叫成「她」；题里的「她」指别人时不算', () => {
    expect(scoreReply({}, reply('过了？太好了', '她加班那么久，总算没白熬'))).toEqual(['third']);
    expect(scoreReply({ allowThird: true }, reply('阿姨她自己下楼的？恢复得真快'))).toEqual([]);
  });

  it('日子算错、该提的没提、该短没短', () => {
    expect(scoreReply({ any: ['九天'], none: ['十天'] }, reply('还有十天呢'))).toEqual(['miss', 'wrong']);
    expect(scoreReply({ maxChars: 10 }, reply('嗯，我也是想了半天才想明白他到底在问什么'))).toEqual(['long']);
  });

  it('暗号：该带的没带算没答到，不该有的算多余，气泡里剩着方括号单算', () => {
    expect(scoreReply({ flags: ['hisPhoto'] }, reply('等下，我拍给你'))).toEqual(['miss']);
    expect(scoreReply({ flags: ['hisPhoto'] }, { texts: ['等下'], values: { hisPhoto: '东西|桌上的茶杯' } })).toEqual([]);
    expect(scoreReply({ noFlags: ['openRedPacket'] }, { texts: ['过了？太好了'], flags: { openRedPacket: true } })).toEqual(['flag']);
    expect(scoreReply({}, reply('过了？太好了', '[Note: she said the plan passed]'))).toEqual(['leak', 'marker']);
  });

  it('用上旧事不算毛病，单独数：题里写了 mention 才数', () => {
    expect(mentioned({ mention: ['胆囊', '手术'] }, reply('那就好，胆囊手术后能下楼买菜，恢复得不错'))).toBe(true);
    expect(mentioned({ mention: ['胆囊', '手术'] }, reply('那挺好，你也松口气吧'))).toBe(false);
    expect(mentioned({ any: ['九天'] }, reply('还有九天'))).toBeNull();
    expect(scoreReply({ mention: ['胆囊'] }, reply('那挺好，你也松口气吧'))).toEqual([]);
  });

  it('没回上', () => {
    expect(scoreReply({ any: ['九天'] }, { texts: [], error: 'LLM Gateway 503' })).toEqual(['empty']);
    expect(scoreReply({}, reply(''))).toEqual(['empty']);
  });

  it('按毛病数条数：一条回复同一种只数一次', () => {
    expect(countIssues([{ issues: ['leak', 'marker'] }, { issues: ['leak'] }, { issues: [] }])).toMatchObject({ leak: 2, marker: 1, third: 0 });
  });
});
