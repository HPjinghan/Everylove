/**
 * 底部抽屉（D-160 / D-164；D-265 白桃乌龙）：替代系统 Alert / ActionSheet——遮罩 ink 40% 淡入，白色抽屉贴着屏幕底升上来，
 * 上两角圆、顶上一枚小把手；选择都在拇指够得着的地方做。
 * - ActionSheet：长按消息那类「几个动作选一个」：顶部摘要（13 muted）、每个动作一块浅灰行 17/500 墨字靠左
 *   （危险动作 danger 色，当前选中的行尾打勾），最下「取消」。
 * - ConfirmSheet：「真的要删？」那类二次确认：标题 22/700、说明 15/22 muted、取消 paper / 确认 primary（破坏性 = danger）。
 * - showAlert(title, body?, buttons?)：与 Alert.alert 同签名的全局入口（D-164，全项目不再用系统弹窗）——
 *   没有按钮 = 通知卡（一颗「好」）；一个非取消按钮 = 确认卡；两个以上 = 动作卡；style 'cancel' 的按钮变成 paper「取消」。
 *   宿主 <SheetHost /> 挂在根布局，一次只出一张，连着弹的排队、上一张淡出后再出。
 * 点遮罩 = 取消。
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, useAnimatedValue, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Elevation, Shape, Space, Type } from '@/constants/design';
import { Romance, themed, withAlpha } from '@/constants/theme';
import { t } from '@/lib/i18n';

export interface SheetAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** 行首的小东西（头像），有它这一行就靠左排（D-255 对谁说） */
  leading?: ReactNode;
  /** 当前选中的那一行：行尾打勾 */
  selected?: boolean;
}

/** 抽屉升起的距离与时长：遮罩由 Modal 淡入，抽屉自己从下面升 24 */
const RISE = { from: 24, ms: 220 };

/** 遮罩 + 贴底的白色抽屉：把手、内容、底部安全区 */
function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const y = useAnimatedValue(RISE.from);
  useEffect(() => {
    Animated.timing(y, { toValue: 0, duration: RISE.ms, useNativeDriver: true }).start();
  }, [y]);
  return (
    <Pressable style={styles.overlay} onPress={onClose}>
      <Animated.View style={{ transform: [{ translateY: y }] }}>
        <Pressable onPress={() => {}} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          <View style={styles.grabber} />
          {children}
        </Pressable>
      </Animated.View>
    </Pressable>
  );
}

/** 说明文字：长的（记忆库那种）能滚 */
function Body({ text, style }: { text: string; style?: object }) {
  return (
    <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyScrollInner} bounces={false}>
      <Text style={[styles.confirmBody, style]}>{text}</Text>
    </ScrollView>
  );
}

/** 自己放内容的底部抽屉（口味选择、时间选择这类）：同一张白色抽屉，里面的东西调用方给 */
export function BottomSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Sheet onClose={onClose}>{children}</Sheet>
    </Modal>
  );
}

export function ActionSheet({
  visible,
  title,
  body,
  actions,
  cancelLabel,
  onClose,
}: {
  visible: boolean;
  /** 顶部一行摘要（比如被长按的那条消息），可不给 */
  title?: string;
  /** 摘要下的说明，可不给 */
  body?: string;
  actions: SheetAction[];
  cancelLabel?: string;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Sheet onClose={onClose}>
        {title || body ? (
          <View style={styles.head}>
            {title ? (
              <Text style={body ? styles.confirmTitle : styles.title} numberOfLines={2}>
                {title}
              </Text>
            ) : null}
            {body ? <Body text={body} style={styles.headBody} /> : null}
          </View>
        ) : null}
        <View style={styles.rows}>
          {actions.map((a, i) => (
            <Pressable
              key={`${i}-${a.label}`}
              onPress={() => {
                onClose();
                a.onPress();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: !!a.selected }}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
              {a.leading}
              <Text style={[styles.rowText, a.destructive && styles.rowDanger]} numberOfLines={2}>{a.label}</Text>
              {a.selected ? <IconSymbol name="checkmark" size={16} color={Romance.accent} /> : null}
            </Pressable>
          ))}
        </View>
        <Button label={cancelLabel ?? t('取消')} variant="outline" size="lg" style={styles.cancel} onPress={onClose} />
      </Sheet>
    </Modal>
  );
}

