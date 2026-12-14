/**
 * 等一下的遮罩（D-283）：有一件不该被打断的事在办（lib/busy 的 withBusy：付款、恢复购买）——
 * 整屏盖一层、中间一个转圈，底下什么都点不了、也滑不回上一页；事办完自己收。宿主 <BusyHost /> 挂在根布局。
 * 不用 RN Modal：办完紧跟着的弹窗（showAlert 是 Modal）才不会和它抢。
 */

import { useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Card } from '@/components/card';
import { Elevation } from '@/constants/design';
import { Romance, themed, withAlpha } from '@/constants/theme';
import { isBusy, subscribeBusy } from '@/lib/busy';

export function BusyHost() {
  const on = useSyncExternalStore(subscribeBusy, isBusy, isBusy);
  if (!on) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(160)}
      style={styles.veil}
      accessibilityViewIsModal
      accessibilityRole="progressbar"
      onStartShouldSetResponder={() => true}>
      <Card style={styles.tile}>
        <ActivityIndicator color={Romance.accent} />
      </Card>
    </Animated.View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    veil: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(Romance.ink, 0.3),
    },
    tile: { padding: 22, ...Elevation.high },
  })
);
