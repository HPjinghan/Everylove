import { Platform } from 'react-native';

/**
 * 主题（D-258；D-265 白桃乌龙）：设置 → 主题换的是**系统向 App 的主题色一族**（Messages / 通讯录 / 记事本 / 日历 / 设置 / 外出……的
 * 选中、她的气泡、未读、链接、灰块里那一点点色）和主题自带的那块壁纸；屏幕底、字色、分隔线、主按钮（墨色）、危险红是中性的，不跟主题。
 * 第三方类 App（X / 交友 / 外卖 / 幸运签）不跟主题：它们用 `<AppScreen fixedPalette>` 圈起来，里面的
 * primitive 经 usePalette() 取 BASE_PALETTE，文件里直接引 BASE_PALETTE。
 * 壁纸是另一件事（D-258）：默认铺主题自带的纸，也可以换成照片（store.wallpaper，components/wallpaper.tsx）。
 * 机制：Romance 是可变对象（applyTheme 整体覆写）；模块级 StyleSheet.create 都包在 themed(() => ...) 里——
 * 按主题版本缓存的 Proxy，切主题后根布局以 key 重挂载全树，样式在访问时按新配色重建。非色彩规格在 constants/design.ts。
 */

export interface RomancePalette {
  /** 屏幕底：白 */
  bg: string;
  /** 放在白底上的浅灰块：卡片、输入框、TA 的气泡（D-265：层级 = 白底 → 浅灰块，不描边不投影） */
  card: string;
  ink: string;
  sub: string;
  faint: string;
  accent: string;
  accentSoft: string;
  /** 浅色分隔线 / 占位底：hairline 与浅底都用它 */
  line: string;
  /** 结构性分隔线 */
  stroke: string;
  /** 深一档的强调色：强调字、聊天纸的涂鸦、暗纹 */
  accentStrong: string;
  gold: string;
  night: string;
  bubbleHim: string;
  bubbleMe: string;
  danger: string;
}

/** 跟主题走的那几个键；其余是中性的 */
type ThemeKeys = 'card' | 'accent' | 'accentSoft' | 'accentStrong' | 'bubbleMe';

/**
 * 中性底（D-265 白桃乌龙）：白底、暖灰的块、墨色的字、细分隔线；主题色默认是我们自己的品牌粉，只给「活的东西」。
 * 也是第三方类 App 用的那一套（不跟主题）。
 */
export const BASE_PALETTE: RomancePalette = {
  bg: '#FFFFFF', card: '#F6F3F1', ink: '#262022', sub: '#8F878A', faint: '#CBC4C6',
  accent: '#E8578A', accentSoft: '#FCEBF1', line: '#EEEAE8', stroke: '#E4DFDD',
  accentStrong: '#C2185B', gold: '#E0B98A', night: '#262022',
  bubbleHim: '#F6F3F1', bubbleMe: '#E8578A', danger: '#E5484D',
};

export type ThemeId = 'paper' | 'dawn' | 'eight' | 'sea' | 'matcha' | 'milk';

export interface Theme {
  label: string;
  /** 跟主题走的那几个色 */
  colors: Pick<RomancePalette, ThemeKeys>;
  /** 主题自带的壁纸（D-265）：一块很浅的底色 + 两道环的颜色（同一族、深一档） */
  paper: { bg: string; pattern: string };
}

