import { Outfit_500Medium } from '@expo-google-fonts/outfit/500Medium';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit/600SemiBold';
import { Stack, useRouter } from 'expo-router';
// SDK 56 起 expo-router 不再兼容 @react-navigation/*：主题从它自带的入口拿（D-102）
import { DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import 'react-native-reanimated';

// 底座启动（D-086）：把所有玩法装进 core/ 的插槽——必须在任何回合 / 任务之前
import '@/features';

import { SheetHost } from '@/components/action-sheet';
import { BusyHost } from '@/components/busy';
import { ToastHost } from '@/components/toast';
import { shouldFrame, WebPhoneFrame } from '@/components/web-frame';
import { applyTheme, Romance } from '@/constants/theme';
import { runJobs } from '@/core/jobs';
import { currentChatProvider } from '@/core/providers';
import { authConfigured, ensureGuestSession } from '@/lib/auth';
import { audioSession } from '@/lib/audio-session';
import { loadEnginePreference } from '@/lib/engine';
import { setLang } from '@/lib/i18n';
import { initCloudSync } from '@/lib/sync';
import { onNotificationOpened } from '@/lib/notifications';
import { useAppStore, useHydrated } from '@/store/app-store';

SplashScreen.preventAutoHideAsync();

/** 分享流（D-117）：别的 App 分享进来 → 取出文字 / 链接 / 图片 → 去「转给他」选人；只在 EAS Build 里有原生扩展，Expo Go 永远没有 intent */
function ShareIntentGate() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  useEffect(() => {
    if (!hasShareIntent) return;
    const image = shareIntent.files?.find((f) => f.mimeType?.startsWith('image/'))?.path;
    const params = { text: shareIntent.text ?? '', url: shareIntent.webUrl ?? '', image: image ?? '' };
    resetShareIntent();
    router.push({ pathname: '/share', params } as never);
  }, [hasShareIntent, shareIntent, resetShareIntent, router]);
  return null;
}

/** 通知点开进会话（D-170）：TA 主动 / 召回 / 外卖到了的通知带 bondId，点开直达那段会话；她自己的外卖进外卖 App */
function NotificationGate() {
  const router = useRouter();
  useEffect(
    () =>
      onNotificationOpened((target) => {
        const bonds = useAppStore.getState().bonds;
        try {
          if (target.bondId && bonds.some((b) => b.id === target.bondId)) {
            router.push({ pathname: '/bond/[bondId]', params: { bondId: target.bondId } });
          } else if (target.screen) {
            router.push(target.screen as never);
          }
        } catch (e) {
          console.warn('[notifications] 点开跳转失败：', e);
        }
      }),
    [router]
  );
  return null;
}

export const unstable_settings = {
  anchor: 'index',
};

/** 网页版（D-278）：宽屏的浏览器里外面这一份只画手机框，App 在框里的那一份启动；手机上和 App 里直接就是 App */
export default function Root() {
  return shouldFrame ? <WebPhoneFrame /> : <RootLayout />;
}

function RootLayout() {
  const hydrated = useHydrated();
  // 设计系统字体（D-265）：Outfit 管数字与拉丁标签；加载失败也放行（回落系统字体）
  const [fontsReady, fontError] = useFonts({ Outfit_500Medium, Outfit_600SemiBold });
  const ready = hydrated && (fontsReady || !!fontError);
  // 主题（D-258）与语言（D-066）：水合即应用；切换时 key 重挂载全树让 themed()/t() 生效。壁纸不在这里——桌面自己从 store 读
  const theme = useAppStore((s) => s.theme);
  const language = useAppStore((s) => s.language);
  if (hydrated) {
    applyTheme(theme);
    setLang(language);
  }
  const navTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: Romance.bg,
      primary: Romance.accent,
      card: Romance.bg,
      text: Romance.ink,
    },
  };
  // 启动：后台任务（种子帖 / 天气 / 心跳 / 发帖 / 爽约 / TA 的记事本……全在 features/schedulers.ts 登记）。
  // onboarding 门禁是声明式的（app/index.tsx 桌面），根布局不做任何命令式跳转——首帧跳转会崩在 assertIsReady。
  // 引擎偏好（D-106）：设置 → 开发者点选的供应商，存本机，启动读回
  useEffect(() => {
    void loadEnginePreference();
    // 音频会话（D-195）：一启动就切到 playback，TA 的语音条在静音键拨上时也出声
    void audioSession.playback();
  }, []);

  useEffect(() => {
    if (!ready) return;
    void runJobs('launch');
    SplashScreen.hideAsync();
  }, [ready]);

  // 云同步（D-054/D-057 云端为主）：标脏防抖上传、退后台冲刷、启动/登录/回线对账
  useEffect(() => {
    if (!hydrated || !authConfigured()) return;
    // 分发包没有本地 key：先把游客身份备好，第一句话不用等匿名登录（D-088）
    if (!currentChatProvider().localKey()) void ensureGuestSession();
    return initCloudSync();
  }, [hydrated]);

  // 回前台：同一批后台任务按各自的钟补投
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void runJobs('foreground');
    });
    return () => sub.remove();
  }, []);

  return (
    <ShareIntentProvider>
    <ThemeProvider key={`${theme}-${language}`} value={navTheme}>
      {ready ? <ShareIntentGate /> : null}
      {ready ? <NotificationGate /> : null}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Romance.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="chat/[characterId]" />
        <Stack.Screen name="adopt/[characterId]" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="bond/[bondId]" />
        <Stack.Screen name="outing/[placeId]" />
        <Stack.Screen name="share" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen
          name="call/[characterId]"
          options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'fade' }}
        />
      </Stack>
      <BusyHost />
      <ToastHost />
      <SheetHost />
      <StatusBar style="dark" />
    </ThemeProvider>
    </ShareIntentProvider>
  );
}
