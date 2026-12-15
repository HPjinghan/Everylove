/**
 * 登录（D-062；D-100 纸面）：独立界面。
 * - 常规入口：设置 → 账号 · 云端；可返回
 * - 强制点（force=1）：第一次把人添加进通讯录之后——TA 值得一个存得住的家；无返回键
 * - 已有账号（restore=1，D-096）：onboarding 第一步底部「已有账号？登录」——新手机上把 TA 们接回来，不重走新手流
 * 登录方式：Apple（主打）+ 邮箱验证码（6 位，邮件按界面语言，D-163）；审核 / 测试账号（isPasswordAccount，D-127）改走邮箱 + 密码。
 * 成功后先对账（reconcileNow）再走：云端有存档、本机是空的 → 静默接回 → 落桌面；
 * 本机与云端都有关系 → 问她「接回云端 / 用本机覆盖」；云端没存档 → 本机第一份传上去、照常继续。
 * 页面上只有一句话（D-289）：「注册以存储数据」，最底下「已有账号？去登录」把这一页换成「登录」（再点换回来）——
 * 邮箱验证码不分注册和登录，两种样子走的是同一条路，换的只是标题；从 onboarding 来的一进来就是「登录」。
 * 纸面：paper 底；66 灰图块内 cloud 图标；Apple 按钮 ink 底 r6（不用纯黑）；输入框 Input、主按钮 Button；无阴影。
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showAlert } from '@/components/action-sheet';
import { Button } from '@/components/button';
import { Input } from '@/components/input';
import { MingCute } from '@/components/mingcute';
import { showToast } from '@/components/toast';
import { Shape, Type } from '@/constants/design';
import { Romance, themed } from '@/constants/theme';
import { t } from '@/lib/i18n';
import {
  authConfigured,
  isPasswordAccount,
  sendEmailOtp,
  signInWithApple,
  signInWithPassword,
  verifyEmailOtp,
} from '@/lib/auth';
import { reconcileNow, resolveConflict } from '@/lib/sync';
import { useAppStore } from '@/store/app-store';

export default function AuthScreen() {
  const { force, restore } = useLocalSearchParams<{ force?: string; restore?: string }>();
  const forced = force === '1';
  const restoring = restore === '1';
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [password, setPassword] = useState('');
  const passwordMode = isPasswordAccount(email);
  /** 这一页现在是注册的样子还是登录的样子（D-289）：只换标题与最底下那一行 */
  const [signingIn, setSigningIn] = useState(restoring);
  // 两个入口各管各的进行中（D-223）：发验证码时转圈的不该是 Apple 按钮；任一进行中两边都不收新点击
  const [busyWith, setBusyWith] = useState<'apple' | 'email' | null>(null);
  const busy = busyWith !== null;
  /** 改了邮箱 = 重新来：验证码作废，按钮回到「发送验证码」 */
  const changeEmail = (v: string) => {
    setEmail(v);
    if (otpSent) {
      setOtpSent(false);
      setOtp('');
    }
  };

  /** 不登录了：从 onboarding 来的回 onboarding，其余回桌面 */
  const leave = () => {
    if (restoring) {
      if (router.canGoBack()) router.back();
      else router.replace('/onboarding');
      return;
    }
    router.replace('/');
  };

  /** 到站：桌面自己会按存档决定落哪（还没认识 TA 的账号 → onboarding） */
  const arrive = () => {
    if (restoring && !useAppStore.getState().onboarded) showToast(t('欢迎回来'));
    router.replace('/');
  };

  /** 登录成功之后（D-096）：先对账再走——新设备上云端有存档就接回来；本机与云端都有关系时问她选一边 */
  const afterSignIn = async () => {
    const r = await reconcileNow();
    if (r !== 'conflict') {
      arrive();
      return;
    }
    showAlert(
      t('这个账号里已经有存档'),
      t('把云端的 TA 们接回这部手机，还是用这部手机上的覆盖云端？'),
      [
        {
          text: t('用本机覆盖云端'),
          style: 'destructive',
          onPress: () => void resolveConflict('keep-local').then(arrive),
        },
        { text: t('接回云端的'), onPress: () => void resolveConflict('use-cloud').then(arrive) },
      ]
    );
  };

  const doApple = async () => {
    if (busy) return;
    setBusyWith('apple');
    try {
      await signInWithApple();
      await afterSignIn();
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code !== 'ERR_REQUEST_CANCELED') {
        showAlert(t('Apple 登录失败'), err.message ?? t('稍后再试。'));
      }
    } finally {
      setBusyWith(null);
    }
  };

  /** 重发验证码（D-223）：邮件没到时不用改邮箱绕一圈 */
  const resendOtp = async () => {
    if (busy || !email.trim()) return;
    setBusyWith('email');
    try {
      await sendEmailOtp(email.trim(), useAppStore.getState().language);
      setOtp('');
      showToast(t('验证码已重新发出'));
    } catch (e) {
      showAlert(t('发送失败'), (e as Error).message ?? t('稍后再试。'));
    } finally {
      setBusyWith(null);
    }
  };

  const doEmail = async () => {
    if (busy) return;
    setBusyWith('email');
    try {
      if (passwordMode) {
        await signInWithPassword(email.trim(), password);
        await afterSignIn();
      } else if (!otpSent) {
        await sendEmailOtp(email.trim(), useAppStore.getState().language);
        setOtpSent(true);
        showAlert(t('验证码已发出'), t('去邮箱看看（也翻翻垃圾箱）。'));
      } else {
        await verifyEmailOtp(email.trim(), otp.trim());
        await afterSignIn();
      }
    } catch (e) {
      showAlert(otpSent || passwordMode ? t('验证失败') : t('发送失败'), (e as Error).message ?? t('稍后再试。'));
    } finally {
      setBusyWith(null);
    }
  };

  if (!authConfigured()) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={[styles.flex, styles.center]}>
          <Text style={styles.title}>{t('账号服务未配置')}</Text>
          <Text style={styles.sub}>{__DEV__ ? '[dev] 在 .env.local 配好 Supabase 后重启（docs/supabase-setup.sql）。' : t('账号功能暂不可用。')}</Text>
          <Button label={t('返回')} variant="secondary" onPress={leave} style={styles.ghostBtn} />
        </View>
      </View>
    );
  }

  const emailDisabled =
    busy || !email.trim() || (passwordMode ? !password : otpSent && !otp.trim());

  return (
    <View style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled">
          <View style={styles.tile}>
            <MingCute name="cloud" size={34} color={Romance.ink} />
          </View>
          <Text style={[styles.title, styles.titleAlone]}>{signingIn ? t('登录') : t('注册以存储数据')}</Text>

          {/* 网页上先只有邮箱（D-278）：Apple 登录在浏览器里是另一套跳转，还没配 */}
          {Platform.OS === 'web' ? null : (<>
          <Pressable
            style={({ pressed }) => [styles.appleBtn, busy && styles.dim, pressed && !busy && styles.pressed]}
            disabled={busy}
            onPress={doApple}>
            {busyWith === 'apple' ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.appleBtnText}> {t('用 Apple 登录')}</Text>
            )}
          </Pressable>

          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>{t('或用邮箱')}</Text>
            <View style={styles.orLine} />
          </View>
          </>)}

          <Input
            style={styles.input}
            value={email}
            onChangeText={changeEmail}
            placeholder={t('邮箱地址')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
          {passwordMode ? (
            <Input
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder={t('密码')}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={doEmail}
            />
          ) : otpSent ? (
            <Input
              style={styles.input}
              value={otp}
              onChangeText={setOtp}
              placeholder={t('邮箱里的 6 位验证码')}
              keyboardType="number-pad"
              onSubmitEditing={doEmail}
            />
          ) : null}
          <Button
            label={passwordMode ? t('登录') : otpSent ? t('验证并登录') : t('发送验证码')}
            disabled={emailDisabled}
            onPress={doEmail}
            style={styles.emailBtn}
          />
          {otpSent && !passwordMode ? (
            <Pressable style={styles.resend} onPress={() => void resendOtp()} disabled={busy} hitSlop={8}>
              <Text style={[styles.ghostText, busy && styles.dim]}>{t('重发验证码')}</Text>
            </Pressable>
          ) : null}

          {!forced ? (
            <Pressable style={styles.ghost} onPress={leave}>
              <Text style={styles.ghostText}>{restoring ? t('返回') : t('先不了')}</Text>
            </Pressable>
          ) : null}
          {/* 最底下（D-289）：注册的样子 ↔ 登录的样子；从 onboarding 来的本来就是登录，不摆 */}
          {restoring ? null : (
            <>
              <View style={styles.spacer} />
              <Pressable
                style={styles.switch}
                onPress={() => setSigningIn(!signingIn)}
                disabled={busy}
                hitSlop={8}
                accessibilityRole="button">
                <Text style={styles.ghostText}>{signingIn ? t('没有账号？') : t('已有账号？')}</Text>
                <Text style={styles.switchAction}>{signingIn ? t('去注册') : t('去登录')}</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    flex: { flex: 1 },
    screen: { flex: 1, backgroundColor: Romance.bg },
    center: { alignItems: 'center', justifyContent: 'center', padding: 32 },
    content: { flexGrow: 1, paddingHorizontal: 32, alignItems: 'center' },
    // 66 白色图块（无描边）内 cloud 图标
    tile: {
      width: 66,
      height: 66,
      borderRadius: Shape.radius,
      backgroundColor: Romance.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontSize: Type.scale.h1.size, fontWeight: '600', color: Romance.ink, marginTop: 16, textAlign: 'center' },
    // 标题下面直接是表单（D-289：没有说明文字），间距由标题自己留
    titleAlone: { marginBottom: 30 },
    sub: { fontSize: Type.scale.sub.size, lineHeight: 21, color: Romance.sub, textAlign: 'center', marginTop: 10 },
    // Apple 登录：ink 底 r6 白字（不用纯黑）
    appleBtn: {
      alignSelf: 'stretch',
      backgroundColor: Romance.ink,
      borderRadius: Shape.radius,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    appleBtnText: { color: '#FFFFFF', fontSize: Type.scale.body.size, fontWeight: '600' },
    dim: { opacity: 0.4 },
    pressed: { opacity: 0.8 },
    orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 18, alignSelf: 'stretch' },
    orLine: { flex: 1, height: 1, backgroundColor: Romance.line },
    orText: { fontSize: Type.scale.caption.size, color: Romance.sub },
    input: { alignSelf: 'stretch', marginBottom: 10 },
    emailBtn: { alignSelf: 'stretch' },
    ghost: { marginTop: 18, padding: 10 },
    resend: { marginTop: 12, padding: 6 },
    ghostText: { fontSize: Type.scale.label.size, color: Romance.sub },
    ghostBtn: { marginTop: 18 },
    // 最底下那一行贴着屏幕底：上面用一块会长的空白顶开
    spacer: { flexGrow: 1, minHeight: 28 },
    switch: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 },
    switchAction: { fontSize: Type.scale.label.size, fontWeight: '600', color: Romance.ink },
  })
);
