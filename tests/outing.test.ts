/**
 * 跑团式外出（D-254）：按说话人分行 / 拆回说话人 / 安静的地方算不算出声 / 营业与时段 / 这会儿谁在 / 多人场的主持人 prompt。
 */
import { beforeEach, describe, expect, it } from 'vitest';

import '@/features';

import { BEAT_AFTER, buildChatSystemPrompt, buildChatSystemPromptParts, messageContextText, outingBeatLines, placeRuleLines, sceneQuietLines } from '@/content/prompts';
import { PLACES, placeById } from '@/content/places';
import { beats, speakerSegments, splitBeats } from '@/lib/engine';
import { setLang } from '@/lib/i18n';
import { spokeAloud, toSceneMessage } from '@/lib/outing';
import { dayPartOf, featuredPlace, isOpen, presenceAt, sceneFor } from '@/lib/presence';
import type { ChatMessage, EngineContext } from '@/lib/types';
import { useAppStore } from '@/store/app-store';
import { custom, me, NOW, seed } from './fixtures';

const him = (text: string): ChatMessage => ({ id: 'm', from: 'him', kind: 'text', text, at: 0 });

beforeEach(() => {
  useAppStore.getState().resetAll();
});

describe('按说话人分行', () => {
  it('旁白、纸条、名字各开一段；没记号的行接在上一段', () => {
    const out = speakerSegments('（推了推眼镜）嗯，来了。\n旁白：管理员抬头看了一眼。\n纸条：别出声\n沈之言（纸条）：写给你的\n接着写', ['沈之言']);
    expect(out).toEqual(['（推了推眼镜）嗯，来了。', '旁白：管理员抬头看了一眼。', '纸条：别出声', '沈之言（纸条）：写给你的 接着写']);
  });

  it('模型替她说的行不落屏（D-270）：她的昵称 / She / 你 开头的行连同后面没记号的行丢掉，暗号行留着', () => {
    const raw = '沈之言：（抬头）来了？\n小满：嗯，刚到\n（坐下）\n周叙：（挪了挪椅子）\nShe: hi\n你：好\n[好奇 周叙 22]';
    expect(speakerSegments(raw, ['沈之言', '周叙'], ['小满', 'She', '你'])).toEqual(['沈之言：（抬头）来了？', '周叙：（挪了挪椅子） [好奇 周叙 22]']);
    // 在场的人恰好和她同名：按在场的人算
    expect(speakerSegments('小满：你好', ['小满'], ['小满'])).toEqual(['小满：你好']);
    // 不传她的名字 = 老样子
    expect(speakerSegments('沈之言：来了？\n小满：嗯', ['沈之言'])).toEqual(['沈之言：来了？ 小满：嗯']);
  });

  it('一条气泡最多一个动作 + 一段话（D-256）', () => {
    expect(beats('（推了推眼镜）嗯，来了。（笑了一下）你今天怎么这么早？')).toEqual(['（推了推眼镜）嗯，来了。', '（笑了一下）你今天怎么这么早？']);
    // 收尾的动作跟着前一句；连着两个动作各成一条
    expect(beats('好啊（笑）')).toEqual(['好啊（笑）']);
    expect(beats('（愣住）（低头）……嗯')).toEqual(['（愣住）', '（低头）……嗯']);
    expect(beats('嗯，来了。你坐。')).toEqual(['嗯，来了。你坐。']);
    expect(beats('Hey. (smiles) You came early.')).toEqual(['Hey.', '(smiles) You came early.']);
  });

  it('拆完带回说话人；旁白纸条不拆；话里的冒号不当名字；超上限同一段并回去不丢字', () => {
    const names = ['沈之言', '江野'];
    expect(splitBeats(['沈之言：（抬头）你来了。（笑）坐吧', '旁白：（门响）有人进来了。（风）'], 8, names)).toEqual([
      '沈之言：（抬头）你来了。',
      '沈之言：（笑）坐吧',
      '旁白：（门响）有人进来了。（风）',
    ]);
    expect(splitBeats(['嗯：（笑）你看（指）那边'], 8, names)).toEqual(['嗯：', '（笑）你看', '（指）那边']);
    expect(splitBeats(['（a）一（b）二（c）三', '旁白：雨停了'], 3, names)).toEqual(['（a）一', '（b）二（c）三', '旁白：雨停了']);
  });

  it('一人场旁白里混进 TA 的动作和话：从第一个括号起算 TA 的；半角括号的中文动作换成全角（D-257）', () => {
    const raw =
      '旁白：广场上只剩池底的灯还亮着，街角便利店的光斜斜照过来。 (我一抬头，手里的吉他差点滑下去，赶紧用胳膊圈住) 哎？pat？这么晚你怎么在这儿！';
    expect(splitBeats(speakerSegments(raw, ['洛小满']), 5, ['洛小满'], true)).toEqual([
      '旁白：广场上只剩池底的灯还亮着，街角便利店的光斜斜照过来。',
      '（我一抬头，手里的吉他差点滑下去，赶紧用胳膊圈住）哎？pat？这么晚你怎么在这儿！',
    ]);
    // 多人场分不清是谁的，照旧整行旁白
    expect(splitBeats(['旁白：灯亮着。（笑）你来了'], 8, ['a', 'b'])).toEqual(['旁白：灯亮着。（笑）你来了']);
    // 截图里第二条：两个动作两段话 → 两条
    expect(
      beats('(我愣了一下，又笑出声) 哈哈哈你还真带了吃的啊！ (我蹲下来，往地上撒) 来来来，你往那边撒')
    ).toEqual(['（我愣了一下，又笑出声）哈哈哈你还真带了吃的啊！', '（我蹲下来，往地上撒）来来来，你往那边撒']);
  });

  it('拆回说话人：旁白 / 一人场的纸条 / 多人场的名字与纸条', () => {
    const names = { 沈之言: 'a', 江野: 'b' };
    expect(toSceneMessage(him('旁白：下雨了'), names)).toMatchObject({ speaker: 'narrator', text: '下雨了' });
    expect(toSceneMessage(him('纸条：别出声'), names, 'a')).toMatchObject({ note: true, text: '别出声' });
    const solo = toSceneMessage(him('沈之言：你好'), names, 'a');
    expect(solo.text).toBe('你好');
    expect(solo.speaker).toBeUndefined();
    expect(toSceneMessage(him('江野（纸条）：笨蛋'), names)).toMatchObject({ speaker: 'b', speakerName: '江野', note: true, text: '笨蛋' });
    expect(toSceneMessage(him('等一下：你看'), names).text).toBe('等一下：你看');
  });

  it('多人场里她对某一位说的话 / 纸条带上对象（D-255）', () => {
    const her = (extra: Partial<ChatMessage>): ChatMessage => ({ id: 'h', from: 'me', kind: 'text', text: '你也来啦', at: 0, ...extra });
    expect(messageContextText(her({}))).toBe('你也来啦');
    expect(messageContextText(her({ toId: 'b', toName: '江野' }))).toBe('(to 江野) 你也来啦');
    expect(messageContextText(her({ toId: 'b', toName: '江野', note: true }))).toBe('(She passes a note to 江野: "你也来啦")');
    expect(spokeAloud(messageContextText(her({ toId: 'b', toName: '江野', note: true })))).toBe(false);
  });

  it('安静的地方：只有括号里的动作不算出声', () => {
    expect(spokeAloud('（悄悄比了个手势）')).toBe(false);
    expect(spokeAloud('(She passes a note: "hi")')).toBe(false);
    expect(spokeAloud('（小声）你也来啦')).toBe(true);
  });
});

