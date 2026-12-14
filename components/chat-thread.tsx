/**
 * 共用聊天线程（D-100 纸面）：试聊、羁绊会话、外出场景都用它。
 * 纸面规格：聊天流底 accentSoft + 120px 涂鸦壁纸（components/paper-bg）；TA 的气泡白 r6/6/6/2、我的气泡 primary 白字 r6/6/2/6，
 * 内距 9×13、最大宽 72%、正文 15/22；时间戳 Outfit 11 muted（我的消息之后 TA 说过话即「已读」）；
 * 系统条 ink 底白字 12 r6，tone='hint' 的系统消息是白底 accent 字；输入栏白底 1.5px 上沿：+ / mic / paper 色输入框 38 高 / 相册（有字时换成发送）。
 *
 * 消息能力（D-030 / D-073 / D-081 / D-091）：
 * - 文本 / 图片（相册选图）/ 语音（录音发送、点按播放）/「+」面板（调用方给项目——外出邀请 / 查手机 / 红包 / 位置）
 * - 卡片消息（kind 'card'）：怎么画由 core/cards 的注册表决定
 * - 引用：长按 → 引用，气泡上方带被引摘要；撤回：长按自己的消息（24h 内）→ 双方可见占位；删除：仅本地移除
 *
 * 手感（D-207）：打开会话之后才落下的消息从下方淡入升起（之前的不动）；TA 的一条落下轻震一下、她发出一条轻点一下；
 * 「正在输入」是三颗依次轻跳的点（components/typing-dots），调用方给了 typingLabel（外出的「……」）就照旧显示字。
 */

import {
  AudioModule,
  useAudioPlayer,
  useAudioRecorder,
} from 'expo-audio';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Animated, { FadeInUp, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, ConfirmSheet, showAlert, type SheetAction } from '@/components/action-sheet';
import { enterToSend, useAutoGrow } from '@/components/web-input';
import { CardShell } from '@/components/card-bubble';
import { CharAvatar } from '@/components/char-avatar';
import { noteComposing } from '@/components/composing';
import { MingCute } from '@/components/mingcute';
import { PhotoViewer, Polaroid, type ViewerShot } from '@/components/polaroid';
import { DevelopingFilm } from '@/components/developing';
import { TypingDots } from '@/components/typing-dots';
import { IconSymbol } from '@/components/ui/icon-symbol';

import { NOTE_PAPER, Shape, Space, Type } from '@/constants/design';
import { Fonts, Romance, themed, withAlpha } from '@/constants/theme';
import { clockTime, voiceDuration } from '@/lib/format';
import { cardKindOf } from '@/lib/chat';
import { haptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { ASR_MAX_SECONDS, ASR_RECORDING } from '@/lib/media';
import { asrReadyUri, micDeniedHint } from '@/lib/recording';
import { synthesizeVoice, ttsReady } from '@/lib/tts';
import type { ChatMessage } from '@/lib/types';
import { findCharacter } from '@/store/app-store';
import { audioSession, claimVoicePlayback, releaseVoicePlayback } from '@/lib/audio-session';
import { copyIntoDocuments } from '@/lib/media-paths';

export type ReplyRef = { from: ChatMessage['from']; text: string };
/** 「+」面板的一项（D-081）：调用方决定有哪些 */
export type ChatExtra = {
  key: string;
  label: string;
  icon: ComponentProps<typeof IconSymbol>['name'];
  onPress: () => void;
};

/** 撤回时限（24 小时内可撤回） */
export const RECALL_WINDOW_MS = 24 * 60 * 60 * 1000;
/** 会话里照片的边长 */
const PHOTO = 220;
/** 新消息入场：从下方 10px 淡入升起（倒置列表里格子与列表各翻一次，方向不变） */
// 网页上不做（D-278）：倒置列表里入场动画会把格子留成悬空的，新气泡叠在上一条上面
const BUBBLE_ENTER = Platform.OS === 'web' ? undefined : FadeInUp.duration(240).withInitialValues({ transform: [{ translateY: 10 }] });

/** 输入框最多长到几行高，再多就在框里滚（D-229） */
const INPUT_MAX_LINES = 5;
const INPUT_LINE_H = 21;
/** 横滑引用（D-229）：往右拖过这么远松手 = 引用这条；最远跟手到 SWIPE_REPLY_MAX */
const SWIPE_REPLY_PX = 56;
const SWIPE_REPLY_MAX = 80;

/**
 * 横滑引用（D-229）：文字气泡往右拖，过线轻震一下、松手就引用这条——像 LINE / WhatsApp。
 * 只认明显的横向拖动（横向 > 竖向两倍），竖着滑仍然是滚列表；接管后不让列表抢走手势。
 */
function SwipeReply({ onReply, children }: { onReply?: () => void; children: ReactNode }) {
  const dx = useSharedValue(0);
  // 手势原点与「过线了」：只在手势事件里读写（同交友滑卡的 responder 写法，渲染期不碰 ref）
  const origin = useRef({ x: 0, y: 0 });
  const armed = useRef(false);
  const delta = (e: GestureResponderEvent) => ({
    x: e.nativeEvent.pageX - origin.current.x,
    y: e.nativeEvent.pageY - origin.current.y,
  });
  const reset = () => {
    armed.current = false;
    dx.set(withTiming(0, { duration: 180 }));
  };
  const responder = {
    onStartShouldSetResponderCapture: (e: GestureResponderEvent) => {
      origin.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      return false;
    },
    onMoveShouldSetResponder: (e: GestureResponderEvent) => {
      const d = delta(e);
      return d.x > 10 && Math.abs(d.x) > Math.abs(d.y) * 2;
    },
    onResponderTerminationRequest: () => false,
    onResponderMove: (e: GestureResponderEvent) => {
      const x = Math.max(0, Math.min(delta(e).x, SWIPE_REPLY_MAX));
      dx.set(x);
      if (x >= SWIPE_REPLY_PX && !armed.current) {
        armed.current = true;
        haptic.tick();
      } else if (x < SWIPE_REPLY_PX) armed.current = false;
    },
    onResponderRelease: () => {
      if (armed.current) onReply?.();
      reset();
    },
    onResponderTerminate: reset,
  };
  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dx.get() }] }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dx.get(), [12, SWIPE_REPLY_PX], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(dx.get(), [12, SWIPE_REPLY_PX], [0.6, 1], 'clamp') }],
  }));
  if (!onReply) return <>{children}</>;
  return (
    <View>
      <Animated.View style={[styles.swipeIcon, iconStyle]} pointerEvents="none">
        <MingCute name="reply" size={18} color={Romance.sub} />
      </Animated.View>
      <Animated.View style={rowStyle} {...responder}>
        {children}
      </Animated.View>
    </View>
  );
}

