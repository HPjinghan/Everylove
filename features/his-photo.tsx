/**
 * TA 发图（D-130 → D-135，Harper：「聊天里要允许生图，比如我给他点了外卖，他收到之后我要看个图」）：
 * - 她要看 / 东西刚送到（她的话或舞台提示里有「拍给我看」「送到」这类词）：随时可以发，不走主动那三道门；
 * - 主动拍一张：这一轮过了三道门（LV2+、10 条冷却、概率，lib/extras.ts）才把选项给模型，落了记冷却。
 * TA 写了 [发图 描述] 就先落一条「照片冲洗中」的图片消息，后台按角色画风生成（外出拍照同一条管线；她要看的扣她的流量、TA 主动拍的平台出，D-210），洗好回填；
 * 没洗出来标 failed、不重试。主动找她那条也可能带一张（lib/reach-out.ts applyMarkers）。
 */

import { buildHisPhotoPrompt, HIS_PHOTO_MARK, HIS_PHOTO_PATTERN, hisPhotoLines, hisPhotoOfferLines, parseHisPhotoPayload, PHOTO_REQUEST_PATTERN } from '@/content/prompts';
import { replyMarkers } from '@/core/markers';
import { ORDER, promptSections } from '@/core/prompt';
import { BONDED_CHAT } from '@/features/prompts';
import { extraEligible, extraOffered, himTurnCount } from '@/lib/extras';
import { uid } from '@/lib/format';
import { generateScenePhoto, imageKeyReady } from '@/lib/imagegen';
import type { ChatMessage, EngineContext } from '@/lib/types';
import { useAppStore } from '@/store/app-store';

/** 这一轮是她要看 / 东西送到（看她这句与舞台提示） */
export function photoRequested(ctx: Pick<EngineContext, 'userText'>): boolean {
  return PHOTO_REQUEST_PATTERN.test(ctx.userText);
}

promptSections.register({
  name: 'his-photo',
  modes: BONDED_CHAT,
  // 紧跟钱包
  order: ORDER.gameplay + 14,
  lines: (ctx) => (ctx.bond && imageKeyReady() ? hisPhotoLines() : []),
});
// 这一轮能不能主动拍一张（D-275）：选项逐轮在变，排在系统 prompt 最后
promptSections.register({
  name: 'his-photo-offer',
  turn: true,
  modes: BONDED_CHAT,
  order: ORDER.gameplay + 14,
  lines: (ctx, env) => {
    if (!ctx.bond || !imageKeyReady()) return [];
    return hisPhotoOfferLines(extraOffered(ctx.bond, ctx.character, 'photo', ctx.history, env.now.getTime()));
  },
});

replyMarkers.register({
  key: 'hisPhoto',
  mark: HIS_PHOTO_MARK,
  pattern: HIS_PHOTO_PATTERN,
  async apply({ scope, mode, ctx, value, unread, billing }) {
    const store = useAppStore.getState();
    const bond = scope.bondId ? store.bonds.find((b) => b.id === scope.bondId) : undefined;
    const { withHim, desc } = parseHisPhotoPayload(value ?? '');
    if (!bond || !desc || !imageKeyReady()) return;
    const now = Date.now();
    const requested = photoRequested(ctx);
    if (!requested && !extraEligible(bond, 'photo', bond.messages, now)) return;
    const id = uid('m');
    const msg: ChatMessage = { id, from: 'him', kind: 'image', text: '', caption: desc, at: now, mediaStatus: 'pending' };
    mode.append(scope, [msg], { unreadDelta: unread ? 1 : 0 });
    // 主动拍的才记冷却；她要的 / 送到的不占主动的额度
    if (!requested) useAppStore.getState().setExtraFired(bond.id, himTurnCount(useAppStore.getState().bonds.find((b) => b.id === bond.id)?.messages ?? []), now);
    // 生图约 10 s～1 min：不在这里等（D-173）——回合的 after 钩子（记忆 / 约定识别）与主动消息的锁不被拖住，洗好再回填
    void (async () => {
      try {
        // 她要看的、在她这一轮里拍的记她的账；TA 主动拍的、后台落的平台出（D-210）
        const uri = await generateScenePhoto(
          buildHisPhotoPrompt(ctx.character, { desc, withHim }),
          ctx.character,
          requested && billing === 'user' ? 'user' : 'house'
        );
        useAppStore.getState().patchMessage({ bondId: bond.id }, id, { imageUri: uri, mediaStatus: undefined });
      } catch (e) {
        console.warn('[his-photo] 照片没洗出来：', e);
        useAppStore.getState().patchMessage({ bondId: bond.id }, id, { mediaStatus: 'failed' });
      }
    })();
  },
});