describe('营业、时段与在场的人', () => {
  it('营业时间跨过午夜；时段；打烊用关门的样子', () => {
    const at = (h: number) => new Date(2026, 9, 27, h, 30);
    const bookstore = placeById('bookstore')!;
    expect(isOpen(bookstore, at(1))).toBe(true);
    expect(isOpen(bookstore, at(3))).toBe(false);
    expect(dayPartOf(at(8))).toBe('morning');
    expect(dayPartOf(at(23))).toBe('night');
    const cafe = placeById('cafe')!;
    expect(sceneFor(cafe, at(23))).toBe(cafe.closedScene ?? cafe.scene);
  });

  it('十二个地点都有规矩、容量与现成动作', () => {
    expect(PLACES).toHaveLength(12);
    for (const p of PLACES) {
      expect(['duo', 'group', 'quiet', 'cinema']).toContain(p.rule);
      expect(p.capacity).toBeGreaterThan(0);
      expect(p.actions.length).toBeGreaterThan(0);
    }
  });

  it('这会儿谁在：同一个小时里稳定，不超过容量，只在开着的地方', () => {
    const d = new Date(2026, 9, 27, 15, 10);
    const a = presenceAt(d);
    expect(presenceAt(new Date(2026, 9, 27, 15, 50))).toEqual(a);
    for (const [id, people] of Object.entries(a)) {
      const place = placeById(id)!;
      expect(isOpen(place, d)).toBe(true);
      expect(people.length).toBeLessThanOrEqual(place.capacity);
      expect(people.every((p) => !p.known)).toBe(true); // 还没有羁绊，全是陌生人
    }
  });
});