/** 六个主题（D-258）：纸面 = 品牌粉配暖白的壁纸（默认）；其余各一族颜色，白字压在主题色上要读得清；card = 带一点主题色的浅灰块 */
export const THEMES: Record<ThemeId, Theme> = {
  paper: {
    label: '纸面',
    colors: { card: BASE_PALETTE.card, accent: '#E8578A', accentSoft: '#FCEBF1', accentStrong: '#C2185B', bubbleMe: '#E8578A' },
    paper: { bg: '#F8F0ED', pattern: '#F1E5E1' },
  },
  dawn: {
    label: '拂晓',
    colors: { card: '#F7F4F2', accent: '#E8693F', accentSoft: '#FFF0E8', accentStrong: '#B8481F', bubbleMe: '#E8693F' },
    paper: { bg: '#FDEFE6', pattern: '#F9DCCB' },
  },
  eight: {
    label: '晚八点',
    colors: { card: '#F5F3F8', accent: '#7E5FD0', accentSoft: '#F1ECFA', accentStrong: '#5C3FAE', bubbleMe: '#7E5FD0' },
    paper: { bg: '#F0EBF9', pattern: '#DED4F2' },
  },
  sea: {
    label: '归墟',
    colors: { card: '#F2F5F7', accent: '#2F86BE', accentSoft: '#E6F2F9', accentStrong: '#1F6593', bubbleMe: '#2F86BE' },
    paper: { bg: '#E8F3F9', pattern: '#CFE5F2' },
  },
  matcha: {
    label: '抹茶',
    colors: { card: '#F3F6F1', accent: '#4F9142', accentSoft: '#EAF4E5', accentStrong: '#356E2A', bubbleMe: '#4F9142' },
    paper: { bg: '#ECF4E6', pattern: '#D6E8CB' },
  },
  milk: {
    label: '奶白',
    colors: { card: '#F7F5F1', accent: '#A87B4F', accentSoft: '#F7EFE4', accentStrong: '#7E5833', bubbleMe: '#A87B4F' },
    paper: { bg: '#F8F1E6', pattern: '#EDDFC9' },
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const DEFAULT_THEME: ThemeId = 'paper';

export function isThemeId(id: unknown): id is ThemeId {
  return typeof id === 'string' && id in THEMES;
}

/** 某个主题下的整套配色 */
export function paletteOf(id: ThemeId): RomancePalette {
  const colors = THEMES[id].colors;
  // TA 的气泡就是那块浅灰（跟着主题带一点色）
  return { ...BASE_PALETTE, ...colors, bubbleHim: colors.card };
}

/** token 色的半透明版（D-100）：遮罩 / 暗场用它，不手写 rgba；只接受 #RRGGBB */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** 全局可变配色对象：applyTheme 覆写；界面里 Romance.x 的内联引用在重挂载后取到新值 */
export const Romance: RomancePalette = paletteOf(DEFAULT_THEME);

let themeVersion = 0;
let currentTheme: ThemeId = DEFAULT_THEME;

/** 应用主题：覆写 Romance、版本 +1（themed 样式按新配色重建）；同一个主题不重复 */
export function applyTheme(id: ThemeId): void {
  if (id === currentTheme) return;
  currentTheme = id;
  Object.assign(Romance, paletteOf(id));
  themeVersion++;
}

/**
 * 包住模块级 StyleSheet.create：返回按主题版本缓存重建的样式代理。
 * 切主题 → 根布局 key 重挂载 → 组件重新访问 styles.x → 工厂按新 Romance 重跑。
 */
export function themed<T extends object>(factory: () => T): T {
  let cachedVersion = -1;
  let cached: T | null = null;
  return new Proxy({} as T, {
    get(_target, prop) {
      if (cachedVersion !== themeVersion || cached === null) {
        cached = factory();
        cachedVersion = themeVersion;
      }
      return (cached as Record<PropertyKey, unknown>)[prop];
    },
  });
}

/**
 * 设计系统字体（D-265）：label = Outfit 500（数字、拉丁标签、时间戳）、labelBold = Outfit 600（时钟、大数字、拉丁 App 名）——
 * 几何圆的数字，干净不幼；正文与所有中日韩文字用系统字体。字体在 app/_layout.tsx 用 useFonts 加载。
 * serif = 仪式时刻的衬线（配对成功、缔结、升级、传记）：系统自带的宋体 / 明朝 / 明朝体，按界面语言取，见 serifFont()。
 */
const OUTFIT = { label: 'Outfit_500Medium', labelBold: 'Outfit_600SemiBold' };
/** 头像单字（D-100）：iOS 用系统自带的宋体（Songti SC），不另装 CJK 字体 */
const INITIAL_IOS = 'Songti SC';

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
    initial: INITIAL_IOS,
    ...OUTFIT,
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
    initial: 'serif',
    ...OUTFIT,
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
    label: "'Outfit_500Medium', 'Outfit', system-ui, sans-serif",
    labelBold: "'Outfit_600SemiBold', 'Outfit', system-ui, sans-serif",
    initial: "'Noto Serif SC', 'Songti SC', serif",
  },
});

/** 各语言系统自带的衬线（iOS）：中 宋体 / 日 明朝 / 韩 明朝体 / 英 New York */
const SERIF_IOS: Record<string, string> = {
  zh: 'Songti SC',
  ja: 'Hiragino Mincho ProN',
  ko: 'AppleMyungjo',
  en: 'ui-serif',
};

/**
 * 仪式时刻的衬线（D-265）：系统 = 无衬线，心动 = 衬线。按界面语言取系统自带的那一款；非 iOS 回落通用 serif。
 * 用法：`{ fontFamily: serifFont(getLang()) }`——只给配对成功 / 缔结 / 升级 / 传记这类时刻的标题与正文，不进日常界面。
 */
export function serifFont(lang: string): string {
  if (Platform.OS === 'ios') return SERIF_IOS[lang] ?? SERIF_IOS.en;
  if (Platform.OS === 'web') return "'Songti SC', 'Noto Serif SC', 'Hiragino Mincho ProN', Georgia, serif";
  return 'serif';
}
