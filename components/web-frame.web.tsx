/**
 * 网页版的手机框（D-278 / D-279）：电脑和平板的浏览器不是手机的形状，这部「手机」不跟着摊开——页面中间立一部手机，
 * 框里用 iframe 再开一次自己。里面那份看到的窗口永远是手机大小，所有界面（弹层、抽屉、按窗口宽度排的版式）原样成立。
 * 窗口放不下整部手机时整部等比缩小，不压扁、不裁掉。手机上与 iframe 里面的那一份不套框。
 * 外面这一份只画框，不启动 App（根布局据此不挂导航与后台任务）。
 */

import { useSyncExternalStore } from 'react';

import { Elevation, Shape } from '@/constants/design';
import { Romance } from '@/constants/theme';
import { fitScale, isOuterFrame, PHONE } from '@/lib/web-shell';

export const shouldFrame = isOuterFrame;

const onResize = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
const currentScale = () => fitScale(window.innerWidth, window.innerHeight);

export function WebPhoneFrame() {
  const scale = useSyncExternalStore(onResize, currentScale);
  const { shadowOffset, shadowRadius, shadowOpacity } = Elevation.high;
  // 里面那份从同一个地址开，带链接进来的人落在同一页
  const src = window.location.pathname + window.location.search + window.location.hash;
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
      {/* 占位的这一块是缩过之后的大小，居中靠它；手机本身按原尺寸排版，再整部缩到这一块里 */}
      <div style={{ position: 'relative', flex: 'none', width: PHONE.width * scale, height: PHONE.height * scale }}>
        <iframe
          title="ringring"
          src={src}
          allow="microphone; geolocation; clipboard-write; autoplay"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: PHONE.width,
            height: PHONE.height,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
            border: 0,
            borderRadius: Shape.radiusShell,
            backgroundColor: Romance.bg,
            boxShadow: `${shadowOffset.width}px ${shadowOffset.height}px ${shadowRadius}px rgba(0, 0, 0, ${shadowOpacity})`,
          }}
        />
      </div>
    </div>
  );
}