describe('桌面外出小组件挑哪个地点（D-262）', () => {
  const at = new Date(2026, 9, 27, 15, 0).getTime();
  it('她正在的那场 > TA 在等她 > 今天晚些有约 > 有认识的人在的 > 广场', () => {
    const presence = { park: [{ characterId: 'x', known: false }, { characterId: 'y', known: false }], cafe: [{ characterId: 'z', known: true }] };
    const waiting = { placeId: 'bookstore', characterId: 'b1', at: at + 10 * 60_000 };
    const later = { placeId: 'cinema', characterId: 'b2', at: at + 4 * 3600_000 };
    expect(featuredPlace({ now: at, presence, plans: [waiting], sessionPlaceId: 'seaside' })).toMatchObject({ kind: 'here', place: { id: 'seaside' } });
    expect(featuredPlace({ now: at, presence, plans: [later, waiting] })).toMatchObject({ kind: 'waiting', characterId: 'b1', place: { id: 'bookstore' } });
    expect(featuredPlace({ now: at, presence, plans: [later] })).toMatchObject({ kind: 'planned', characterId: 'b2', at: later.at });
    expect(featuredPlace({ now: at, presence, plans: [] })).toMatchObject({ kind: 'people', place: { id: 'cafe' }, n: 1 });
    expect(featuredPlace({ now: at, presence: {}, plans: [] })).toMatchObject({ kind: 'empty', place: { id: 'plaza' } });
  });
});

describe('这一轮的提示（D-270）', () => {
  const her = (text: string, i: number): ChatMessage => ({ id: `u${i}`, from: 'me', kind: 'text', text, at: i });
  const line = (name: string, text: string, i: number): ChatMessage => ({ id: `h${i}`, from: 'him', kind: 'text', text, at: i, speaker: name, speakerName: name });

  it('场面推一小步：她只回了很短的一句、没问什么时才给，隔一句一次；长句、问话、动作不给；一人场与多人场各一种说法', () => {
    // history 含她这一句（她的话先落会话再让 TA 回）
    const hist = (count: number) => Array.from({ length: count }, (_, i) => her(`第 ${i} 句`, i));
    const even = BEAT_AFTER % 2 === 0 ? BEAT_AFTER : BEAT_AFTER + 1;
    expect(outingBeatLines({ history: hist(even), userText: '嗯' })[0]).toContain('[A beat] You two have stayed');
    expect(outingBeatLines({ history: hist(even), userText: '(to 沈之言) 好' }, true)[0]).toContain('旁白：');
    expect(outingBeatLines({ history: hist(2), userText: '嗯' })).toEqual([]);
    expect(outingBeatLines({ history: hist(even + 1), userText: '嗯' })).toEqual([]);
    expect(outingBeatLines({ history: hist(even), userText: '你觉得呢？' })).toEqual([]);
    expect(outingBeatLines({ history: hist(even), userText: '（点头）' })).toEqual([]);
    expect(outingBeatLines({ history: hist(even), userText: '其实我有点怕交不上，编辑今天又催了' })).toEqual([]);
  });

  it('久没出声的那位：最近八条有名有姓的话里一句没有 TA 才提；她点名对谁说的这一轮不提', () => {
    const cast = [
      { characterId: 'a', name: '沈之言', identity: '', persona: '' },
      { characterId: 'b', name: '周叙', identity: '', persona: '' },
    ];
    const talk = Array.from({ length: 8 }, (_, i) => line('沈之言', `话 ${i}`, i));
    expect(sceneQuietLines({ cast, history: talk, userText: '这咖啡好苦' })[0]).toContain("[Someone's been quiet] 周叙");
    expect(sceneQuietLines({ cast, history: talk, userText: '(to 沈之言) 这咖啡好苦' })).toEqual([]);
    expect(sceneQuietLines({ cast, history: talk.slice(0, 7), userText: '这咖啡好苦' })).toEqual([]);
    expect(sceneQuietLines({ cast, history: [...talk.slice(0, 7), line('周叙', '嗯', 9)], userText: '这咖啡好苦' })).toEqual([]);
    expect(sceneQuietLines({ cast: cast.slice(0, 1), history: talk, userText: '这咖啡好苦' })).toEqual([]);
  });

  it('两条提示都在「这一轮」那块（排在系统 prompt 最后），不在前面两块里', () => {
    const cast = [
      { characterId: seed.id, name: '沈之言', identity: seed.identity, persona: '温润的讲师。' },
      { characterId: custom.id, name: custom.name, identity: custom.identity, persona: '嘴硬心软。' },
    ];
    const history = [...Array.from({ length: 8 }, (_, i) => line('沈之言', `话 ${i}`, i)), ...Array.from({ length: 4 }, (_, i) => her(`第 ${i} 句`, 20 + i))];
    const ctx: EngineContext = { character: seed, mode: 'scene', me, cast, outing: { placeName: '街角咖啡馆', scene: '靠窗的位置。', kind: 'group' }, history, userText: '嗯' };
    const parts = buildChatSystemPromptParts(ctx, NOW);
    expect(parts.turn).toContain('[A beat]');
    expect(parts.turn).toContain("[Someone's been quiet]");
    expect(`${parts.stable}\n${parts.dynamic}`).not.toContain('[A beat]');
  });
});