/** 卡片气泡（D-081）：怎么画由卡片种类注册表决定（core/cards，各玩法注册；D-086）；没注册的画一张只有标题的通用卡 */
function CardBody({ msg, dark }: { msg: ChatMessage; dark: boolean }) {
  const card = msg.card!;
  const kind = cardKindOf(card.type);
  return <>{kind?.render?.(card, dark) ?? <CardShell kicker="" title={card.title} subtitle={card.subtitle} dark={dark} />}</>;
}

/**
 * TA 的语音（D-048 / D-074）：点按走 TTS 真实发声（按句缓存）；
 * 没配 key 或合成失败时回落占位形态（点开看文字）。
 */
function VoiceBubble({
  text,
  color,
  characterId,
}: {
  text: string;
  color: string;
  characterId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [playing, setPlaying] = useState(false);
  const player = useAudioPlayer(null);
  const character = characterId ? findCharacter(characterId) : undefined;
  // 同一时间只放一条（D-196）：这条的「停」——被别的语音抢走时也走它
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useRef(() => {
    if (endTimer.current) clearTimeout(endTimer.current);
    endTimer.current = null;
    try {
      player.pause();
    } catch {}
    setPlaying(false);
  }).current;

  const onPress = async () => {
    // 能不能出声在按下那一刻问：登录状态是启动后才读到的，渲染时问会把「还没读到」记一辈子
    const canSpeak = Boolean(character) && ttsReady();
    if (!canSpeak || status === 'failed') {
      setOpen((v) => !v);
      return;
    }
    if (playing) {
      stop();
      releaseVoicePlayback(stop);
      return;
    }
    if (status !== 'ready') {
      setStatus('loading');
      const uri = await synthesizeVoice(text, character!);
      if (!uri) {
        setStatus('failed');
        setOpen(true);
        return;
      }
      player.replace({ uri });
      setStatus('ready');
    }
    await audioSession.playback();
    claimVoicePlayback(stop);
    player.seekTo(0);
    player.play();
    setPlaying(true);
    const secs = Math.min(59, Math.max(2, Math.round(text.length / 4)));
    endTimer.current = setTimeout(() => {
      setPlaying(false);
      releaseVoicePlayback(stop);
    }, secs * 1000 + 500);
  };

  return (
    <Pressable onPress={onPress}>
      <View style={styles.voiceRow}>
        {status === 'loading' ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <IconSymbol name={playing ? 'pause.fill' : 'play.fill'} size={14} color={color} />
        )}
        {[10, 16, 8, 14, 6, 12, 9].map((h, i) => (
          <View key={i} style={[styles.voiceBar, { height: h, backgroundColor: color }]} />
        ))}
        <Text style={[styles.voiceDuration, { color }]}>{voiceDuration(text)}</Text>
      </View>
      {open ? (
        <Text style={styles.voiceTranscript}>{text}</Text>
      ) : (
        <Pressable onPress={() => setOpen(true)} hitSlop={6}>
          <Text style={styles.voiceHint}>
            {status === 'failed'
              ? t('语音暂时没接通')
              : status === 'loading'
                ? t('TA 在开嗓…')
                : t('看文字')}
          </Text>
        </Pressable>
      )}
    </Pressable>
  );
}

/** 我的语音：真实音频，点按播放/暂停 */
function AudioVoiceBubble({ uri, durationMs, tint }: { uri: string; durationMs?: number; tint: string }) {
  const player = useAudioPlayer(uri);
  const [playing, setPlaying] = useState(false);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useRef(() => {
    if (endTimer.current) clearTimeout(endTimer.current);
    endTimer.current = null;
    try {
      player.pause();
    } catch {}
    setPlaying(false);
  }).current;
  const toggle = async () => {
    if (playing) {
      stop();
      releaseVoicePlayback(stop);
    } else {
      await audioSession.playback();
      claimVoicePlayback(stop);
      player.seekTo(0);
      player.play();
      setPlaying(true);
      const secs = (durationMs ?? 3000) / 1000;
      endTimer.current = setTimeout(() => {
        setPlaying(false);
        releaseVoicePlayback(stop);
      }, secs * 1000 + 300);
    }
  };
  const secs = Math.max(1, Math.round((durationMs ?? 0) / 1000));
  return (
    <Pressable onPress={toggle} style={styles.voiceRow}>
      <IconSymbol name={playing ? 'pause.fill' : 'play.fill'} size={14} color={tint} />
      {[10, 16, 8, 14, 6, 12, 9].map((h, i) => (
        <View key={i} style={[styles.voiceBar, { height: h, backgroundColor: tint }]} />
      ))}
      <Text style={[styles.voiceDuration, { color: tint }]}>
        0:{secs.toString().padStart(2, '0')}
      </Text>
    </Pressable>
  );
}

