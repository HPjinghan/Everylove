/**
 * 网页版的手机框（D-278）：电脑和平板的浏览器很宽，这部「手机」不摊开——页面中间立一部手机大小的框，
 * 框里用 iframe 再开一次自己。里面那份看到的窗口就是手机大小，所有界面（弹层、抽屉、按窗口宽度排的版式）原样成立。
 * 手机浏览器（窄屏）与 iframe 里面的那一份不套框。外面这一份只画框，不启动 App（根布局据此不挂导航与后台任务）。
 */

import { Shape, Elevation } from '@/constants/design';
import { Romance } from '@/constants/theme';
import { isOuterFrame } from '@/lib/web-shell';

/** 手机的逻辑尺寸；窗口矮的时候框跟着矮，不缩放 */
const PHONE = { width: 390, height: 844, margin: 24 };
export const shouldFrame = isOuterFrame;

export function WebPhoneFrame() {
  const { shadowOffset, shadowRadius, shadowOpacity } = Elevation.high;
  // 里面那份从同一个地址开，带链接进来的人落在同一页
  const src = window.location.pathname + window.location.search + window.location.hash;
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', backgroundColor: Romance.card }}>
      <iframe
        title="ringring"
        src={src}
        allow="microphone; geolocation; clipboard-write; autoplay"
        style={{
          width: PHONE.width,
          height: `min(${PHONE.height}px, calc(100% - ${PHONE.margin * 2}px))`,
          border: 0,
          borderRadius: Shape.radiusShell,
          backgroundColor: Romance.bg,
          boxShadow: `${shadowOffset.width}px ${shadowOffset.height}px ${shadowRadius}px rgba(0, 0, 0, ${shadowOpacity})`,
        }}
      />
    </div>
  );
}