describe('多人场的主持人', () => {
  it('人设都在【People here】里，没有一人场的「你是谁」；安静的地方带规矩', () => {
    const ctx: EngineContext = {
      character: seed,
      mode: 'scene',
      me,
      cast: [
        { characterId: seed.id, name: '沈之言', identity: seed.identity, persona: '温润的讲师。', knows: { stage: 'starting to care', nickname: '小满', memory: ['她怕黑'] } },
        { characterId: custom.id, name: custom.name, identity: custom.identity, persona: '嘴硬心软。' },
      ],
      outing: { placeName: '图书馆自习室', scene: '长桌、台灯、「请保持安静」。', kind: 'group', rule: 'quiet', npc: '图书管理员', strikes: 1 },
      history: [],
      userText: '（坐下）',
    };
    const sys = buildChatSystemPrompt(ctx, NOW);
    expect(sys).toMatchSnapshot();
    expect(sys).not.toContain('[Who you are]');
    expect(sys).toContain('[People here]');
    expect(sys).toContain("Doesn't know her");
    expect(placeRuleLines(ctx.outing, true).join('\n')).toContain('shushed 1 time');
  });
});

describe('外出的写法按语言分（D-284）', () => {
  const sys = (lang: 'zh' | 'en' | 'ja' | 'ko', mode: 'outing' | 'scene') => {
    setLang(lang);
    const ctx: EngineContext =
      mode === 'outing'
        ? { character: seed, mode, me, outing: { placeName: '街角咖啡馆', scene: '靠窗的位置。', kind: 'date' }, history: [], userText: '嗯' }
        : { character: seed, mode, me, cast: [{ characterId: seed.id, name: '沈之言', identity: seed.identity, persona: '温润的讲师。' }], outing: { placeName: '街角咖啡馆', scene: '靠窗的位置。', kind: 'group' }, history: [], userText: '嗯' };
    return buildChatSystemPrompt(ctx, NOW);
  };

  it('别的语言写明每一样都用哪门语言（地点的描写是中文笔记，旁白会跟着写成中文）；中文界面没有这一行', () => {
    for (const mode of ['outing', 'scene'] as const) {
      expect(sys('en', mode), mode).toContain('Everything you write is in English');
      expect(sys('ja', mode), mode).toContain('Everything you write is in Japanese');
      expect(sys('ko', mode), mode).toContain('Everything you write is in Korean');
      expect(sys('zh', mode), mode).not.toContain('Everything you write is in');
    }
  });

  it('（）里她是「你」：中文给中文例句，英文给英文例句——英文界面的这一行里没有中文例句', () => {
    expect(sys('zh', 'outing')).toContain('（把杯子往你那边推了推）, never （把杯子往她那边推了推）');
    const en = sys('en', 'outing');
    expect(en).toContain('（slides the cup toward you）, never （slides the cup toward her）');
    expect(en).not.toContain('把杯子往');
    expect(sys('en', 'scene')).toContain('（slides the cup toward you）');
  });

  it('日 / 韩不点「彼女 / 그녀」的名（一提反而会写出来）', () => {
    for (const lang of ['ja', 'ko'] as const) {
      for (const mode of ['outing', 'scene'] as const) {
        expect(sys(lang, mode), `${lang} ${mode}`).toContain('she is "you", never "she"');
        expect(sys(lang, mode), `${lang} ${mode}`).not.toMatch(/彼女|그녀/);
      }
    }
  });
});
