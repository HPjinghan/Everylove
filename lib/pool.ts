/**
 * 共享角色池（D-060）：公开的自创角色上传 Supabase，所有玩家的交友牌堆合入这一池。
 * - 读公开（anon 也可读，RLS：select using true）；写只限本人（owner_id）
 * - 只拉同语言的、不跨语言分发（D-248）；本地缓存在 store.sharedPool（5 分钟节流刷新）；离线用缓存
 * - 审核暂缺：Harper 后续接平台（发布仍过本地真人/IP 拦截，红线 #1/#4 的最低线）
 */

import { authConfigured, currentSession, getSupabase, signedInSession } from '@/lib/auth';
import { getLang } from '@/lib/i18n';
import type { Character } from '@/lib/types';
import { useAppStore } from '@/store/app-store';

const REFRESH_MS = 5 * 60_000;

/** 刷新共享池缓存（节流；排除自己的、预告卡） */
export async function refreshSharedPool(force = false): Promise<void> {
  if (!authConfigured()) return;
  const state = useAppStore.getState();
  if (!force && Date.now() - state.sharedPoolAt < REFRESH_MS) return;
  const sb = getSupabase();
  if (!sb) return;
  try {
    // 只拉同语言的（D-093 / D-248）：在服务器上按语言查——先拉最新 200 再在手机上筛，哪门语言的角色多了，别的语言就一个也刷不到
    const lang = getLang();
    const { data, error } = await sb
      .from('shared_characters')
      .select('id, owner_id, data')
      .or(lang === 'zh' ? 'data->>lang.eq.zh,data->>lang.is.null' : `data->>lang.eq.${lang}`)
      .order('updated_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    const mine = (await currentSession())?.user.id;
    const chars: Character[] = (data ?? [])
      .filter((r) => r.owner_id !== mine)
      .map((r) => ({ ...(r.data as Character), id: r.id as string, shared: true }))
      // 早期没打语言的按中文；服务器已按语言筛过，这里再兜一次
      .filter((c) => c.name && !c.teaser && (c.lang ?? 'zh') === lang);
    useAppStore.getState().setSharedPool(chars);
  } catch (e) {
    console.warn('[pool] 共享池刷新失败（用缓存）：', e);
  }
}

/** 发布/更新一个公开角色；未登录或失败返回 false */
export async function publishCharacter(c: Character): Promise<boolean> {
  const sb = getSupabase();
  const session = await signedInSession();
  if (!sb || !session) return false;
  const { error } = await sb.from('shared_characters').upsert({
    id: c.id,
    owner_id: session.user.id,
    data: poolPayload(c),
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.warn('[pool] 发布失败：', error);
    return false;
  }
  return true;
}

/** 共享池里的角色数据最大多少字符（D-203）：超了就不带传记 */
export const POOL_MAX_CHARS = 200_000;

/**
 * 入池前整理（D-203）：本机的图片（file://，网页版是本站 /_fs/ 下的，D-278）别的手机打不开——传记里这种图片块去掉；整份太大就不带传记（章节图片存储待 #36）。
 */
export function poolPayload(c: Character): Record<string, unknown> {
  const chapters = c.chapters?.map((ch) => ({ ...ch, blocks: ch.blocks.filter((b) => b.type === 'text' || !/^file:|\/_fs\//.test(b.uri)) }));
  const data: Record<string, unknown> = { ...c, shared: undefined, chapters };
  if (JSON.stringify(data).length > POOL_MAX_CHARS) {
    console.warn('[pool] 角色数据太大，不带传记上传：', c.id);
    return { ...data, chapters: undefined };
  }
  return data;
}

/** 转私密/删除：从共享池撤下 */
export async function unpublishCharacter(id: string): Promise<boolean> {
  const sb = getSupabase();
  if (!sb || !(await signedInSession())) return false;
  const { error } = await sb.from('shared_characters').delete().eq('id', id);
  return !error;
}

