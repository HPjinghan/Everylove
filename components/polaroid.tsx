/**
 * 拍立得（D-056；D-265）：生成照片的统一呈现——白色相纸（小圆角、一点浮起）、内距 6/6/16、照片区 1:1、
 * 下方 12 muted 手写字（D-229），微微歪着（±0.6–1.8°，倾角由 key 决定）。title = 相纸下沿写一个大一号的名字（配对成功）。
 * 会话流里居中（不是对话气泡——照片不是谁「说」的话，是你们的东西）；相册同框。
 * PhotoViewer：点开看大图 + 分享（expo-sharing 调系统分享面板）。
 */

import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { Modal, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';

import { showAlert } from '@/components/action-sheet';
import { Button } from '@/components/button';
import { MingCute, type MingCuteName } from '@/components/mingcute';
import { Elevation, POLAROID_TILTS, Shape, Type } from '@/constants/design';
import { Romance, themed, withAlpha } from '@/constants/theme';
import { t } from '@/lib/i18n';

/** 每张照片一个稳定的小倾角（±0.6–1.8°），像随手贴在桌上 */
/** 相纸四边留的白：平常 6；带名字的大相纸 10 */
const PAD = 6;
const PAD_LARGE = 10;

export function tiltFor(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return POLAROID_TILTS[Math.abs(h) % POLAROID_TILTS.length];
}

export function Polaroid({
  uri,
  source,
  caption,
  title,
  width = 210,
  tiltKey,
  onPress,
  onLongPress,
}: {
  uri?: string;
  /** 内置图（种子立绘）用它；和 uri 二选一 */
  source?: ImageSourcePropType;
  caption?: string;
  /** 大一号的墨字（名字），替掉手写字那一行 */
  title?: string;
  width?: number;
  /** 倾角种子（通常传消息 id）；不传则不歪 */
  tiltKey?: string;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const pad = title ? PAD_LARGE : PAD;
  const img = width - pad * 2;
  const rotate = tiltKey ? `${tiltFor(tiltKey)}deg` : '0deg';
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      delayLongPress={350}
      style={[styles.frame, title ? styles.frameLarge : null, { width, transform: [{ rotate }] }]}>
      <Image source={source ?? { uri }} style={[styles.photo, { width: img, height: img }]} contentFit="cover" contentPosition="top" />
      {title ? (
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      ) : (
        <Text style={styles.caption} numberOfLines={1}>
          {caption ?? ' '}
        </Text>
      )}
    </Pressable>
  );
}

/** 空状态（D-229）：一张还没洗出东西的空相纸，中间一枚淡淡的图标——空状态不用彩色 emoji */
export function BlankPolaroid({ icon, width = 96, tiltKey = 'empty' }: { icon: MingCuteName; width?: number; tiltKey?: string }) {
  const img = width - PAD * 2;
  return (
    <View style={[styles.frame, styles.frameBlank, { width, transform: [{ rotate: `${tiltFor(tiltKey)}deg` }] }]}>
      <View style={[styles.photo, styles.blank, { width: img, height: img }]}>
        <MingCute name={icon} size={Math.round(img * 0.4)} color={Romance.faint} />
      </View>
      <Text style={styles.caption}> </Text>
    </View>
  );
}

export interface ViewerShot {
  uri: string;
  caption?: string;
}

/** 大图查看：暗场 + 大拍立得 + 分享 */
export function PhotoViewer({ shot, onClose }: { shot: ViewerShot | null; onClose: () => void }) {
  const share = async () => {
    if (!shot) return;
    if (!(await Sharing.isAvailableAsync())) {
      showAlert(t('这台设备不支持分享'), t('换真机试试。'));
      return;
    }
    await Sharing.shareAsync(shot.uri).catch(() => {});
  };
  return (
    <Modal visible={!!shot} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.viewer} onPress={onClose}>
        {shot ? (
          <>
            <Pressable onPress={() => {}}>
              <Polaroid uri={shot.uri} caption={shot.caption} width={300} />
            </Pressable>
            <View style={styles.viewerBtns}>
              <Button label={t('分享')} onPress={share} size="md" />
              <Button label={t('关闭')} onPress={onClose} size="md" variant="secondary" />
            </View>
          </>
        ) : null}
      </Pressable>
    </Modal>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    frame: {
      backgroundColor: Romance.bg,
      borderRadius: Shape.radiusPaper,
      paddingTop: PAD,
      paddingHorizontal: PAD,
      paddingBottom: 16,
      alignItems: 'center',
      ...Elevation.low,
    },
    frameLarge: { paddingTop: PAD_LARGE, paddingHorizontal: PAD_LARGE, paddingBottom: 14 },
    // 空相纸落在白底上：没有影子托着就看不见，补一根细边
    frameBlank: { borderWidth: Shape.stroke, borderColor: Romance.stroke },
    photo: { borderRadius: Shape.radiusPhoto, backgroundColor: Romance.card },
    blank: { alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: Type.scale.lg.size, fontWeight: '700', color: Romance.ink, marginTop: 12, textAlign: 'center' },
    // 手写字幕是她的话，不上 Outfit（D-199）
    caption: { fontSize: Type.scale.caption.size, color: Romance.sub, marginTop: 6, textAlign: 'center' },
    viewer: {
      flex: 1,
      backgroundColor: withAlpha(Romance.ink, 0.92),
      alignItems: 'center',
      justifyContent: 'center',
      padding: 18,
    },
    viewerBtns: { flexDirection: 'row', gap: 14, marginTop: 26 },
  })
);
