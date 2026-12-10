/**
 * 设计 token · 非色彩（D-265 白桃乌龙：一部白色的小手机）——颜色在 constants/theme.ts；这里是形状 / 字号 / 间距。
 *
 * 一句话：白底墨字，一点主题色。层级靠字号与留白——大标题靠左；成组的东西收进一块暖灰的块（设置的分组、一张卡、
 * 一个输入框、一条气泡），通栏列表平铺只隔一根细线。形状只有两种：圆润方块（物件：头像、图块、卡片、图片）
 * 与胶囊（动作：按钮、chip、输入栏）。主按钮是墨色胶囊；主题色只给活的东西（她的气泡、未读、好奇、选中、关系往前走的那一步）。
 * 不用毛玻璃、不用渐变、不铺暗纹；阴影只用 Elevation 两档。仪式时刻的标题用衬线（theme.ts serifFont）。
 * 界面只引这里与 Romance token，不手写圆角 / 字号 / hex。
 */

import { StyleSheet } from 'react-native';

/** 形状 · 描边 */
export const Shape = {
  /** 默认圆角：卡片、浅灰块、图片 */
  radius: 16,
  /** 嵌套内层（分段选中块、小缩略图、小标签） */
  radiusInner: 10,
  /** 输入框（多行）；单行输入栏用胶囊 */
  radiusInput: 14,
  /** 聊天气泡与尾角 */
  radiusBubble: 20,
  radiusTail: 6,
  /** 按钮：胶囊 */
  radiusButton: 999,
  /** 胶囊（chip、角标、输入栏） */
  radiusPill: 999,
  /** 桌面 App 图块：圆润的方块（边长 60 → 18） */
  radiusIcon: 18,
  /** 桌面小组件、通知横幅 */
  radiusWidget: 24,
  /** Dock 托盘 */
  radiusDock: 32,
  /** 底部抽屉的上两角 */
  radiusSheet: 28,
  /** 相纸（拍立得的白框）与框里的照片：纸是方的，只收一点角 */
  radiusPaper: 6,
  radiusPhoto: 3,
  /** 手机外壳 */
  radiusShell: 44,
  /** 结构性分隔线：一根细线（颜色 = Romance.stroke）——列表行间、输入栏上沿 */
  stroke: StyleSheet.hairlineWidth,
  /** 看得见的细边：outline 按钮 */
  border: 1,
  /** 加重的边：选中的选项、一屏一问里的大输入框底线 */
  borderStrong: 2,
  /** 卡片不描边、不投影：层级靠 白底 / 浅灰块；浮起的东西用 Elevation */
  shadow: 'none',
} as const;

/** 字体：Outfit（数字、时钟、拉丁标签、时间戳）/ 系统字体（正文与中日韩文字）/ 系统衬线（头像单字与仪式时刻） */
export const Type = {
  label: 'Outfit',
  body: 'system-ui',
  /** 角色头像单字 */
  initial: 'Noto Serif SC',
  scale: {
    // RN iOS 按行高裁字形，小于 1 会把字的顶切掉，故取 1（D-104）
    clock: { size: 84, lineHeight: 1, letterSpacing: -2, weight: '600' },
    display: { size: 30, lineHeight: 1, weight: '600' },
    // 大标题（D-265）：App 顶栏的标题、一屏一问的问题；分区标题次一档
    largeTitle: { size: 28, weight: '700' },
    section: { size: 20, weight: '700' },
    // 手机 App 的常用字号：标题 17 / 正文 17 / 次要 15 / 注脚 13 / 说明 12 / 时间 11
    screenTitle: { size: 17, weight: '600' },
    cardTitle: { size: 17, weight: '600' },
    nav: { size: 17, weight: '400' },
    body: { size: 17, lineHeight: 22, weight: '400' },
    label: { size: 13, weight: '500' },
    eyebrow: { size: 13, letterSpacing: 0, weight: '400', color: 'muted' },
    caption: { size: 12, weight: '400', color: 'muted' },
    timestamp: { size: 11, weight: '500', color: 'muted' },
    // 下面是字号阶梯（D-199）：界面里的 fontSize 只从这里取，不手写数字；≥ 28 的展示型数字（时钟 / 计时 / 金额）各屏自定
    // xs 只给角标 / 键盘字母这种贴在图形上的小标签；说明、提示、手写字至少 caption 12（D-229）
    xs: { size: 10, weight: '400' },
    sub: { size: 15, weight: '400' },
    md: { size: 16, weight: '400' },
    lg: { size: 18, weight: '500' },
    xl: { size: 20, weight: '600' },
    xxl: { size: 22, weight: '600' },
    h2: { size: 24, weight: '600' },
    h1: { size: 26, weight: '600' },
  },
} as const;

