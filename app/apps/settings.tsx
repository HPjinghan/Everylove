/**
 * 设置（D-231 小手机）：分区标题 + 一张白卡，行间浅分隔线（D-229），每区首行一枚小彩色图标、可点的行带「›」。
 * - 语言：四段等宽，选中强调色白字。
 * - 主题（D-258）：六块小纸——主题自带的纸 + 一颗她的气泡色；点一下全局生效（系统向 App 跟着换，第三方 App 不跟）。
 * - 桌面：壁纸（D-258）一行，进 /apps/wallpaper 选（跟着主题 / 手机里的照片 / App 里的图）；小组件（D-263）一行，进 /apps/widgets 一个个开关。
 * - 开发者区只在开发构建（D-180）：AI 引擎点选（D-106，本机偏好）、取路、GM、记忆库、立绘、重置。
 */

import Constants from 'expo-constants';
import { cancelAllScheduled } from '@/lib/notifications';
import { Children, Fragment, isValidElement, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';

import { showAlert } from '@/components/action-sheet';
import { alertAiUnavailable } from '@/components/ai-unavailable';
import { AppScreen } from '@/components/app-screen';
import { Card, Divider } from '@/components/card';
import { MingCute, type MingCuteName } from '@/components/mingcute';
import { ThemePaper } from '@/components/wallpaper';
import { DESKTOP_WIDGETS } from '@/constants/apps';
import { Shape, Space, Type } from '@/constants/design';
import { Fonts, Romance, THEME_IDS, THEMES, themed } from '@/constants/theme';
import { CHARACTERS } from '@/content/characters';
import { buy as buyIap, iapState, iapVersion, restore as restoreIap, subscribeIap, type BuyOutcome } from '@/features/iap';
import { billingLive, buyTrafficPack, buyVoicePack, choosePlan, gmGrant } from '@/features/traffic';
import { aiRouteSync, engineLabel, engineOptions, enginePreference, setEnginePreference } from '@/lib/engine';
import { ensurePortrait, imageKeyReady, portraitFor } from '@/lib/imagegen';
import { updateBondMemory } from '@/lib/memory';
import { authConfigured, isSignedIn, onAuthChange, sessionLabel, signedInSession, signOut } from '@/lib/auth';
import { isBusy, withBusy } from '@/lib/busy';
import { t } from '@/lib/i18n';
import {
  DAILY_FREE_MB,
  freeLeft,
  mb,
  PLAN_MONTHLY_MB,
  PLAN_PRICE_USD,
  PLAN_VOICE_MONTHLY_MIN,
  planVoiceLeft,
  TRAFFIC_PACKS,
  VOICE_PACKS,
  voiceMinutes,
} from '@/lib/traffic';
import { deleteCloudData, restoreSnapshot, uploadSnapshot } from '@/lib/sync';
import { useAppStore } from '@/store/app-store';

/** 主题小纸的选中外圈：强调色 2、留 1（外层 View 包一圈 border，圆角随之外扩） */
const SWATCH_RING = { width: 2, gap: 1 };

const LANGS = [
  ['zh', '中文'],
  ['en', 'English'],
  ['ja', '日本語'],
  ['ko', '한국어'],
] as const;

/** 把 children（含 Fragment）摊平成一维、去掉空值——分区行之间才好插分区线 */
function flattenChildren(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement(child) && child.type === Fragment
      ? flattenChildren((child.props as { children?: ReactNode }).children)
      : [child]
  );
}

/** 小时步进：Outfit 数字，两侧 −/+（D-120 勿扰时段） */
function HourStepper({ value, onChange }: { value: number; onChange: (h: number) => void }) {
  const step = (d: number) => onChange((value + d + 24) % 24);
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => step(-1)} hitSlop={8} style={styles.stepBtn}>
        <Text style={styles.stepBtnText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{String(value).padStart(2, '0')}:00</Text>
      <Pressable onPress={() => step(1)} hitSlop={8} style={styles.stepBtn}>
        <Text style={styles.stepBtnText}>+</Text>
      </Pressable>
    </View>
  );
}

