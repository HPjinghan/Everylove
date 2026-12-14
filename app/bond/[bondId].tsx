/**
 * 羁绊会话（D-100 纸面）：加好友之后的家。
 * 顶栏自绘：‹、头像 36、名 17/600、「羁绊 LVn · 阶段 ›」12/500 primary（整块点开「TA 的主页」）、右侧只留电话；下沿 1.5px ink。
 * 「TA 的主页」= 原 profile Modal 扩展：统计卡 + 信息卡（Card + Divider 分区）；三个动作图块已下线（D-147：与顶栏电话、「+」面板重复）。
 * 开门/离席已下线（D-046）：加好友即在线，TA 一直会回消息。
 * 升级时刻（D-208）：她正看着这段会话时羁绊升级 → components/level-up 全屏浮出立绘与新等级。
 * 回合走底座管线（D-086）：这里只管界面——她说的话交给 lib/chat，卡片交给各玩法的 send 函数；
 * 记忆 / 约定识别 / 偶尔发语音 / 回复暗号都是管线上的钩子，不在这个文件里。
 */

import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/components/action-sheet';
import { alertAiUnavailable } from '@/components/ai-unavailable';
import { Card, Divider } from '@/components/card';
import { CharAvatar } from '@/components/char-avatar';
import { InviteSheet, RedPacketSheet, type ExtraSheet } from '@/components/chat-extras';
import { ChatThread, type ReplyRef } from '@/components/chat-thread';
import { isComposing } from '@/components/composing';
import { PhoneSheet } from '@/components/his-phone';
import { LevelUpMoment } from '@/components/level-up';
import { LocationPicker } from '@/components/location-picker';
import { MingCute } from '@/components/mingcute';
import { PhoneLock } from '@/components/phone-lock';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Shape, Space, Type } from '@/constants/design';
import { Fonts, Romance, themed } from '@/constants/theme';
import { ARCHETYPE_LABEL } from '@/content/characters';
import { characterSecrets, unlockedSecretCount } from '@/content/prompts';
import { sendInvite } from '@/features/invite';
import { sendLocation } from '@/features/location';
import { askPasscode, closedHisPhone, openedHisPhone } from '@/features/phone-peek';
import { hisWallpaper } from '@/lib/his-phone';
import { sendRedPacket } from '@/features/red-packet';
import { levelInfoFor } from '@/lib/bond';
import { callReady } from '@/lib/call';
import { characterUpdateFor } from '@/lib/character-update';
import { bondScope, resendTurn, sendImage, sendText, sendVoice } from '@/lib/chat';
import type { ChatMessage } from '@/lib/types';
import { daysTogether } from '@/lib/format';
import { t } from '@/lib/i18n';
import { refreshSharedPool } from '@/lib/pool';
import { chaptersForBond } from '@/lib/story';
import { voiceRepliesAllowed, voiceRepliesOn } from '@/lib/traffic';
import { showToast } from '@/components/toast';
import { alertNoVoice, micGate } from '@/components/voice-gate';
import { findCharacter, meForCharacter, useAppStore } from '@/store/app-store';

/** 主页收起后多久算收完（D-283）：系统没回话时的兜底 */
const PROFILE_CLOSE_MS = 500;

/** Outfit 只给数字与拉丁（D-100）：生日这类可能带中文的值回落系统字体 */
const LATIN = /^[\x20-\x7E]*$/;

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <View style={styles.infoValueRow}>{children}</View>
    </View>
  );
}

