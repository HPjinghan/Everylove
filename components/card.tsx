/**
 * 内容卡片 primitive（D-265 白桃乌龙）：白底上的浅灰块、圆角 16、不描边不投影——只给「拿得起来的东西」（一张卡、一个物件）。
 * 列表与设置行不包卡片，平铺、行间一根细线（Divider）。新界面的卡片一律用它。
 */

import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Shape, Space } from '@/constants/design';
import { Romance, themed } from '@/constants/theme';

export function Card({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  return <View style={[styles.card, padded && styles.padded, style]}>{children}</View>;
}

/** 分区线（细线）；soft = 更浅一档，给同一组里行与行之间 */
export function Divider({ style, soft }: { style?: StyleProp<ViewStyle>; soft?: boolean }) {
  return <View style={[styles.divider, soft && styles.dividerSoft, style]} />;
}

const styles = themed(() =>
  StyleSheet.create({
    card: {
      backgroundColor: Romance.card,
      borderRadius: Shape.radius,
    },
    padded: { paddingVertical: Space.cardY, paddingHorizontal: Space.cardX },
    divider: { height: Shape.stroke, backgroundColor: Romance.stroke, alignSelf: 'stretch' },
    dividerSoft: { backgroundColor: Romance.line },
  })
);
