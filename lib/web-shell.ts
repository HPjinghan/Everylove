/**
 * 网页版（D-278～D-280）：这一份页面是不是「只画手机框的外面那一份」，以及那部手机画多大。
 * 手机以外的设备（电脑、平板）上页面开两份：外面一份画框，框里的 iframe 再开一次自己、那一份才是 App（components/web-frame.web.tsx）。
 * 外面那一份不该碰登录状态、不该跑任何任务——按这个判断让开。App（iOS）与测试里恒为 false。
 */

/** 框里那部手机的逻辑尺寸：里面的 App 永远看到这么大的窗口，浏览器窗口怎么拉都不变 */
export const PHONE = { width: 390, height: 844 } as const;

/** 短边不到这么宽的屏幕才算手机（最大的手机约 430～480，折叠屏摊开与平板都在它之上） */
const PHONE_MAX_SHORT_SIDE = 600;

/**
 * 这台设备是不是手机——手机上页面直接铺满，别的设备一律套框。
 * 看的是屏幕、不是浏览器窗口：电脑上把窗口拖窄、键盘升起把窗口挤矮，都不会让判断翻过来。
 */
export function isPhoneScreen(d: { screenW: number; screenH: number; coarse: boolean; ua: string }): boolean {
  const touch = d.coarse || /Mobi|Android|iPhone|iPod/i.test(d.ua);
  return touch && Math.min(d.screenW, d.screenH) < PHONE_MAX_SHORT_SIDE;
}

/**
 * 这块窗口本身是不是一部普通手机的大小（D-280）：竖着，宽 320～480，高是宽的 1.5～2.5 倍
 * （从 360 × 640 的小屏到 430 × 932 的大屏都在里面）。是的话 App 直接铺满这块窗口，不再另画一部手机。
 */
export function isPhoneSizedWindow(winW: number, winH: number): boolean {
  return winW >= 320 && winW <= 480 && winH >= winW * 1.5 && winH <= winW * 2.5;
}

/**
 * 手机框在这么大的窗口里画多大（D-279）：整部手机等比缩小到放得下，四周留一点边；不放大。
 * 只有这一个倍数——宽高一起缩，所以窗口再矮再扁，框也还是手机的比例。
 */
export function fitScale(winW: number, winH: number): number {
  const margin = Math.min(24, Math.round(Math.min(winW, winH) * 0.04));
  const s = Math.min(1, (winW - margin * 2) / PHONE.width, (winH - margin * 2) / PHONE.height);
  return Math.max(0.1, s);
}

const onWebPage = typeof window !== 'undefined' && typeof document !== 'undefined' && typeof navigator !== 'undefined';

export const isOuterFrame =
  onWebPage &&
  window.self === window.top &&
  !isPhoneScreen({
    screenW: window.screen.width,
    screenH: window.screen.height,
    coarse: window.matchMedia('(pointer: coarse)').matches,
    ua: navigator.userAgent,
  });

/**
 * 网页版还没接上的：她的麦克风（语音消息）与电话——浏览器录出来的不是识别那头认的格式。
 * 接好之前这两个入口不摆（会话里的麦克风键、顶栏的电话键、桌面的电话图标）。
 */
export const VOICE_INPUT = process.env.EXPO_OS !== 'web';
