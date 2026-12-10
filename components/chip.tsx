/**
 * 选项 primitive（D-265 白桃乌龙）：
 * - Chip：浅灰胶囊、墨字 15/500；选中 = 墨色底白字 600。onboarding / 创造 / 身份 / 交友口味都用它。
 * - Segmented：分段控件——浅灰轨道里一块白色选中块（带一点浮起），选中墨字 600。
 */

import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { usePalette } from '@/components/palette';
import { CONTROL_FONT_SCALE, Elevation, Shape, Type } from '@/constants/design';
import { Romance, themed } from '@/constants/theme';

export function Chip({
  label,
  selected,
  onPress,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={[styles.chip, selected && { backgroundColor: p.ink }, style]}>
      <Text style={[styles.chipText, selected && styles.chipTextOn]} maxFontSizeMultiplier={CONTROL_FONT_SCALE}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tone = 'card',
  style,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  /** 底色：白（默认）或 paper（设置页语言分段） */
  tone?: 'card' | 'paper';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.seg, tone === 'paper' && styles.segPaper, style]}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.segItem, on && styles.segItemOn]}>
            <Text style={[styles.segText, on && styles.segTextOn]} maxFontSizeMultiplier={CONTROL_FONT_SCALE}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    chip: { backgroundColor: Romance.line, borderRadius: Shape.radiusPill, paddingVertical: 9, paddingHorizontal: 16 },
    chipText: { fontSize: Type.scale.sub.size, fontWeight: '500', color: Romance.ink },
    chipTextOn: { color: '#FFFFFF', fontWeight: '600' },
    seg: { flexDirection: 'row', backgroundColor: Romance.line, borderRadius: Shape.radiusPill, padding: 3 },
    segPaper: { backgroundColor: Romance.line },
    segItem: { paddingVertical: 7, paddingHorizontal: 16, borderRadius: Shape.radiusPill },
    segItemOn: { backgroundColor: Romance.bg, ...Elevation.low },
    segText: { fontSize: Type.scale.label.size, fontWeight: '500', color: Romance.sub },
    segTextOn: { color: Romance.ink, fontWeight: '600' },
  })
);