/**
 * 系统字号放大的上限（D-229）：开了「更大字体」时，正文跟着放大不设限；
 * 尺寸固定的控件（按钮 / 分段 / chip / 顶栏 / 桌面图块标签 / 角标）最多放大到 CONTROL，
 * 展示型大数字（桌面时钟、天气温度）最多到 DISPLAY——再大就撑破版式。
 */
export const CONTROL_FONT_SCALE = 1.3;
export const DISPLAY_FONT_SCALE = 1.1;

/** 间距 */
export const Space = {
  /** 屏幕左右留白；块之间的垂直间距 */
  screen: 20,
  /** 行内元素间距（头像 · 文字 · 时间戳） */
  inline: 8,
  inlineLoose: 10,
  /** 卡片 / 列表行内距 14 × 16（列表行约 50pt 高） */
  cardY: 14,
  cardX: 16,
  /** 大按钮 / Dock 图块之间 */
  tileGap: 22,
  tileGapLoose: 26,
  /** 桌面图标网格：4 列，行高 104，图块 60 + 标签 */
  desktopCols: 4,
  desktopRow: 104,
  appTile: 60,
  /** Match 卡片：宽 342、3:4；后层卡 scale .94 下移 14 */
  matchCardWidth: 342,
  matchCardRatio: 3 / 4,
  matchBehindScale: 0.94,
  matchBehindOffset: 14,
  /** 气泡：内距 10 × 14、最大宽 75% */
  bubbleY: 10,
  bubbleX: 14,
  bubbleMaxWidth: '75%',
  /** 输入栏高 40；状态栏 54；顶栏左右槽位 84 */
  inputHeight: 40,
  statusBar: 54,
  topBarSlot: 84,
  /** 图标：图块内 30，栏内 22–24 */
  iconTile: 30,
  iconBar: 24,
  /** 桌面页码点（D-100）：Dock 上方 14、直径 6 */
  pageDot: 6,
  pageDotGap: 14,
  /** Dock（D-100）：高 102、距底 26 */
  dockHeight: 102,
  dockBottom: 26,
  avatar: { card: 54, row: 36, bubble: 32 },
} as const;

/**
 * 浮起：只给浮在内容上的东西一点影子——low = 分段选中块 / 拍立得 / 桌面图块与小组件，high = 底部抽屉与通知横幅。
 * 普通卡片、按钮、列表都不用。
 */
export const Elevation = {
  low: { shadowColor: '#000000', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  high: { shadowColor: '#000000', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
} as const;

/**
 * 壁纸上的两道环（D-265）：主题自带的壁纸 = 浅底 + 从右上角荡开的两道宽环（ring ring）。
 * 全按容器宽度的比例：圆心、两道环的直径、环的宽度——整屏和设置里的小样是同一个图形。
 */
export const Pattern = {
  rings: { centerX: 0.94, centerY: 0.2, diameters: [1.24, 2.08], band: 0.17 },
} as const;

/** TA 的手机里的记事本卡（D-100）：唯一的米色纸面，只用在这一处 */
export const NOTE_PAPER = { bg: '#FFFBEA', ink: '#5B4A2E' } as const;

/** 拍立得倾角（D-100）：±0.6–1.8°，按 key 稳定取一个 */
export const POLAROID_TILTS = [-1.8, -1.5, -1.2, -1, -0.6, 0.6, 0.8, 1.2, 1.4, 1.8] as const;
