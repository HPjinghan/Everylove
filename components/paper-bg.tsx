/**
 * 背景上的两道环（D-265；规格在 constants/design.ts 的 Pattern.rings）：从右上角荡开的两道宽环——ring ring。
 * 只做背景，不进内容区：主题自带的壁纸（components/wallpaper.tsx 的 ThemePaper）铺主题色深一档的环，
 * TA 的手机锁屏在角色色上铺白 8% 的环。绝对铺满，放在容器的第一个子节点，后面的内容自然压在上面。
 * 尺寸按容器宽度的比例算，所以桌面整屏和设置里的小样是同一个图形。
 */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pattern } from '@/constants/design';

export function RingBackground({ color, alpha = 1 }: { color: string; alpha?: number }) {
  const [w, setW] = useState(0);
  const spec = Pattern.rings;
  const cx = w * spec.centerX;
  const cy = w * spec.centerY;
  const band = w * spec.band;
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.clip]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0
        ? spec.diameters.map((k) => {
            const d = w * k;
            return (
              <View
                key={k}
                style={{
                  position: 'absolute',
                  left: cx - d / 2,
                  top: cy - d / 2,
                  width: d,
                  height: d,
                  borderRadius: d / 2,
                  borderWidth: band,
                  borderColor: color,
                  opacity: alpha,
                }}
              />
            );
          })
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
