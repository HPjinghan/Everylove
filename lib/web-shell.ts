/**
 * 网页版（D-278）：这一份页面是不是「只画手机框的外面那一份」。
 * 宽屏的浏览器里页面开两份：外面一份画框，框里的 iframe 再开一次自己、那一份才是 App（components/web-frame.web.tsx）。
 * 外面那一份不该碰登录状态、不该跑任何任务——按这个判断让开。App（iOS）与测试里恒为 false。
 */

/** 比这宽才套框（手机横过来也到不了） */
export const FRAME_MIN_WIDTH = 600;

export const isOuterFrame =
  typeof window !== 'undefined' && typeof document !== 'undefined' && window.self === window.top && window.innerWidth >= FRAME_MIN_WIDTH;

/**
 * 网页版还没接上的：她的麦克风（语音消息）与电话——浏览器录出来的不是识别那头认的格式。
 * 接好之前这两个入口不摆（会话里的麦克风键、顶栏的电话键、桌面的电话图标）。
 */
export const VOICE_INPUT = process.env.EXPO_OS !== 'web';
