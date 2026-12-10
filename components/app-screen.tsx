import { useRouter } from 'expo-router';
import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FixedPalette, usePalette } from '@/components/palette';
import { useGuardedPress } from '@/components/press-guard';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { CONTROL_FONT_SCALE, Shape, Space, Type } from '@/constants/design';
import { Fonts, Romance, themed } from '@/constants/theme';
import { t } from '@/lib/i18n';

/** 纯拉丁的 App 名（Messages / X）走 Outfit——设计系统「数字与拉丁标签」那一档（D-206） */
const LATIN = /^[A-Za-z0-9 .]+$/;

/**
 * 手机壳内 App 的通用外框（D-021；D-265 白桃乌龙）：白底、不画顶栏的底线——左一枚墨色「‹」、紧跟靠左的大标题、
 * 右动作槽（用 HeaderAction，浅灰胶囊）。内容区同一块白底。桌面制导航深度 +1，返回必须处处可达。
 */
export function AppScreen({
  title,
  children,
  right,
  onBack,
  fixedPalette,
}: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
  /** 覆盖返回行为（新手流逃生门等场景，D-058） */
  onBack?: () => void;
  /** 第三方类 App 不跟主题（D-258）：整页用 BASE_PALETTE */
  fixedPalette?: boolean;
}) {
  const screen = (
    <Frame title={title} right={right} onBack={onBack}>
      {children}
    </Frame>
  );
  return fixedPalette ? <FixedPalette>{screen}</FixedPalette> : screen;
}

function Frame({ title, children, right, onBack }: { title: string; children: ReactNode; right?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const p = usePalette();
  return (
    <View style={[styles.screen, { backgroundColor: p.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() =>
            onBack ? onBack() : router.canGoBack() ? router.back() : router.replace('/')
          }
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('返回')}
          style={styles.back}>
          <IconSymbol name="chevron.left" size={20} color={p.ink} />
        </Pressable>
        <Text style={[styles.title, LATIN.test(title) && styles.titleLatin]} numberOfLines={1} maxFontSizeMultiplier={CONTROL_FONT_SCALE}>
          {title}
        </Text>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

/** 顶栏右侧的文字动作（D-265）：浅灰胶囊里的墨色字 15/600（禁用变浅） */
export function HeaderAction({
  label,
  onPress,
  disabled,
  cooldownMs,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  /** 连点冷却毫秒数（D-121），默认 600；0 = 不冷却 */
  cooldownMs?: number;
}) {
  const press = useGuardedPress(onPress, cooldownMs);
  return (
    <Pressable
      onPress={press}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      style={({ pressed }) => [styles.action, pressed && !disabled && styles.actionPressed]}>
      <Text style={[styles.actionText, disabled && styles.actionDisabled]} numberOfLines={1} maxFontSizeMultiplier={CONTROL_FONT_SCALE}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: Romance.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      // 「‹」的触摸块往左让出 8，字形才和下面内容的左沿对齐
      paddingLeft: Space.screen - 8,
      paddingRight: Space.screen,
      paddingBottom: 10,
      minHeight: 52,
      backgroundColor: Romance.bg,
    },
    back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    title: {
      flex: 1,
      marginLeft: 4,
      fontSize: Type.scale.largeTitle.size,
      fontWeight: Type.scale.largeTitle.weight,
      color: Romance.ink,
    },
    titleLatin: { fontFamily: Fonts.labelBold, fontWeight: '400' },
    right: { flexDirection: 'row', alignItems: 'center', gap: Space.inline, marginLeft: Space.inline },
    action: {
      backgroundColor: Romance.card,
      borderRadius: Shape.radiusPill,
      paddingVertical: 8,
      paddingHorizontal: 14,
    },
    actionPressed: { opacity: 0.6 },
    actionText: { fontSize: Type.scale.sub.size, fontWeight: '600', color: Romance.ink },
    actionDisabled: { color: Romance.faint },
    body: { flex: 1 },
  })
);