export default function BondScreen() {
  const { bondId } = useLocalSearchParams<{ bondId: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const customCharacters = useAppStore((s2) => s2.customCharacters);
  const sharedPool = useAppStore((s2) => s2.sharedPool);
  const album = useAppStore((s2) => s2.album);
  const bond = useAppStore((s) => s.bonds.find((b) => b.id === bondId));
  const [typing, setTyping] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  // 从主页去别的页（D-283）：等主页收完再走，这里记着要去哪
  const afterProfile = useRef<(() => void) | null>(null);
  const [sheet, setSheet] = useState<ExtraSheet>(null);
  const messageCount = bond?.messages.length ?? 0;
  useEffect(() => {
    if (bond && bond.unread > 0) {
      useAppStore.getState().markBondRead(bond.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bondId, messageCount]);

  // 角色更新通道（D-140）：现行版本（角色库 / 共享池）和快照不一样 → 信息卡「设定」行可换；进来先刷一次共享池（5 分钟节流）
  const customs = useAppStore((s) => s.customCharacters);
  const pool = useAppStore((s) => s.sharedPool);
  const update = useMemo(() => (bond ? characterUpdateFor(bond, { customCharacters: customs, sharedPool: pool }) : undefined), [bond, customs, pool]);
  useEffect(() => {
    void refreshSharedPool();
  }, []);

  // 零钱余额（D-128）：红包面板看它；hooks 要在提前 return 之前
  const walletBalance = useAppStore((s) => s.wallet.balance);
  // 「TA 发语音」开关看订阅档（D-210；买了分钟包的 Free 也能开，D-240）
  const plan = useAppStore((s) => s.plan);
  const voice = useAppStore((s) => s.voice);
  // 查手机的密码第一次需要时生成——effect 里写 store，渲染期只读（D-197）
  useEffect(() => {
    if (sheet === 'phone' && bond) useAppStore.getState().ensurePhoneCode(bond.id);
  }, [sheet, bond]);
  if (!bond) return <Redirect href="/apps/messages" />;
  const character = findCharacter(bond.characterId);
  if (!character) return <Redirect href="/apps/messages" />;

  const scope = bondScope(bond.id);
  const ui = { typing: setTyping, stillTyping: isComposing };
  const myBirthday = meForCharacter(character.id)?.birthday ?? bond.birthday;
  const lv = levelInfoFor(bond);
  const secretCount = characterSecrets(character).length;
  const anniversary = new Date(bond.createdAt);
  const voiceAllowed = voiceRepliesAllowed(plan, voice);
  const voiceOn = voiceRepliesOn(bond, plan, voice);

  const onSend = (text: string, replyTo?: ReplyRef) => void sendText(scope, text, { replyTo, ui });
  const onSendVoice = (uri: string, durationMs: number) => void sendVoice(scope, uri, durationMs, ui);
  const onSendImage = (uri: string) => void sendImage(scope, uri, ui);
  const onResend = (m: ChatMessage) => void resendTurn(scope, m.id, ui);

  /** 「+」面板的玩法（D-081/D-084）：各自的 send 函数里带卡片、提示语与后续动作 */
  const onInvite = (place: Parameters<typeof sendInvite>[1], at: number) => {
    setSheet(null);
    void sendInvite(bond.id, place, at, ui);
  };
  const onRedPacket = (amount: number, note: string) => {
    setSheet(null);
    void sendRedPacket(bond.id, amount, note, ui);
  };
  const onLocation = (loc: Parameters<typeof sendLocation>[1]) => {
    setSheet(null);
    void sendLocation(bond.id, loc, ui);
  };
  /** 问 TA 要密码（D-100）：锁屏不关，TA 的回复原地显示在锁屏里（components/phone-lock 订阅 bondId） */
  const onAskPasscode = () => void askPasscode(bond.id, ui);

  /** 打电话（D-077）：管线式通话，全屏 */
  const startCall = () => {
    if (!callReady()) {
      alertAiUnavailable();
      return;
    }
    router.push({ pathname: '/call/[characterId]', params: { characterId: character.id } });
  };

  const infoRows: ReactNode[] = [
    <InfoRow key="nick" label={t('TA 叫你')}>
      <Text style={styles.infoValue}>{t('「{x}」', { x: bond.nickname })}</Text>
    </InfoRow>,
    <InfoRow key="anniversary" label={t('认识那天')}>
      <Text style={styles.infoNum}>
        {anniversary.getMonth() + 1}/{anniversary.getDate()}
      </Text>
      {/* 写成「哪一天」而不是动作（D-223）；自创角色那天就是认识那天，不再重复说 */}
      {character.custom ? null : <Text style={styles.infoValue}> · {t('交换联系方式的那天')}</Text>}
    </InfoRow>,
  ];
  if (myBirthday) {
    infoRows.push(
      <InfoRow key="birthday" label={t('你的生日')}>
        <Text style={LATIN.test(myBirthday) ? styles.infoNum : styles.infoValue}>{myBirthday}</Text>
      </InfoRow>
    );
  }
  if (secretCount > 0) {
    infoRows.push(
      <InfoRow key="secrets" label={t('TA 的秘密')}>
        <Text style={styles.infoValueDim}>{t('已看见')} </Text>
        <Text style={styles.infoNumDim}>
          {unlockedSecretCount(lv.level, secretCount)}/{secretCount}
        </Text>
      </InfoRow>
    );
  }
  infoRows.push(
    <InfoRow key="version" label={t('设定')}>
      {update ? (
        <Pressable
          onPress={() =>
            showAlert(t('换成作者的最新设定？'), t('聊天记录、记忆、等级都留着，只换设定、台词与声音。换了不能退回。'), [
              { text: t('取消'), style: 'cancel' },
              {
                text: t('换'),
                onPress: () => {
                  useAppStore.getState().syncBondCharacter(bond.id, update);
                  showToast(t('已换成最新设定'));
                },
              },
            ])
          }>
          <Text style={styles.infoLink}>{t('作者更新了 · 换成最新 ›')}</Text>
        </Pressable>
      ) : (
        <Text style={styles.infoValueDim}>{t('已是最新')}</Text>
      )}
    </InfoRow>
  );
  // TA 发语音（D-210）：每段羁绊一个开关；没动过 = 订阅开、Free 关；Free 没买分钟包的开不了
  infoRows.push(
    <InfoRow key="voice" label={t('TA 发语音')}>
      {voiceAllowed ? (
        <Pressable hitSlop={8} onPress={() => useAppStore.getState().setVoiceReplies(bond.id, !voiceOn)}>
          <Text style={styles.infoLink}>{voiceOn ? t('开着') : t('关着')}</Text>
        </Pressable>
      ) : (
        <Pressable hitSlop={8} onPress={alertNoVoice}>
          <Text style={styles.infoValueDim}>{t('有分钟后可开')}</Text>
        </Pressable>
      )}
    </InfoRow>
  );
  // 从主页去别的页（D-283）：主页是一张弹层，它还开着就压一页进去，新页会卡在弹层后面、哪儿也点不动。
  // 先收起，等它收完（onDismiss；系统没回话就等一小会儿）再走。
  const flushProfileNav = () => {
    const go = afterProfile.current;
    afterProfile.current = null;
    go?.();
  };
  const leaveProfile = (go: () => void) => {
    afterProfile.current = go;
    setProfileOpen(false);
    setTimeout(flushProfileNav, PROFILE_CLOSE_MS);
  };

  // 传记与相册（D-181）：有供给才给入口，没有就只说没有（无供给不摆）
  const chapterCount = chaptersForBond(bond, { customCharacters, sharedPool }).length;
  const shotCount = album.filter((s) => s.characterId === character.id).length;
  infoRows.push(
    <InfoRow key="story" label={t('TA 的故事')}>
      {chapterCount ? (
        <Pressable hitSlop={8} onPress={() => leaveProfile(() => router.push({ pathname: '/story/[bondId]', params: { bondId: bond.id } } as never))}>
          <Text style={styles.infoLink}>{t('{n} 章 ›', { n: chapterCount })}</Text>
        </Pressable>
      ) : (
        <Text style={styles.infoValueDim}>{t('还没有传记')}</Text>
      )}
    </InfoRow>,
    <InfoRow key="album" label={t('相册')}>
      {shotCount ? (
        <Pressable hitSlop={8} onPress={() => leaveProfile(() => router.push('/apps/album' as never))}>
          <Text style={styles.infoLink}>{t('{n} 张 ›', { n: shotCount })}</Text>
        </Pressable>
      ) : (
        <Text style={styles.infoValueDim}>{t('还没有照片')}</Text>
      )}
    </InfoRow>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.back}>
          <IconSymbol name="chevron.left" size={20} color={Romance.ink} />
        </Pressable>
        <Pressable style={styles.headerMain} onPress={() => setProfileOpen(true)}>
          <CharAvatar name={bond.name} color={character.color} size={Space.avatar.row} characterId={character.id} />
          <View style={styles.headerText}>
            <Text style={styles.headerName} numberOfLines={1}>
              {bond.name}
            </Text>
            <View style={styles.headerSubRow}>
              <Text style={styles.headerSub}>{t('羁绊')} </Text>
              <Text style={styles.headerLv}>LV{lv.level}</Text>
              <Text style={styles.headerSub} numberOfLines={1}>
                {' '}· {t(lv.name)} ›
              </Text>
            </View>
          </View>
        </Pressable>
        <Pressable onPress={startCall} hitSlop={10} style={styles.headerAction}>
          <MingCute name="phoneSimple" size={22} color={Romance.ink} />
        </Pressable>
      </View>

      {/* 升级时刻（D-208）：她正看着时升级才演 */}
      <LevelUpMoment bondId={bond.id} name={bond.name} color={character.color} characterId={character.id} />

      <ChatThread
        messages={bond.messages}
        color={character.color}
        name={bond.name}
        characterId={character.id}
        typing={typing}
        onSend={onSend}
        onSendImage={onSendImage}
        onSendVoice={onSendVoice}
        micGate={micGate}
        onResend={onResend}
        onRecall={(m) => useAppStore.getState().recallMessage({ bondId: bond.id }, m.id)}
        onDelete={(m) => useAppStore.getState().deleteMessage({ bondId: bond.id }, m.id)}
        placeholder={t('和{name}说点什么…', { name: bond.name })}
        extras={[
          { key: 'invite', label: t('外出邀请'), icon: 'figure.walk', onPress: () => setSheet('invite') },
          { key: 'phone', label: t('查 TA 的手机'), icon: 'iphone', onPress: () => setSheet('phone') },
          { key: 'redpacket', label: t('红包'), icon: 'gift.fill', onPress: () => setSheet('redpacket') },
          { key: 'location', label: t('位置'), icon: 'mappin.and.ellipse', onPress: () => setSheet('location') },
        ]}
      />

      <InviteSheet visible={sheet === 'invite'} onClose={() => setSheet(null)} onPick={onInvite} />
      <RedPacketSheet visible={sheet === 'redpacket'} onClose={() => setSheet(null)} onSend={onRedPacket} balance={walletBalance} />
      <LocationPicker visible={sheet === 'location'} onClose={() => setSheet(null)} onSend={onLocation} />
      {/* 查手机（D-082/D-084）：没解锁是 iPhone 式锁屏（猜 / 问 TA 要），解锁后才是手机内容 */}
      <PhoneLock
        visible={sheet === 'phone' && !bond.phoneUnlocked}
        color={character.color}
        wallpaper={sheet === 'phone' ? hisWallpaper(bond, album, [bond.name, character.name]) : undefined}
        passcode={sheet === 'phone' ? (bond.phoneCode ?? '') : ''}
        bondId={bond.id}
        characterId={character.id}
        name={bond.name}
        // 自己猜开的（D-242）：TA 没给过密码，之后可能察觉
        onUnlock={() => useAppStore.getState().setPhoneUnlocked(bond.id, true)}
        onAsk={onAskPasscode}
        onClose={() => setSheet(null)}
      />
      <PhoneSheet
        visible={sheet === 'phone' && !!bond.phoneUnlocked}
        onClose={(looked) => {
          closedHisPhone(bond.id, looked);
          setSheet(null);
        }}
        bond={bond}
        character={character}
        onViewed={() => openedHisPhone(bond.id)}
      />

      {/* TA 的主页（D-100）：统计卡 → 三个动作图块 → 信息卡 */}
      <Modal
        visible={profileOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onDismiss={flushProfileNav}
        onRequestClose={() => setProfileOpen(false)}>
        <View style={styles.profile}>
          <View style={styles.profileHeader}>
            <Text style={styles.profileTitle}>{t('TA 的主页')}</Text>
            <Pressable style={styles.profileClose} onPress={() => setProfileOpen(false)} hitSlop={10}>
              <IconSymbol name="xmark" size={18} color={Romance.sub} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.profileBody}>
            <CharAvatar name={bond.name} color={character.color} size={84} characterId={character.id} />
            <Text style={styles.profileName}>{bond.name}</Text>
            <Text style={styles.profileIdentity}>
              {character.identity} · {t(character.styleLabel ?? ARCHETYPE_LABEL[character.archetype])}
            </Text>

            <View style={styles.stats}>
              <Card style={styles.stat}>
                <Text style={styles.statNum}>LV{lv.level}</Text>
                <Text style={styles.statLabel}>{t(lv.name)}</Text>
                <View style={styles.lvTrack}>
                  <View style={[styles.lvFill, { width: `${lv.ratio * 100}%` }]} />
                </View>
                <Text style={styles.lvText}>{lv.max ? 'MAX' : `${lv.gained}/${lv.need}`}</Text>
              </Card>
              <Card style={[styles.stat, styles.statCenter]}>
                <Text style={styles.statNum}>{daysTogether(bond.createdAt)}</Text>
                <Text style={styles.statLabel}>{t('认识的天数')}</Text>
              </Card>
            </View>

            <Card padded={false} style={styles.info}>
              {infoRows.flatMap((row, i) => (i ? [<Divider key={`divider-${i}`} />, row] : [row]))}
            </Card>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: Romance.bg },
    // 顶栏：白底、不画下沿（D-265）
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.inlineLoose,
      paddingHorizontal: Space.screen,
      paddingTop: 6,
      paddingBottom: 10,
    },
    back: { paddingRight: 2 },
    headerMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.inlineLoose },
    headerText: { flex: 1 },
    headerName: { fontSize: Type.scale.screenTitle.size, fontWeight: '600', color: Romance.ink },
    headerSubRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 3 },
    headerSub: { fontSize: Type.scale.caption.size, fontWeight: '500', color: Romance.accent, flexShrink: 1 },
    headerLv: { fontFamily: Fonts.label, fontSize: Type.scale.caption.size, color: Romance.accent },
    headerAction: { padding: 4 },
    // TA 的主页
    profile: { flex: 1, backgroundColor: Romance.bg },
    profileHeader: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 14,
      paddingBottom: 10,
      paddingHorizontal: 16,
    },
    profileTitle: { fontSize: Type.scale.md.size, fontWeight: '600', color: Romance.ink },
    profileClose: { position: 'absolute', right: 16, top: 14 },
    profileBody: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 8, paddingBottom: 40 },
    profileName: { fontSize: Type.scale.h2.size, fontWeight: '600', color: Romance.ink, marginTop: 14 },
    profileIdentity: { fontSize: Type.scale.label.size, color: Romance.sub, marginTop: 4 },
    stats: { flexDirection: 'row', gap: Space.screen, marginTop: Space.tileGap, alignSelf: 'stretch' },
    stat: { flex: 1, padding: 14, alignItems: 'center' },
    statCenter: { justifyContent: 'center' },
    statNum: { fontFamily: Fonts.labelBold, fontSize: Type.scale.h2.size, color: Romance.accent },
    statLabel: { fontSize: Type.scale.timestamp.size, color: Romance.sub, marginTop: 4 },
    lvTrack: {
      width: 96,
      height: 6,
      borderRadius: Shape.radiusTail,
      backgroundColor: Romance.accentSoft,
      marginTop: 8,
      overflow: 'hidden',
    },
    lvFill: { height: '100%', backgroundColor: Romance.accent },
    lvText: { fontFamily: Fonts.label, fontSize: Type.scale.xs.size, color: Romance.sub, marginTop: 4 },
    info: { alignSelf: 'stretch', marginTop: Space.tileGap },
    infoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: Space.cardX,
      paddingVertical: 12,
    },
    infoLabel: { fontSize: Type.scale.label.size, color: Romance.sub },
    infoValueRow: { flexDirection: 'row', alignItems: 'baseline', flexShrink: 1 },
    infoValue: { fontSize: Type.scale.label.size, fontWeight: '500', color: Romance.ink },
    infoValueDim: { fontSize: Type.scale.label.size, fontWeight: '500', color: Romance.faint },
    infoLink: { fontSize: Type.scale.label.size, fontWeight: '600', color: Romance.accent },
    infoNum: { fontFamily: Fonts.label, fontSize: Type.scale.label.size, color: Romance.ink },
    infoNumDim: { fontFamily: Fonts.label, fontSize: Type.scale.label.size, color: Romance.faint },
  })
);
