/**
 * 网页版的手机框（D-278～D-280）：电脑和平板的浏览器不是手机的形状，这部「手机」不跟着摊开——
 * 框里用 iframe 再开一次自己，里面那份看到的窗口永远是手机的大小，所有界面（弹层、抽屉、按窗口宽度排的版式）原样成立。
 * - 浏览器窗口本身就是普通手机的大小：框铺满整个窗口，不留边、没有圆角；
 * - 别的大小：页面中间立一部 390 × 844 的手机，放不下就整部等比缩小，不压扁、不裁掉。
 * 两种样子是同一个 iframe 换样式，拖窗口时里面的 App 不会重开。
 * 真手机上与 iframe 里面的那一份不走这里。外面这一份只画框，不启动 App（根布局据此不挂导航与后台任务）。
 */

import { useSyncExternalStore, type CSSProperties } from 'react';

import { Elevation, Shape } from '@/constants/design';
import { Romance } from '@/constants/theme';
import { fitScale, isOuterFrame, isPhoneSizedWindow, PHONE } from '@/lib/web-shell';

export const shouldFrame = isOuterFrame;

const onResize = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
const currentScale = () => fitScale(window.innerWidth, window.innerHeight);
const currentFill = () => isPhoneSizedWindow(window.innerWidth, window.innerHeight);

export function WebPhoneFrame() {
  const fill = useSyncExternalStore(onResize, currentFill);
  const scale = useSyncExternalStore(onResize, currentScale);
  const { shadowOffset, shadowRadius, shadowOpacity } = Elevation.high;
  // 里面那份从同一个地址开，带链接进来的人落在同一页
  const src = window.location.pathname + window.location.search + window.location.hash;

  // 占位的这一块：铺满时就是整个窗口；否则是缩过之后的大小，居中靠它
  const slot: CSSProperties = fill
    ? { position: 'relative', flex: 'none', width: '100%', height: '100%' }
    : { position: 'relative', flex: 'none', width: PHONE.width * scale, height: PHONE.height * scale };
  // 手机本身：铺满时跟着窗口；否则按原尺寸排版，再整部缩到占位的那一块里
  const phone: CSSProperties = fill
    ? { width: '100%', height: '100%', transform: 'none', borderRadius: 0, boxShadow: 'none' }
    : {
        width: PHONE.width,
        height: PHONE.height,
        transform: `scale(${scale})`,
        borderRadius: Shape.radiusShell,
        boxShadow: `${shadowOffset.width}px ${shadowOffset.height}px ${shadowRadius}px rgba(0, 0, 0, ${shadowOpacity})`,
      };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: Romance.card,
      }}>
      <div style={slot}>
        <iframe
          title="ringring"
          src={src}
          allow="microphone; geolocation; clipboard-write; autoplay"
          style={{ position: 'absolute', top: 0, left: 0, transformOrigin: '0 0', border: 0, backgroundColor: Romance.bg, ...phone }}
        />
      </div>
    </div>
  );
}