/** 外出里的说话人（D-254）：多人场每个人的名字 / 颜色 / 立绘；不认识的写「陌生人」 */
export type Speakers = Record<string, { name: string; color: string; characterId?: string }>;

const Bubble = memo(function Bubble({
  msg,
  color: baseColor,
  name: baseName,
  characterId: baseCharacterId,
  speakers,
  read,
  onLongPress,
  onOpenPhoto,
  onAvatarPress,
  onResend,
  onReply,
}: {
  msg: ChatMessage;
  color: string;
  name: string;
  characterId?: string;
  speakers?: Speakers;
  /** 横滑引用这条（D-229）；只有文字消息会传 */
  onReply?: (msg: ChatMessage) => void;
  /** 点 TA 的头像（D-110：打开资料页）；外出多人场带说话人的角色 id */
  onAvatarPress?: (characterId?: string) => void;
  /** 我的消息是否显示「已读」（TA 回过话即视为已读） */
  read?: boolean;
  onLongPress?: (msg: ChatMessage) => void;
  /** 拍立得点开看大图（D-056） */
  onOpenPhoto?: (shot: ViewerShot) => void;
  /** 她这条 TA 没回上（D-169）：点「重发」 */
  onResend?: (msg: ChatMessage) => void;
}) {
  // 拍立得（D-056）：生成的照片居中呈现——照片不是谁「说」的话，是你们的东西
  if (msg.kind === 'image' && msg.imageUri && msg.polaroid) {
    return (
      <View style={styles.polaroidRow}>
        <Polaroid
          uri={msg.imageUri}
          caption={msg.text || undefined}
          tiltKey={msg.id}
          onPress={() => onOpenPhoto?.({ uri: msg.imageUri!, caption: msg.text || undefined })}
          onLongPress={onLongPress ? () => onLongPress(msg) : undefined}
        />
      </View>
    );
  }
  if (msg.from === 'system') {
    return (
      <View style={styles.systemRow}>
        <Text style={msg.tone === 'hint' ? styles.hintText : styles.systemText}>{msg.text}</Text>
      </View>
    );
  }
  // 旁白（D-254）：环境、工作人员、小事件——不是谁的话，居中一条纸面上的斜体
  if (msg.speaker === 'narrator') {
    return (
      <View style={styles.narratorRow}>
        <Text style={styles.narratorText}>{msg.text}</Text>
      </View>
    );
  }
  // 多人场里是谁说的（D-254）
  const who = msg.speaker ? speakers?.[msg.speaker] : undefined;
  const color = who?.color ?? baseColor;
  const name = who?.name ?? baseName;
  const characterId = who ? who.characterId : baseCharacterId;
  const mine = msg.from === 'me';
  // 撤回占位：居中小字，无内容
  if (msg.recalled) {
    return (
      <View style={styles.systemRow}>
        <Text style={styles.recalledText}>
          {mine ? t('你撤回了一条消息') : t('{name} 撤回了一条消息', { name })}
        </Text>
      </View>
    );
  }
  const meta = (
    <View style={[styles.metaCol, mine ? styles.metaColMe : styles.metaColHim]}>
      {mine && read ? <Text style={styles.metaText}>{t('已读')}</Text> : null}
      <Text style={styles.metaText}>{clockTime(msg.at)}</Text>
    </View>
  );
  const textDark = !mine;
  const tint = textDark ? Romance.ink : '#FFFFFF';
  const bubbleTint = msg.kind === 'card' && msg.card ? cardKindOf(msg.card.type)?.bubbleColor : undefined;
  return (
    <View>
    <SwipeReply onReply={onReply ? () => onReply(msg) : undefined}>
    <View style={[styles.msgRow, mine ? styles.msgRowMe : styles.msgRowHim]}>
      {!mine && (
        <Pressable onPress={() => onAvatarPress?.(msg.speaker ?? baseCharacterId)} disabled={!onAvatarPress} hitSlop={6}>
          <CharAvatar name={name} color={color} size={Space.avatar.bubble} characterId={characterId} />
        </Pressable>
      )}
      {mine ? meta : null}
      <Pressable
        onLongPress={onLongPress ? () => onLongPress(msg) : undefined}
        delayLongPress={350}
        style={[
          styles.bubble,
          mine ? styles.bubbleMe : styles.bubbleHim,
          bubbleTint ? { backgroundColor: bubbleTint } : null,
          msg.note ? styles.noteBubble : null,
        ]}>
        {/* 多人场：气泡上方一行名字（D-254） */}
        {!mine && msg.speaker ? <Text style={styles.speakerName}>{name}</Text> : null}
        {/* 她对某一位说的（D-255）：气泡里先一行「@名字」 */}
        {mine && msg.toId && speakers?.[msg.toId] ? (
          <Text style={[styles.speakerName, styles.quoteTextLight]}>@{speakers[msg.toId].name}</Text>
        ) : null}
        {msg.replyTo ? (
          <View style={[styles.quote, !textDark && styles.quoteLight]}>
            <Text style={[styles.quoteName, !textDark && styles.quoteTextLight]}>
              {msg.replyTo.from === 'me' ? t('你') : name}
            </Text>
            <Text style={[styles.quoteText, !textDark && styles.quoteTextLight]} numberOfLines={1}>
              {msg.replyTo.text}
            </Text>
          </View>
        ) : null}
        {msg.kind === 'voice' && msg.audioUri ? (
          <View>
            <AudioVoiceBubble uri={msg.audioUri} durationMs={msg.durationMs} tint={tint} />
            {/* 她的语音识别结果（D-073）：小字回显；识别中 / 没听清给提示 */}
            {msg.mediaStatus === 'pending' ? (
              <Text style={[styles.mediaHint, !textDark && styles.mediaHintLight]}>{t('识别中…')}</Text>
            ) : msg.mediaStatus === 'failed' ? (
              <Text style={[styles.mediaHint, !textDark && styles.mediaHintLight]}>{t('没听清')}</Text>
            ) : msg.transcript ? (
              <Text style={[styles.mediaTranscript, !textDark && styles.mediaHintLight]}>
                {msg.transcript}
              </Text>
            ) : null}
          </View>
        ) : msg.kind === 'voice' ? (
          <VoiceBubble text={msg.text} color={color} characterId={characterId} />
        ) : msg.kind === 'image' && msg.imageUri ? (
          <View>
            <Image source={{ uri: msg.imageUri }} style={styles.photo} contentFit="cover" />
            {msg.text ? <Text style={[styles.photoCaption, !textDark && styles.mediaHintLight]}>{msg.text}</Text> : null}
            {/* 她的照片（D-073）：TA 看图中 / 没看清给提示；描述本身不上屏 */}
            {msg.mediaStatus === 'pending' ? (
              <Text style={[styles.mediaHint, !textDark && styles.mediaHintLight]}>{t('TA 在看…')}</Text>
            ) : msg.mediaStatus === 'failed' ? (
              <Text style={[styles.mediaHint, !textDark && styles.mediaHintLight]}>{t('TA 没看清这张')}</Text>
            ) : null}
          </View>
        ) : msg.kind === 'image' && !msg.imageUri ? (
          // TA 主动发的照片（D-130）：还在生成 = 一块正在显影的底（D-209）/ 没生成出来
          msg.mediaStatus === 'failed' ? (
            <Text style={[styles.mediaHint, !textDark && styles.mediaHintLight]}>{t('照片没洗出来')}</Text>
          ) : (
            <View>
              <DevelopingFilm width={PHOTO} />
              <Text style={[styles.mediaHint, !textDark && styles.mediaHintLight]}>{t('照片冲洗中…')}</Text>
            </View>
          )
        ) : msg.kind === 'card' && msg.card ? (
          <CardBody msg={msg} dark={textDark} />
        ) : msg.note ? (
          // 纸条（D-254）：米色纸、手写感的一小片
          <Text style={styles.noteText}>{msg.text}</Text>
        ) : (
          <Text style={[styles.bubbleText, !textDark && styles.bubbleTextMe]}>{msg.text}</Text>
        )}
      </Pressable>
      {!mine ? meta : null}
    </View>
    </SwipeReply>
    {mine && msg.failed ? (
      <Pressable onPress={onResend ? () => onResend(msg) : undefined} hitSlop={8} style={styles.failedRow}>
        <Text style={styles.failedText}>{t('没送到 · 重发')}</Text>
      </Pressable>
    ) : null}
    </View>
  );
});

