/**
 * 表单 primitive（D-265 白桃乌龙）：
 * - Field：字段标签 15/600 + 说明 12 muted，包住控件
 * - Input：浅灰块、圆角 14、内距 14×16、17 墨字、无描边；占位符 muted。多行时顶部对齐。
 */

import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { Shape, Type } from '@/constants/design';
import { Romance, themed } from '@/constants/theme';

export function Field({
  label,
  hint,
  required,
  children,
  style,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <View style={styles.control}>{children}</View>
    </View>
  );
}

export function Input({ style, multiline, ...props }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={Romance.sub}
      {...props}
      multiline={multiline}
      style={[styles.input, multiline && styles.inputMulti, style]}
    />
  );
}

const styles = themed(() =>
  StyleSheet.create({
    field: { marginTop: 24 },
    label: { fontSize: Type.scale.sub.size, fontWeight: '600', color: Romance.ink },
    hint: { fontSize: Type.scale.caption.size, color: Romance.sub, marginTop: 3 },
    control: { marginTop: 10 },
    input: {
      backgroundColor: Romance.card,
      borderRadius: Shape.radiusInput,
      paddingVertical: 14,
      paddingHorizontal: 16,
      fontSize: Type.scale.body.size,
      color: Romance.ink,
    },
    inputMulti: { minHeight: 120, textAlignVertical: 'top', lineHeight: 22 },
  })
);
