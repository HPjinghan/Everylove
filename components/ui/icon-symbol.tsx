// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { SFSymbol, SymbolWeight } from 'expo-symbols';
import { ComponentProps } from 'react';
import { OpaqueColorValue, type StyleProp, type TextStyle } from 'react-native';

// SDK 57：expo-symbols 的 name 可以是按平台的对象，这里只认 SF Symbol 字符串（iOS 走 icon-symbol.ios.tsx，本文件是回落）
type IconMapping = Partial<Record<SFSymbol, ComponentProps<typeof MaterialIcons>['name']>>;
type IconSymbolName = SFSymbol;

/**
 * Add your SF Symbols to Material Icons mappings here.
 * - see Material Icons in the [Icons Directory](https://icons.expo.fyi).
 * - see SF Symbols in the [SF Symbols](https://developer.apple.com/sf-symbols/) app.
 */
const MAPPING = {
  'house.fill': 'home',
  'paperplane.fill': 'send',
  'chevron.left.forwardslash.chevron.right': 'code',
  'chevron.right': 'chevron-right',
  checkmark: 'check',
  'person.2.fill': 'group',
  'chevron.up': 'expand-less',
  // 网页预览用（App 只跑 iOS，走 SF Symbols）
  'chevron.left': 'chevron-left',
  'arrow.up': 'arrow-upward',
  'delete.left': 'backspace',
  'location.fill': 'place',
  xmark: 'close',
  'figure.walk': 'directions-walk',
  'gift.fill': 'redeem',
  iphone: 'smartphone',
  'mappin.and.ellipse': 'place',
  trash: 'delete',
  lock: 'lock',
  'lock.open': 'lock-open',
  paperplane: 'send',
  'play.fill': 'play-arrow',
  'pause.fill': 'pause',
  'arrow.up.circle.fill': 'arrow-circle-up',
  globe: 'language',
} satisfies IconMapping;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 * This ensures a consistent look across platforms, and optimal resource usage.
 * Icon `name`s are based on SF Symbols and require manual mapping to Material Icons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={(MAPPING as IconMapping)[name] ?? 'help-outline'} style={style} />;
}