export function ChatThread({
  messages,
  color,
  name,
  typing,
  typingLabel,
  onSend,
  onSendImage,
  onSendVoice,
  micGate,
  onResend,
  onRecall,
  onDelete,
  banner,
  cta,
  inputDisabled,
  placeholder,
  characterId,
  extras,
  onAvatarPress,
  speakers,
  actionBrackets,
  onSendNote,
  prefill,
}: {
  messages: ChatMessage[];
  color: string;
  name: string;
  typing?: boolean;
  typingLabel?: string;
  onSend: (text: string, replyTo?: ReplyRef) => void;
  /** 相册选图发送（不传则隐藏图片按钮） */
  onSendImage?: (uri: string) => void;
  /** 录音发送（不传则隐藏麦克风按钮） */
  onSendVoice?: (uri: string, durationMs: number) => void;
  /** 开始录音前先问一声（D-211：流量用完了就不录）；返回 false 就不录，提示由它自己给 */
  micGate?: () => boolean;
  /** 她那条 TA 没回上时点「重发」（D-169） */
  onResend?: (msg: ChatMessage) => void;
  /** 撤回（不传则长按菜单不出现撤回项） */
  onRecall?: (msg: ChatMessage) => void;
  /** 删除（本地移除） */
  onDelete?: (msg: ChatMessage) => void;
  /** 聊天流最顶端（最早消息之前）的一块内容 */
  banner?: ReactNode;
  /** 输入栏上方的一块内容（试聊的 offer 卡、外出的拍照按钮） */
  cta?: ReactNode;
  inputDisabled?: boolean;
  placeholder?: string;
  /** 有立绘时头像显示立绘（D-019） */
  characterId?: string;
  /** 「+」面板的项目（D-081）；不传则没有「+」 */
  extras?: ChatExtra[];
  /** 点 TA 的头像（D-110：资料页）；外出多人场带说话人的角色 id */
  onAvatarPress?: (characterId?: string) => void;
  /** 外出多人场的说话人（D-254） */
  speakers?: Speakers;
  /** 输入框左边的「（ ）」键（D-254 外出）：点一下插入一对括号，光标停在中间 */
  actionBrackets?: boolean;
  /** 递纸条（D-254）：有它就有「纸条」键，开着时发出去的是纸条 */
  onSendNote?: (text: string) => void;
  /** 往输入框里填一段（D-254 现成动作）；nonce 变了才填 */
  prefill?: { text: string; nonce: number };
}) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  // 外出（D-254）：光标位置（括号键插在这里）、纸条开关、现成动作的填入
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const [forcedSel, setForcedSel] = useState<{ start: number; end: number } | undefined>(undefined);
  const [noteMode, setNoteMode] = useState(false);
  const [lastPrefill, setLastPrefill] = useState(prefill?.nonce);
  if (prefill && prefill.nonce !== lastPrefill) {
    setLastPrefill(prefill.nonce);
    // 同一个现成动作连点两下不重复加（D-257）
    setDraft((d) => (!d.trim() ? prefill.text : d.includes(prefill.text) ? d : `${d}${prefill.text}`));
  }
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(null);
  const inputRef = useRef<TextInput>(null);
  useAutoGrow(inputRef, draft, INPUT_LINE_H * INPUT_MAX_LINES + 20);
  const [viewingShot, setViewingShot] = useState<ViewerShot | null>(null);
  const [extrasOpen, setExtrasOpen] = useState(false);
  // 长按消息的动作卡与删除确认（D-160：纸面底部卡，不用系统弹窗）
  const [actionSheet, setActionSheet] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  const [deleteMsg, setDeleteMsg] = useState<ChatMessage | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  // 录音格式按百度 ASR 要求：16k 单声道 wav（D-073）
  const recorder = useAudioRecorder(ASR_RECORDING);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartAt = useRef(0);

  // 倒序数据与已读集合只在消息变了才重算（D-197：每次击键不再重建）
  const data = useMemo(() => [...messages].reverse(), [messages]);
  // 打开会话的时刻（D-207）：之后才落下的消息才有入场动画与震动
  const [openedAt] = useState(() => Date.now());
  const lastArrival = useRef<string | null>(null);
  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.at < openedAt || last.id === lastArrival.current) return;
    lastArrival.current = last.id;
    if (last.from === 'him') haptic.soft();
  }, [messages, openedAt]);

  useEffect(
    () => () => {
      if (recordTimer.current) clearInterval(recordTimer.current);
    },
    []
  );

  // 键盘起着时输入栏不再垫 home indicator 的留白（D-223）：否则输入框和键盘之间空出一条
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // 「已读」：我的消息之后 TA 说过话，就算已读
  const readIds = useMemo(() => {
    let lastHimAt = -1;
    messages.forEach((m, i) => {
      if (m.from === 'him') lastHimAt = i;
    });
    return new Set(messages.filter((m, i) => m.from === 'me' && i < lastHimAt).map((m) => m.id));
  }, [messages]);

  const send = () => {
    const text = draft.trim();
    if (!text || inputDisabled) return;
    setDraft('');
    noteComposing('');
    if (noteMode && onSendNote) {
      setNoteMode(false);
      haptic.tap();
      onSendNote(text);
      return;
    }
    const ref = replyTo ?? undefined;
    setReplyTo(null);
    setExtrasOpen(false);
    haptic.tap();
    onSend(text, ref);
  };

  /** 长按菜单：引用 / 撤回（自己的、24h 内）/ 删除——纸面底部动作卡（D-160）；稳定引用，气泡 memo 才生效 */
  const openActions = useCallback(
    (msg: ChatMessage) => {
      // 动作在长按那一刻算好（撤回窗口要看 Date.now()），渲染期不再算
      const actions: SheetAction[] = [];
      if (msg.kind === 'text' && msg.text) {
        actions.push({ label: t('引用'), onPress: () => setReplyTo({ from: msg.from, text: msg.text }) });
      }
      if (onRecall && msg.from === 'me' && Date.now() - msg.at <= RECALL_WINDOW_MS) {
        actions.push({ label: t('撤回'), onPress: () => onRecall(msg) });
      }
      if (onDelete) actions.push({ label: t('删除'), destructive: true, onPress: () => setDeleteMsg(msg) });
      if (!actions.length) return;
      const title =
        msg.kind === 'image'
          ? t('[照片]')
          : msg.kind === 'voice'
            ? t('[语音]')
            : msg.kind === 'card'
              ? (msg.card?.title ?? '')
              : msg.text.slice(0, 40);
      setActionSheet({ title, actions });
    },
    [onRecall, onDelete]
  );
  /** 横滑引用（D-229）：同长按里的「引用」，引好直接把键盘叫起来 */
  const replyBySwipe = useCallback((msg: ChatMessage) => {
    setReplyTo({ from: msg.from, text: msg.text });
    inputRef.current?.focus();
  }, []);
  const renderItem = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <Animated.View entering={item.at >= openedAt ? BUBBLE_ENTER : undefined}>
        <Bubble
          msg={item}
          color={color}
          name={name}
          characterId={characterId}
          speakers={speakers}
          read={readIds.has(item.id)}
          onLongPress={openActions}
          onOpenPhoto={setViewingShot}
          onAvatarPress={onAvatarPress}
          onResend={onResend}
          onReply={item.kind === 'text' && item.text && !item.recalled && item.from !== 'system' ? replyBySwipe : undefined}
        />
      </Animated.View>
    ),
    [color, name, characterId, speakers, readIds, openActions, onAvatarPress, onResend, openedAt, replyBySwipe]
  );

  const pickImage = async () => {
    if (!onSendImage || inputDisabled) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      // 相册给的是 cache 路径（D-203）：拷进 Documents 再存进会话
      onSendImage(await copyIntoDocuments(result.assets[0].uri, 'photos'));
    }
  };

  /** 停止录音并发送（用户再点一下，或到 ASR 时长上限自动停） */
  const stopRecord = async () => {
    if (!recordTimer.current) return; // 已停过（自动停与手点可能同时到）
    clearInterval(recordTimer.current);
    recordTimer.current = null;
    await recorder.stop();
    await audioSession.playback();
    setRecording(false);
    const ms = Date.now() - recordStartAt.current;
    const uri = recorder.uri;
    // 网页上浏览器录的不是识别认的格式，先转一道（D-281）；App 里原样
    if (uri && ms >= 600) onSendVoice?.(await asrReadyUri(uri), ms);
  };

  /** 取消录音（D-223）：录错了直接丢掉，不发 */
  const cancelRecord = async () => {
    if (!recordTimer.current) return;
    clearInterval(recordTimer.current);
    recordTimer.current = null;
    await recorder.stop();
    await audioSession.playback();
    setRecording(false);
    haptic.tap();
  };

  const toggleRecord = async () => {
    if (!onSendVoice || inputDisabled) return;
    if (!recording) {
      if (micGate && !micGate()) return;
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        showAlert(t('需要麦克风权限'), micDeniedHint());
        return;
      }
      await audioSession.record();
      await recorder.prepareToRecordAsync();
      recorder.record();
      recordStartAt.current = Date.now();
      setRecordSecs(0);
      setRecording(true);
      recordTimer.current = setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartAt.current) / 1000);
        setRecordSecs(secs);
        // 百度 ASR 最长 60 秒：到点自动停止并发送（D-073）
        if (secs >= ASR_MAX_SECONDS) void stopRecord();
      }, 500);
    } else {
      await stopRecord();
    }
  };

  const hasDraft = draft.trim().length > 0 && !inputDisabled;
  const iconColor = inputDisabled ? Romance.faint : Romance.ink;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.listWrap}>
        <FlatList
          inverted
          data={data}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          windowSize={7}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          ListFooterComponent={banner ? <View style={styles.bannerWrap}>{banner}</View> : null}
          ListHeaderComponent={
            typing ? (
              <Animated.View entering={BUBBLE_ENTER} style={[styles.msgRow, styles.msgRowHim]}>
                <CharAvatar name={name} color={color} size={Space.avatar.bubble} characterId={characterId} />
                <View style={[styles.bubble, styles.bubbleHim]}>
                  {typingLabel ? <Text style={styles.typingText}>{typingLabel}</Text> : <TypingDots />}
                </View>
              </Animated.View>
            ) : null
          }
          keyboardDismissMode="interactive"
        />
      </View>
      <PhotoViewer shot={viewingShot} onClose={() => setViewingShot(null)} />
      <ActionSheet
        visible={!!actionSheet}
        title={actionSheet?.title}
        actions={actionSheet?.actions ?? []}
        onClose={() => setActionSheet(null)}
      />
      <ConfirmSheet
        visible={!!deleteMsg}
        title={t('删除这条消息？')}
        body={t('只从你的手机上删除，不会留下痕迹。')}
        confirmLabel={t('删除')}
        destructive
        onConfirm={() => deleteMsg && onDelete?.(deleteMsg)}
        onClose={() => setDeleteMsg(null)}
      />
      {cta}

      {/* 引用预览条 */}
      {replyTo ? (
        <View style={styles.replyBar}>
          <View style={styles.replyBody}>
            <Text style={styles.replyName}>
              {replyTo.from === 'me' ? t('引用自己的话') : t('回复 {name}', { name })}
            </Text>
            <Text style={styles.replyText} numberOfLines={1}>
              {replyTo.text}
            </Text>
          </View>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
            <MingCute name="close" size={18} color={Romance.sub} />
          </Pressable>
        </View>
      ) : null}

      {/* 键盘起着 / 「+」面板开着时，底部留白归键盘或面板，输入栏只留自己的 10 */}
      <View style={[styles.inputBar, { paddingBottom: keyboardUp || (extrasOpen && extras?.length) ? 10 : Math.max(insets.bottom, 10) }]}>
        {recording ? (
          <>
            {/* 录音中（D-091 → D-223）：整行让给录音条——左「×」取消（丢掉不发）、右箭头停止并发送；胶囊只放计时 */}
            <Pressable onPress={() => void cancelRecord()} hitSlop={6} style={styles.barBtn} accessibilityLabel={t('取消录音')}>
              <MingCute name="close" size={Space.iconBar} color={Romance.sub} />
            </Pressable>
            <View style={styles.recordingPill}>
              <View style={styles.recordingDot} />
              <Text style={styles.recordingTime}>0:{recordSecs.toString().padStart(2, '0')}</Text>
            </View>
            <Pressable onPress={() => void stopRecord()} hitSlop={8} style={styles.sendBtn} accessibilityLabel={t('停止录音并发送')}>
              <IconSymbol name="arrow.up" size={18} color="#FFFFFF" />
            </Pressable>
          </>
        ) : (
          <>
            {extras?.length ? (
              <Pressable
                onPress={() => {
                  // 打开面板时收起键盘：两者不同时占着底部
                  if (!extrasOpen) Keyboard.dismiss();
                  setExtrasOpen((v) => !v);
                }}
                hitSlop={6} style={styles.barBtn} disabled={inputDisabled} accessibilityLabel={t('更多')}>
                <MingCute name={extrasOpen ? 'close' : 'plus'} size={Space.iconBar} color={extrasOpen ? Romance.accent : iconColor} />
              </Pressable>
            ) : null}
            {onSendVoice ? (
              <Pressable onPress={toggleRecord} hitSlop={6} style={styles.barBtn} disabled={inputDisabled} accessibilityLabel={t('录语音')}>
                <MingCute name="mic" size={Space.iconBar} color={iconColor} />
              </Pressable>
            ) : null}
            {actionBrackets ? (
              <Pressable
                onPress={() => {
                  // 括号插在光标处，光标停在中间（D-254）
                  const at = Math.min(sel.start, draft.length);
                  const end = Math.min(sel.end, draft.length);
                  setDraft(`${draft.slice(0, at)}（）${draft.slice(end)}`);
                  setForcedSel({ start: at + 1, end: at + 1 });
                  inputRef.current?.focus();
                }}
                hitSlop={6}
                style={styles.barBtn}
                disabled={inputDisabled}
                accessibilityLabel={t('动作')}>
                <Text style={[styles.bracketKey, inputDisabled && styles.bracketKeyOff]}>（ ）</Text>
              </Pressable>
            ) : null}
            {onSendNote ? (
              <Pressable onPress={() => setNoteMode((v) => !v)} hitSlop={6} style={styles.barBtn} disabled={inputDisabled} accessibilityLabel={t('纸条')}>
                <MingCute name="notebook" size={Space.iconBar} color={noteMode ? Romance.accent : iconColor} />
              </Pressable>
            ) : null}
            {/* 多行（D-229）：长段落看得见全貌，最多长到 5 行；回车照旧是发送 */}
            <TextInput
              ref={inputRef}
              multiline
              style={[styles.input, noteMode && styles.inputNote, inputDisabled && styles.inputDisabled]}
              value={draft}
              onChangeText={(v) => {
                setDraft(v);
                noteComposing(v);
              }}
              selection={forcedSel}
              onSelectionChange={(e) => {
                setSel(e.nativeEvent.selection);
                if (forcedSel) setForcedSel(undefined);
              }}
              onFocus={() => setExtrasOpen(false)}
              placeholder={noteMode ? t('写在纸条上…') : (placeholder ?? t('说点什么…'))}
              placeholderTextColor={Romance.sub}
              editable={!inputDisabled}
              onSubmitEditing={send}
              returnKeyType="send"
              submitBehavior="submit"
              enterKeyHint="send"
              onKeyPress={enterToSend(send)}
            />
            {hasDraft ? (
              <Pressable onPress={send} hitSlop={8} style={styles.sendBtn} accessibilityLabel={t('发送')}>
                <IconSymbol name="arrow.up" size={18} color="#FFFFFF" />
              </Pressable>
            ) : onSendImage ? (
              <Pressable onPress={pickImage} hitSlop={6} style={styles.barBtn} disabled={inputDisabled} accessibilityLabel={t('选照片')}>
                <MingCute name="pic" size={Space.iconBar} color={iconColor} />
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      {/* 「+」面板（D-081） */}
      {extrasOpen && extras?.length ? (
        <View style={[styles.extrasPanel, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {extras.map((x) => (
            <Pressable
              key={x.key}
              style={styles.extraTile}
              onPress={() => {
                setExtrasOpen(false);
                x.onPress();
              }}>
              <View style={styles.extraIcon}>
                <IconSymbol name={x.icon} size={26} color={Romance.ink} />
              </View>
              <Text style={styles.extraLabel} numberOfLines={1}>
                {x.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    flex: { flex: 1 },
    // 聊天流（D-265）：一块白底，不铺壁纸——TA 的气泡是浅灰块，她的气泡是主题色
    listWrap: { flex: 1, backgroundColor: Romance.bg },
    list: { backgroundColor: 'transparent' },
    listContent: { paddingHorizontal: Space.screen, paddingTop: 12, paddingBottom: 8 },
    bannerWrap: { marginBottom: 10 },
    msgRow: { flexDirection: 'row', marginVertical: 5, alignItems: 'flex-end', gap: Space.inline },
    msgRowHim: { justifyContent: 'flex-start' },
    msgRowMe: { justifyContent: 'flex-end' },
    // 气泡（D-231）：圆润的聊天气泡、靠近说话人那一角收小，无描边无阴影
    bubble: {
      maxWidth: Space.bubbleMaxWidth,
      borderRadius: Shape.radiusBubble,
      paddingHorizontal: Space.bubbleX,
      paddingVertical: Space.bubbleY,
    },
    bubbleHim: { backgroundColor: Romance.bubbleHim, borderBottomLeftRadius: Shape.radiusTail },
    bubbleMe: { backgroundColor: Romance.bubbleMe, borderBottomRightRadius: Shape.radiusTail },
    bubbleText: { fontSize: Type.scale.body.size, lineHeight: 22, color: Romance.ink },
    bubbleTextMe: { color: '#FFFFFF' },
    typingText: { fontSize: Type.scale.sub.size, color: Romance.sub },
    systemRow: { alignItems: 'center', marginVertical: 8 },
    // 旁白（D-254）：居中、斜体、浅墨，像书里的一行描写
    narratorRow: { alignItems: 'center', marginVertical: 8, paddingHorizontal: Space.screen * 1.5 },
    narratorText: { fontSize: Type.scale.label.size, lineHeight: 20, fontStyle: 'italic', color: Romance.sub, textAlign: 'center' },
    speakerName: { fontSize: Type.scale.timestamp.size, fontWeight: '600', color: Romance.sub, marginBottom: 2 },
    // 纸条（D-254）：米色纸面（同 TA 的记事本）
    noteBubble: { backgroundColor: NOTE_PAPER.bg, borderWidth: Shape.stroke, borderColor: Romance.stroke },
    noteText: { fontSize: Type.scale.sub.size, lineHeight: 21, color: NOTE_PAPER.ink },
    bracketKey: { fontSize: Type.scale.body.size, fontWeight: '600', color: Romance.ink },
    bracketKeyOff: { color: Romance.faint },
    inputNote: { backgroundColor: NOTE_PAPER.bg },
    polaroidRow: { alignItems: 'center', marginVertical: 12 },
    // 系统条（D-265）：白底上一行居中的浅墨小字，不垫底；hint：主题色浅底胶囊
    systemText: {
      fontSize: Type.scale.caption.size,
      fontWeight: '500',
      color: Romance.sub,
      paddingHorizontal: 12,
      paddingVertical: 3,
      textAlign: 'center',
    },
    hintText: {
      fontSize: Type.scale.caption.size,
      color: Romance.accentStrong,
      backgroundColor: Romance.accentSoft,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: Shape.radiusPill,
      overflow: 'hidden',
      textAlign: 'center',
    },
    recalledText: { fontSize: Type.scale.caption.size, color: Romance.sub },
    quote: {
      borderLeftWidth: 3,
      borderLeftColor: Romance.faint,
      backgroundColor: withAlpha(Romance.ink, 0.05),
      borderRadius: Shape.radiusInner,
      paddingHorizontal: 8,
      paddingVertical: 5,
      marginBottom: 6,
    },
    quoteLight: { borderLeftColor: withAlpha('#FFFFFF', 0.6), backgroundColor: withAlpha('#FFFFFF', 0.18) },
    quoteName: { fontSize: Type.scale.timestamp.size, fontWeight: '600', color: Romance.sub },
    quoteText: { fontSize: Type.scale.caption.size, color: Romance.sub, marginTop: 1 },
    quoteTextLight: { color: withAlpha('#FFFFFF', 0.85) },
    metaCol: { justifyContent: 'flex-end', paddingBottom: 2 },
    metaColMe: { alignItems: 'flex-end' },
    metaColHim: { alignItems: 'flex-start' },
    metaText: { fontFamily: Fonts.label, fontSize: Type.scale.timestamp.size, color: Romance.sub, lineHeight: 14 },
    photo: { width: PHOTO, height: PHOTO, borderRadius: Shape.radiusInner, backgroundColor: Romance.line },
    photoCaption: { fontSize: Type.scale.label.size, color: Romance.sub, marginTop: 8, lineHeight: 19 },
    voiceRow: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 2 },
    voiceBar: { width: 3, borderRadius: 2, opacity: 0.75 },
    voiceDuration: { fontFamily: Fonts.label, fontSize: Type.scale.label.size, marginLeft: 6 },
    voiceHint: { fontSize: Type.scale.timestamp.size, color: Romance.sub, marginTop: 4 },
    voiceTranscript: { fontSize: Type.scale.sub.size, color: Romance.sub, marginTop: 6, lineHeight: 20 },
    failedRow: { alignSelf: 'flex-end', marginTop: -2, marginBottom: 6, paddingHorizontal: 4 },
    failedText: { fontSize: Type.scale.timestamp.size, color: Romance.accentStrong },
    mediaHint: { fontSize: Type.scale.timestamp.size, color: Romance.sub, marginTop: 4 },
    mediaHintLight: { color: withAlpha('#FFFFFF', 0.82) },
    mediaTranscript: { fontSize: Type.scale.label.size, color: Romance.sub, marginTop: 5, lineHeight: 18 },
    replyBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: Space.screen,
      paddingVertical: 8,
      backgroundColor: Romance.bg,
      borderTopWidth: 1,
      borderTopColor: Romance.line,
    },
    replyBody: { flex: 1 },
    replyName: { fontSize: Type.scale.timestamp.size, fontWeight: '600', color: Romance.accent },
    replyText: { fontSize: Type.scale.caption.size, color: Romance.sub, marginTop: 1 },
    // 输入栏（D-265）：白底、不画上沿——输入框自己是一块浅灰
    inputBar: {
      flexDirection: 'row',
      // 输入框长高时两边的按钮贴底（D-229）
      alignItems: 'flex-end',
      gap: Space.inlineLoose,
      paddingHorizontal: Space.screen,
      paddingTop: 8,
      backgroundColor: Romance.bg,
    },
    input: {
      flex: 1,
      minHeight: Space.inputHeight,
      maxHeight: INPUT_LINE_H * INPUT_MAX_LINES + 20,
      borderRadius: Shape.radiusBubble,
      backgroundColor: Romance.card,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 10,
      fontSize: Type.scale.md.size,
      lineHeight: INPUT_LINE_H,
      color: Romance.ink,
    },
    // 输入栏两边的图标按钮：占一个输入框的高，图标居中，框长高时贴底
    barBtn: { height: Space.inputHeight, justifyContent: 'center' },
    // 横滑引用时从气泡左边露出来的箭头
    swipeIcon: { position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center' },
    inputDisabled: { opacity: 0.5 },
    sendBtn: {
      width: Space.inputHeight,
      height: Space.inputHeight,
      borderRadius: Shape.radiusPill,
      backgroundColor: Romance.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // 录音条（D-091）：占满输入栏中段；计时用 Outfit，提示语放不下就尾部省略，绝不撑破
    recordingPill: {
      flex: 1,
      minWidth: 0,
      height: Space.inputHeight,
      borderRadius: Shape.radiusBubble,
      backgroundColor: Romance.card,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      overflow: 'hidden',
    },
    recordingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Romance.accentStrong },
    recordingTime: { fontFamily: Fonts.labelBold, fontSize: Type.scale.sub.size, color: Romance.accentStrong },
    extrasPanel: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: Space.screen,
      paddingTop: 12,
      backgroundColor: Romance.bg,
    },
    extraTile: { width: '25%', alignItems: 'center', paddingVertical: 8 },
    extraIcon: {
      width: 58,
      height: 58,
      borderRadius: Shape.radiusIcon,
      backgroundColor: Romance.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    extraLabel: { fontSize: Type.scale.timestamp.size, color: Romance.sub, marginTop: 6 },
  })
);