export function ConfirmSheet({
  visible,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  destructive,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  /** 删除这类破坏性动作：确认键用 danger 底（D-198） */
  destructive?: boolean;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Sheet onClose={onClose}>
        <Text style={styles.confirmTitle}>{title}</Text>
        {body ? <Body text={body} /> : null}
        <View style={styles.confirmActions}>
          <Button label={cancelLabel ?? t('取消')} variant="paper" size="lg" style={styles.flex} onPress={onClose} />
          <Button
            label={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            size="lg"
            style={styles.flex}
            onPress={() => {
              onClose();
              onConfirm();
            }}
          />
        </View>
      </Sheet>
    </Modal>
  );
}

/** 通知卡：标题 + 说明 + 一颗按钮 */
function NoticeSheet({
  visible,
  title,
  body,
  label,
  onClose,
}: {
  visible: boolean;
  title: string;
  body?: string;
  label: string;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Sheet onClose={onClose}>
        <Text style={styles.confirmTitle}>{title}</Text>
        {body ? <Body text={body} /> : null}
        <View style={styles.confirmActions}>
          <Button label={label} variant="primary" size="lg" style={styles.flex} onPress={onClose} />
        </View>
      </Sheet>
    </Modal>
  );
}

/* ── 全局入口：与 Alert.alert 同签名（D-164） ── */

export interface AlertButton {
  text: string;
  style?: 'cancel' | 'destructive' | 'default';
  onPress?: () => void;
}

interface AlertRequest {
  title: string;
  body?: string;
  buttons: AlertButton[];
}

let emit: ((req: AlertRequest) => void) | null = null;

export function showAlert(title: string, body?: string, buttons?: AlertButton[]): void {
  emit?.({ title, body, buttons: buttons ?? [] });
}

/** 上一张淡出到下一张出现的间隔（RN Modal 连着开关会闪） */
const NEXT_DELAY_MS = 260;

export function SheetHost() {
  const [current, setCurrent] = useState<AlertRequest | null>(null);
  const queue = useRef<AlertRequest[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    emit = (req) => {
      queue.current.push(req);
      if (!timer.current) {
        setCurrent((cur) => cur ?? queue.current.shift() ?? null);
      }
    };
    return () => {
      emit = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const close = () => {
    setCurrent(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      const next = queue.current.shift();
      if (next) setCurrent(next);
    }, NEXT_DELAY_MS);
  };

  if (!current) return null;
  const cancel = current.buttons.find((b) => b.style === 'cancel');
  const acts = current.buttons.filter((b) => b.style !== 'cancel');
  const onCancel = () => {
    close();
    cancel?.onPress?.();
  };
  if (acts.length === 0) {
    return <NoticeSheet visible title={current.title} body={current.body} label={cancel?.text ?? t('好')} onClose={onCancel} />;
  }
  if (acts.length === 1) {
    return (
      <ConfirmSheet
        visible
        title={current.title}
        body={current.body}
        confirmLabel={acts[0].text}
        cancelLabel={cancel?.text}
        destructive={acts[0].style === 'destructive'}
        onConfirm={() => acts[0].onPress?.()}
        onClose={onCancel}
      />
    );
  }
  return (
    <ActionSheet
      visible
      title={current.title}
      body={current.body}
      actions={acts.map((b) => ({ label: b.text, destructive: b.style === 'destructive', onPress: () => b.onPress?.() }))}
      cancelLabel={cancel?.text}
      onClose={onCancel}
    />
  );
}

const styles = themed(() =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: withAlpha(Romance.ink, 0.4),
    },
    sheet: {
      backgroundColor: Romance.bg,
      borderTopLeftRadius: Shape.radiusSheet,
      borderTopRightRadius: Shape.radiusSheet,
      paddingHorizontal: Space.screen,
      paddingTop: 10,
      ...Elevation.high,
    },
    grabber: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: Shape.radiusPill,
      backgroundColor: Romance.stroke,
      marginBottom: 18,
    },
    head: { gap: 4, marginBottom: 14 },
    title: { fontSize: Type.scale.label.size, lineHeight: 18, color: Romance.sub },
    headBody: { marginTop: 0 },
    rows: { gap: Space.inline },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 54,
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: Shape.radius,
      backgroundColor: Romance.card,
    },
    rowPressed: { opacity: 0.6 },
    rowText: { flex: 1, fontSize: Type.scale.body.size, fontWeight: '500', color: Romance.ink },
    rowDanger: { color: Romance.danger },
    cancel: { marginTop: 12 },
    confirmTitle: { fontSize: Type.scale.xxl.size, lineHeight: 28, fontWeight: '700', color: Romance.ink },
    bodyScroll: { maxHeight: 280 },
    bodyScrollInner: { flexGrow: 0 },
    confirmBody: { fontSize: Type.scale.sub.size, lineHeight: 22, color: Romance.sub, marginTop: 8 },
    confirmActions: { flexDirection: 'row', gap: Space.inlineLoose, marginTop: 22 },
    flex: { flex: 1 },
  })
);