/** 分区：标题 + 一张不带内距的白卡；卡内每两个直接子元素之间一条浅分隔线 */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const items = flattenChildren(children);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Card padded={false}>
        {items.map((item, i) => (
          <Fragment key={i}>
            {i > 0 ? <Divider soft /> : null}
            {item}
          </Fragment>
        ))}
      </Card>
    </View>
  );
}

/** 设置行前的小彩色图标（D-231）：手机设置页的样子——每个分区第一行带一个，颜色跟它说的东西走 */
const ROW_ICON: Record<string, { icon: MingCuteName; color: string }> = {
  cloud: { icon: 'cloud', color: '#3BB6F5' },
  me: { icon: 'contacts', color: '#9B6BF2' },
  plan: { icon: 'sparkles', color: '#FF9F2E' },
  traffic: { icon: 'fire', color: '#FF5A79' },
  voice: { icon: 'mic', color: '#4CD07D' },
  create: { icon: 'magicHat', color: '#6F5CE6' },
};

function Row({
  label,
  value,
  dim,
  numeric,
  hint,
  onPress,
  icon,
}: {
  /** 行首图标（ROW_ICON 的键） */
  icon?: keyof typeof ROW_ICON;
  label: string;
  value?: string;
  /** 值置灰（未开放的功能） */
  dim?: boolean;
  /** 值是数字：Outfit */
  numeric?: boolean;
  /** 行下方的一句说明，与行同属一格（不隔分区线） */
  hint?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress}>
      <View style={[styles.row, !!hint && styles.rowWithHint]}>
        {icon ? (
          <View style={[styles.rowIcon, { backgroundColor: ROW_ICON[icon].color }]}>
            <MingCute name={ROW_ICON[icon].icon} size={17} color="#FFFFFF" />
          </View>
        ) : null}
        <Text style={styles.rowLabel}>{label}</Text>
        {value ? (
          <Text
            style={[
              styles.rowValue,
              numeric && styles.rowValueNumeric,
              dim && styles.rowValueDim,
            ]}
            numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {onPress ? <Text style={styles.rowChevron}>›</Text> : null}
      </View>
      {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
    </Pressable>
  );
}

export default function MeScreen() {
  const router = useRouter();
  const bonds = useAppStore((s) => s.bonds);
  const customs = useAppStore((s) => s.customCharacters);
  const theme = useAppStore((s) => s.theme);
  const wallpaper = useAppStore((s) => s.wallpaper);
  const widgetsOn = useAppStore((s) => s.desktopWidgets);
  // 引擎偏好（D-106）：点「AI 引擎」在已注册供应商间切换，'' = 跟随 .env.local；换完本地重算取路
  const [enginePref, setEnginePrefState] = useState(enginePreference);
  const aiRoute = aiRouteSync();
  const pickEngine = () => {
    const routeText = (r: ReturnType<typeof aiRouteSync>) =>
      r === 'direct' ? t('直连') : r === 'proxy' ? t('代理') : t('不可用');
    showAlert(t('AI 引擎'), t('两把 key 都在 .env.local 时可以手动指定；「跟随配置」= 有 Claude key 用 Claude，否则千帆。'), [
      ...engineOptions().map((o) => ({
        text: `${o.label} · ${routeText(o.route)}${o.id === enginePref ? ' ✓' : ''}`,
        onPress: () => {
          setEnginePreference(o.id);
          setEnginePrefState(o.id);
        },
      })),
      {
        text: `${t('跟随配置')}${enginePref ? '' : ' ✓'}`,
        onPress: () => {
          setEnginePreference('');
          setEnginePrefState('');
        },
      },
      { text: t('取消'), style: 'cancel' },
    ]);
  };

  /** 立绘（D-019/D-092）：种子角色已内置立绘，这里只补没有的（新加的种子）或重画首个羁绊角色（存本机、盖过内置） */
  const genSeedPortraits = () => {
    if (!imageKeyReady()) {
      alertAiUnavailable();
      return;
    }
    const missing = CHARACTERS.filter((c) => !portraitFor(c.id));
    if (!missing.length) {
      showAlert('都有了', '种子角色都已有立绘（内置）。要重画请用下面「重画」。');
      return;
    }
    showAlert('后台生成中', `${missing.length} 位角色，逐个约 1 分钟。生成完交友卡面和会话头像会换成立绘。`);
    void (async () => {
      for (const c of missing) {
        try {
          await ensurePortrait(c.id);
        } catch (e) {
          console.warn('[settings] 立绘没画成：', c.id, e);
        }
      }
    })();
  };

  const redrawBondPortrait = () => {
    const bond = bonds[0];
    if (!bond) {
      showAlert('还没有羁绊', '先去交友里加一个好友。');
      return;
    }
    if (!imageKeyReady()) {
      alertAiUnavailable();
      return;
    }
    showAlert('重画中', `约 1 分钟，${bond.name}之后的画面都会以新立绘为参考。`);
    void ensurePortrait(bond.characterId, true);
  };

  const showMemory = () => {
    const bond = useAppStore.getState().bonds[0];
    if (!bond) {
      showAlert('还没有羁绊', '先去交友里加一个好友，聊几轮再来看 TA 记住了什么。');
      return;
    }
    const m = bond.memory;
    const facts = m?.facts.length
      ? m.facts.map((f) => `· ${f}`).join('\n')
      : '（还没有提取到长期记忆）';
    const summary = m?.summary ? `\n\n更早的相处摘要：\n${m.summary}` : '';
    showAlert(`${bond.name}记得的事`, `${facts}${summary}`, [
      { text: '关闭', style: 'cancel' },
      {
        text: '现在提取一次',
        onPress: async () => {
          const ok = await updateBondMemory(bond.id, true);
          showAlert(
            ok ? '已更新' : '没有可提取的新内容或提取失败',
            ok ? '再点一次「查看」看结果。' : '看 Metro 终端的 [memory] 日志（AI 不可用时也会记在那里）。'
          );
        },
      },
    ]);
  };

  const reset = () => {
    showAlert(t('重置全部数据'), t('所有羁绊、聊天记录和创作都会消失。他们会忘记你。'), [
      { text: t('取消'), style: 'cancel' },
      {
        text: t('重置'),
        style: 'destructive',
        onPress: async () => {
          await cancelAllScheduled();
          useAppStore.getState().resetAll();
          router.replace('/onboarding');
        },
      },
    ]);
  };

  const me = useAppStore((s) => s.me);
  const quiet = useAppStore((s) => s.quietHours);
  const plan = useAppStore((s) => s.plan);
  const language = useAppStore((s) => s.language);
  const traffic = useAppStore((s) => s.traffic);
  const voice = useAppStore((s) => s.voice);
  // 流量（D-132）：今天免费的按进页面那一刻算；扣费后 traffic 变了会重算
  const [trafficNow] = useState(() => Date.now());
  /** 模拟收费时显示的美国店面价；真收费用 App Store 返回的本地价 */
  const usd = (n: number) => `$${n.toFixed(2)}`;
  /** 订阅档说明（D-240：订阅给一份流量 + 每 30 天的语音分钟） */
  const planBlurb = (p: 'free' | 'pro' | 'max') => t('每月 {n} · {m} 分钟 TA 的声音', { n: mb(PLAN_MONTHLY_MB[p]), m: PLAN_VOICE_MONTHLY_MIN[p] });

  /** 钱包的事都经服务器（D-217）：成功了 store 已经是服务器的数，失败只说稍后再试 */
  const viaServer = async (run: () => Promise<unknown>, done?: string) => {
    try {
      await run();
      if (done) showAlert(t('已到账'), done);
    } catch (e) {
      console.warn('[settings] 钱包操作失败：', e);
      showAlert(t('稍后再试。'));
    }
  };

  /** 模拟订阅（D-063）：收费开关打开前点击即订 / 退，不扣费（服务器记档位，D-217） */
  const subscribe = (p: 'free' | 'pro' | 'max') => {
    if (p === plan) return;
    const label =
      p === 'free'
        ? t('Free：每天 {n} 免费流量，没有语音', { n: mb(DAILY_FREE_MB) })
        : t('{plan}：{blurb}', { plan: p === 'max' ? 'Max' : 'Pro', blurb: planBlurb(p) });
    showAlert(p === 'free' ? t('取消订阅') : t('订阅'), label, [
      { text: t('取消'), style: 'cancel' },
      { text: p === 'free' ? t('确认取消') : t('订阅'), onPress: () => void viaServer(() => choosePlan(p)) },
    ]);
  };

  /*
   * 买东西（D-218）：这个包能真买（RevenueCat）就走苹果面板；不能真买时，收费开关打开前照旧点即到账（试装），打开后说「下个版本开放」。
   * 能真买但没登录：先登录（匿名游客不连 RevenueCat）。
   */
  useSyncExternalStore(subscribeIap, iapVersion);
  const iap = iapState();
  const storeMode: 'real' | 'sign-in' | 'sim' | 'soon' = iap.supported ? (iap.ready ? 'real' : 'sign-in') : billingLive() ? 'soon' : 'sim';
  const priceOf = (id: string, price: string) => (iap.buying === id ? '…' : price);

  /** 购买的结果只说实话：付款之后的错误都可能已经扣款，永远不说「购买失败」（docs/revenuecat.md 第 23 条）；到账的轻提示在 features/iap */
  const BUY_REPLY: Partial<Record<BuyOutcome, [string, string?]>> = {
    confirming: [t('还在确认中'), t('到账时会通知你。')],
    'maybe-paid': [t('购买没有完成'), t('如果已经付款，会自动到账，到账时会通知你。')],
    'pending-approval': [t('等待批准'), t('批准后会自动到账。')],
    'not-allowed': [t('这台手机关闭了 App 内购买。')],
    'before-payment': [t('没能打开购买'), t('稍后再试。')],
    unavailable: [t('稍后再试。')],
  };
  // 从点下去到有结论（苹果面板出来之前、付完等服务器确认）整屏挡住（D-283）：不然这段时间还能点别的商品、滑回上一页
  const buyNow = async (productId: string) => {
    if (isBusy()) return;
    const reply = BUY_REPLY[await withBusy(() => buyIap(productId))];
    if (reply) showAlert(reply[0], reply[1]);
  };
  const doRestorePurchases = async () => {
    if (isBusy()) return;
    showAlert((await withBusy(restoreIap)) ? t('已恢复') : t('稍后再试。'));
  };

  /* ── 账号 · 云端（D-054/D-062）：登录在独立界面 /auth，这里只做入口与管理 ── */
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!authConfigured()) return;
    signedInSession().then(setSession);
    return onAuthChange((s) => setSession(isSignedIn(s) ? s : null));
  }, []);

  const doBackupNow = async () => {
    const r = await uploadSnapshot();
    showAlert(r === 'ok' ? t('已备份') : t('备份失败'), r === 'ok' ? t('云端已是最新。') : t('稍后再试。'));
  };

  const doRestore = () => {
    showAlert(t('从云端恢复'), t('会用云端备份覆盖这台手机上的全部数据。'), [
      { text: t('取消'), style: 'cancel' },
      {
        text: t('恢复'),
        style: 'destructive',
        onPress: async () => {
          const ok = await restoreSnapshot();
          showAlert(ok ? t('已恢复') : t('恢复失败'), ok ? t('TA 们回来了。') : t('云端可能还没有备份。'));
        },
      },
    ]);
  };

  const doSignOut = () => {
    showAlert(t('退出登录'), t('数据留在这台手机上，云端备份保留；再次登录可恢复。'), [
      { text: t('取消'), style: 'cancel' },
      { text: t('退出'), onPress: () => void signOut() },
    ]);
  };

  const doDeleteCloud = () => {
    showAlert(t('删除云端数据'), t('云端备份将被永久删除并退出登录；本机数据保留。'), [
      { text: t('取消'), style: 'cancel' },
      {
        text: t('删除并退出'),
        style: 'destructive',
        onPress: async () => {
          await deleteCloudData();
          await signOut();
          showAlert(t('已删除'), t('云端已清空。'));
        },
      },
    ]);
  };

  return (
    <AppScreen title={t('设置')}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Section title={t('账号 · 云端')}>
          {!authConfigured() ? (
            <Text style={styles.cardNote}>
              {__DEV__ ? '[dev] 未配置 Supabase：在 .env.local 填 EXPO_PUBLIC_SUPABASE_URL 与 EXPO_PUBLIC_SUPABASE_ANON_KEY 并重启；建表 SQL 见 docs/supabase-setup.sql。' : t('账号功能暂不可用。')}
            </Text>
          ) : session ? (
            <>
              <Row icon="cloud" label={t('账号')} value={sessionLabel(session)} />
              <Row label={t('立即备份到云端')} onPress={doBackupNow} />
              <Row label={t('从云端恢复到本机')} onPress={doRestore} />
              <Row label={t('退出登录')} onPress={doSignOut} />
              <Row label={t('删除云端数据')} onPress={doDeleteCloud} />
            </>
          ) : (
            <Row icon="cloud" label={t('登录 / 开通云端')} onPress={() => router.push('/auth')} />
          )}
        </Section>

        <Section title="Language · 语言 · 言語 · 언어">
          <View style={styles.langRow}>
            {LANGS.map(([lg, label]) => {
              const on = language === lg;
              return (
                <Pressable
                  key={lg}
                  style={[styles.langItem, on && styles.langItemOn]}
                  onPress={() => useAppStore.getState().setLanguage(lg)}>
                  <Text style={[styles.langText, on && styles.langTextOn]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Section title={t('我')}>
          <Row
            icon="me"
            label={t('我的身份')}
            value={me?.nickname ? t('「{x}」', { x: me.nickname }) : t('还没告诉 TA 们你是谁')}
            onPress={() => router.push('/apps/identity')}
          />
        </Section>

        <Section title={t('主题')}>
          <View>
            {/* 主题（D-258）：主题自带的纸 + 一颗她的气泡色；一行横排，放不下就横向滑 */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatchRow}>
              {THEME_IDS.map((id) => {
                const on = theme === id;
                return (
                  <Pressable
                    key={id}
                    style={styles.swatchItem}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => useAppStore.getState().setTheme(id)}>
                    <View style={[styles.swatchRing, on && styles.swatchRingOn]}>
                      <View style={styles.swatch}>
                        <ThemePaper theme={id} />
                        <View style={[styles.swatchBubble, { backgroundColor: THEMES[id].colors.bubbleMe }]} />
                      </View>
                    </View>
                    <Text style={[styles.swatchLabel, on && styles.swatchLabelOn]}>{t(THEMES[id].label)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Section>

        <Section title={t('桌面')}>
          <Row
            label={t('桌面壁纸')}
            value={!wallpaper ? t('跟着主题') : wallpaper.kind === 'portrait' ? t('立绘') : t('照片')}
            onPress={() => router.push('/apps/wallpaper' as never)}
          />
          <Row
            label={t('小组件')}
            value={DESKTOP_WIDGETS.filter((w) => widgetsOn[w.id] !== false)
              .map((w) => t(w.label))
              .join(t('、'))}
            onPress={() => router.push('/apps/widgets' as never)}
          />
        </Section>

        <Section title={t('订阅计划')}>
          {/* 已订阅时下面那行带 ✓，「当前计划」就不重复说一遍 */}
          {plan === 'free' || !(storeMode === 'sim' || (storeMode === 'real' && iap.items.some((i) => i.kind === 'plan' && i.plan === plan))) ? (
            <Row icon="plan" label={t('当前计划')} value={plan === 'max' ? 'Max' : plan === 'pro' ? 'Pro' : 'Free'} />
          ) : null}
          {storeMode === 'sim' ? (
            <>
              <Row
                label={plan === 'pro' ? t('已订阅 Pro ✓') : t('订阅 Pro')}
                value={usd(PLAN_PRICE_USD.pro)}
                numeric
                hint={planBlurb('pro')}
                onPress={plan === 'pro' ? undefined : () => subscribe('pro')}
              />
              <Row
                label={plan === 'max' ? t('已订阅 Max ✓') : t('订阅 Max')}
                value={usd(PLAN_PRICE_USD.max)}
                numeric
                hint={planBlurb('max')}
                onPress={plan === 'max' ? undefined : () => subscribe('max')}
              />
              {plan !== 'free' ? <Row label={t('取消订阅（回 Free）')} onPress={() => subscribe('free')} /> : null}
            </>
          ) : null}
          {storeMode === 'real' ? (
            <>
              {iap.items
                .filter((i) => i.kind === 'plan' && i.plan)
                .map((i) => {
                  const p = i.plan === 'max' ? 'max' : 'pro';
                  const on = plan === p;
                  return (
                    <Row
                      key={i.productId}
                      label={p === 'max' ? (on ? t('已订阅 Max ✓') : t('订阅 Max')) : on ? t('已订阅 Pro ✓') : t('订阅 Pro')}
                      value={priceOf(i.productId, i.priceString)}
                      hint={planBlurb(p)}
                      onPress={on ? undefined : () => void buyNow(i.productId)}
                    />
                  );
                })}
              {plan !== 'free' ? <Row label={t('管理订阅')} onPress={() => void Linking.openURL('https://apps.apple.com/account/subscriptions')} /> : null}
              <Row label={t('恢复购买')} onPress={() => void doRestorePurchases()} />
            </>
          ) : null}
          {storeMode === 'sign-in' && !session ? <Row label={t('登录后可以购买')} onPress={() => router.push('/auth')} /> : null}
          {storeMode === 'soon' ? <Row label={t('下个版本开放')} /> : null}
        </Section>

        <Section title={t('流量')}>
          <Row icon="traffic" label={t('剩余流量')} value={mb(traffic.balance)} numeric hint={t('今天免费的还剩 {n}', { n: mb(freeLeft(traffic, trafficNow)) })} />
          <Row label={t('流水')} onPress={() => router.push('/apps/traffic-log' as never)} />
          {storeMode === 'sim'
            ? TRAFFIC_PACKS.map((p) => (
                <Row
                  key={p.id}
                  label={t('流量包 {n}', { n: mb(p.mb) })}
                  value={usd(p.usd)}
                  numeric
                  onPress={() => void viaServer(() => buyTrafficPack(p.id), mb(p.mb))}
                />
              ))
            : null}
          {storeMode === 'real'
            ? iap.items
                .filter((i) => i.kind === 'traffic')
                .map((i) => (
                  <Row key={i.productId} label={t('流量包 {n}', { n: mb(i.mb) })} value={priceOf(i.productId, i.priceString)} onPress={() => void buyNow(i.productId)} />
                ))
            : null}
        </Section>

        {/* TA 的声音（D-240）：按分钟、不扣流量——订阅每 30 天给的 + 新用户送的通话 + 分钟包（所有人都能买；没买过也显示 0） */}
        <Section title={t('TA 的声音')}>
          {plan !== 'free' ? (
            <Row
              icon="voice"
              label={t('这个月的')}
              value={t('{n} 分钟', { n: voiceMinutes(planVoiceLeft(voice, plan)) })}
              hint={t('每 30 天重新给，不累积。')}
            />
          ) : null}
          {voice.callBonusSec > 0 ? (
            <Row
              icon={plan === 'free' ? 'voice' : undefined}
              label={t('送你的通话')}
              value={t('{n} 分钟', { n: voiceMinutes(voice.callBonusSec) })}
              hint={t('只能打电话，用完为止。')}
            />
          ) : null}
          <Row label={t('分钟包')} value={t('{n} 分钟', { n: voiceMinutes(voice.packSec) })} />
          {storeMode === 'sim'
            ? VOICE_PACKS.map((p) => (
                <Row
                  key={p.id}
                  label={t('语音分钟包 {n} 分钟', { n: p.min })}
                  value={usd(p.usd)}
                  numeric
                  onPress={() => void viaServer(() => buyVoicePack(p.id), t('{n} 分钟', { n: p.min }))}
                />
              ))
            : null}
          {storeMode === 'real'
            ? iap.items
                .filter((i) => i.kind === 'voice')
                .map((i) => (
                  <Row
                    key={i.productId}
                    label={t('语音分钟包 {n} 分钟', { n: Math.round(i.voiceSec / 60) })}
                    value={priceOf(i.productId, i.priceString)}
                    onPress={() => void buyNow(i.productId)}
                  />
                ))
            : null}
        </Section>

        {/* 勿扰时段（D-120）：分区标题即标签，两只步进器单独一行居中，不和标签抢宽 */}
        <Section title={t('勿扰时段')}>
          <View style={styles.quietRow}>
            <HourStepper value={quiet.from} onChange={(from) => useAppStore.getState().setQuietHours({ ...quiet, from })} />
            <Text style={styles.quietDash}>–</Text>
            <HourStepper value={quiet.to} onChange={(to) => useAppStore.getState().setQuietHours({ ...quiet, to })} />
          </View>
        </Section>

        <Section title={t('我的创作')}>
          <Row
            icon="create"
            label={t('创造的角色')}
            value={`${customs.filter((c) => !c.shared).length}`}
            numeric
            onPress={() => router.push('/apps/create' as never)}
          />
        </Section>

        {/* 开发者区只在开发构建显示（D-180）：用户看不到 key / 取路 / GM */}
        {__DEV__ ? (
          <Section title="开发者">
          <Row
            label={t('GM：加 1000 RB')}
            value={mb(traffic.balance)}
            numeric
            onPress={() => void viaServer(() => gmGrant('traffic'))}
          />
          <Row
            label={t('GM：加 30 分钟语音')}
            value={t('{n} 分钟', { n: voiceMinutes(voice.packSec) })}
            onPress={() => void viaServer(() => gmGrant('voice'))}
          />
          <Row
            label={t('AI 引擎')}
            value={enginePref ? engineLabel() : `${engineLabel()} · ${t('跟随配置')}`}
            onPress={pickEngine}
          />
          <Row
            label={t('AI 取路')}
            value={
              aiRoute === 'direct'
                ? t('直连（.env.local）')
                : aiRoute === 'proxy'
                  ? t('服务端代理（已登录）')
                  : t('不可用：无 key 且未登录')
            }
            dim={aiRoute === 'none'}
            hint={t('key 只读工程配置 .env.local（改后重启 Metro）；点「AI 引擎」可在供应商之间切换，只存这台手机。没有 key 时登录即走服务端代理。')}
          />
          <Row label="查看 TA 记住了什么（记忆库）" onPress={showMemory} />
          <Row label="为 6 位种子角色生成立绘（测试，后台逐个）" onPress={genSeedPortraits} />
          <Row label="重画首个羁绊角色的立绘（测试）" onPress={redrawBondPortrait} />
          <Row label="重置全部数据" onPress={reset} />
          </Section>
        ) : null}

        <Text style={styles.about}>ver. {Constants.expoConfig?.version ?? '0.2.0'}</Text>
      </ScrollView>
    </AppScreen>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    screen: { flex: 1 },
    // 表单类页面左右留白按设计稿 18
    content: { paddingHorizontal: 18, paddingBottom: 40 },
    section: { marginTop: 16 },
    sectionTitle: { fontSize: Type.scale.label.size, fontWeight: '600', color: Romance.sub, marginBottom: Space.inline },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: Space.inline,
      paddingVertical: 12,
      paddingHorizontal: Space.cardX,
    },
    rowWithHint: { paddingBottom: 4 },
    rowIcon: { width: 28, height: 28, borderRadius: Shape.radiusInner, alignItems: 'center', justifyContent: 'center' },
    rowLabel: { flex: 1, fontSize: Type.scale.body.size, color: Romance.ink },
    rowChevron: { fontSize: Type.scale.xl.size, lineHeight: Type.scale.xl.size, color: Romance.faint, marginLeft: 2 },
    rowValue: { fontSize: Type.scale.label.size, fontWeight: '500', color: Romance.sub, flexShrink: 1, textAlign: 'right' },
    rowValueNumeric: { fontFamily: Fonts.labelBold },
    rowValueDim: { color: Romance.faint },
    rowHint: { fontSize: Type.scale.timestamp.size, lineHeight: 16, color: Romance.sub, paddingHorizontal: Space.cardX, paddingBottom: Space.cardX },
    /** 卡内独立的一句说明（不是行的附注） */
    cardNote: { fontSize: Type.scale.timestamp.size, lineHeight: 16, color: Romance.sub, padding: Space.cardX },
    // 语言：四段等宽，浅底 / 选中强调色白字，无描边
    langRow: { flexDirection: 'row', gap: Space.inline, padding: Space.cardX },
    langItem: {
      flex: 1,
      borderRadius: Shape.radius,
      paddingVertical: Space.inlineLoose,
      alignItems: 'center',
      backgroundColor: Romance.bg,
    },
    langItemOn: { backgroundColor: Romance.ink },
    langText: { fontSize: Type.scale.label.size, fontWeight: '500', color: Romance.sub },
    langTextOn: { color: '#FFFFFF' },
    // 主题小纸：52×88，右下一颗气泡色；选中外圈强调色 2 留 1
    swatchRow: {
      flexDirection: 'row',
      gap: Space.inlineLoose,
      padding: Space.inline,
    },
    swatchItem: { alignItems: 'center' },
    swatchRing: {
      borderWidth: SWATCH_RING.width,
      borderColor: 'transparent',
      padding: SWATCH_RING.gap,
      borderRadius: Shape.radius + SWATCH_RING.gap + SWATCH_RING.width,
    },
    swatchRingOn: { borderColor: Romance.ink },
    swatch: { width: 52, height: 88, borderRadius: Shape.radius, overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'flex-end', padding: 6 },
    swatchBubble: { width: 26, height: 14, borderRadius: Shape.radiusPill },
    swatchLabel: { fontSize: Type.scale.timestamp.size, color: Romance.sub, textAlign: 'center', marginTop: 4 },
    swatchLabelOn: { color: Romance.ink, fontWeight: '600' },
    quietRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.inline, paddingVertical: 10, paddingHorizontal: Space.cardX },
    quietDash: { fontFamily: Fonts.label, fontSize: Type.scale.sub.size, color: Romance.sub },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Romance.bg, borderRadius: Shape.radius, paddingHorizontal: 4 },
    stepBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    stepBtnText: { fontFamily: Fonts.labelBold, fontSize: Type.scale.md.size, color: Romance.accent },
    stepValue: { fontFamily: Fonts.labelBold, fontSize: Type.scale.sub.size, color: Romance.ink, minWidth: 44, textAlign: 'center' },
    about: {
      textAlign: 'center',
      fontFamily: Fonts.label,
      fontSize: Type.scale.timestamp.size,
      color: Romance.faint,
      marginTop: 30,
      lineHeight: 18,
    },
  })
);
