/**
 * Onboarding（D-035；D-265 开机设置）：像给一部新手机做开机设置——一屏只问一件事，上方的信号格一格一格亮起来。
 * 语言 → 昵称（必填）→「更倾向于和什么样的人建立关系」（必选：既是全性向声明，也是交友推荐的口味过滤）
 * → 性别 / 称呼 / 职业（可跳过）；生日与完整设定在 设置 → 我的身份 里补充（D-222），也能为单个角色使用不同身份。
 * 语言步（D-285）：顶上一个地球仪、不写字；点一门语言就地选中，这一屏的字当场换成它，再点「继续」往下——
 * 不再把几门语言并排写在一个按钮上。底部「已有账号？登录」（D-096 → D-125，outline 按钮）：换了手机的老用户
 * 直接登录把 TA 们接回来，不重走新手流。
 * 默认语言 English（D-125）：没选过语言的新装机一打开就是英文、English 已经选着，语言按钮 English 排第一。
 * 重装回来的老用户（D-283）：登录留在钥匙串里、本机存档是空的——先等云端对一次账，接回来了直接进桌面；
 * 等不到（没网）才照常往下，之后存档一到这一页就让开，绝不拿新填的名字盖掉原来的资料。
 * 每一步的主按钮固定在底部（键盘起来就贴着键盘），左上「‹」回上一步，右上的语言胶囊回语言步（D-182）。
 * 草稿放模块级：选语言会让根布局整棵重挂（key 带语言），组件里的 state 留不住——之前选非默认语言要点两次就是这个。
 */

import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { Field, Input } from '@/components/input';
import { showToast } from '@/components/toast';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { CONTROL_FONT_SCALE, Shape, Space, Type } from '@/constants/design';
import { Romance, themed } from '@/constants/theme';
import { authConfigured, signedInSession } from '@/lib/auth';
import { getLang, t, type Lang } from '@/lib/i18n';
import { reconcileNow } from '@/lib/sync';
import type { LovePref, UserProfile } from '@/lib/types';
import { useAppStore } from '@/store/app-store';

const LANGS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'zh', label: '中文' },
  { key: 'ja', label: '日本語' },
  { key: 'ko', label: '한국어' },
];

/** 口味选项：「偏好::」语境键（D-223）——中文与性别选项同字，外语另译（Men / Women 而不是 Male / Female） */
const PREFS: { key: LovePref; label: string }[] = [
  { key: 'male', label: '偏好::男生' },
  { key: 'female', label: '偏好::女生' },
  { key: 'any', label: '偏好::都可以' },
  { key: 'nonhuman', label: '偏好::非人类' },
];

const GENDERS: { key: NonNullable<UserProfile['gender']>; label: string }[] = [
  { key: 'female', label: '女生' },
  { key: 'male', label: '男生' },
  { key: 'nonbinary', label: '非二元' },
  { key: 'unspecified', label: '不想说' },
];

type Step = 'lang' | 'name' | 'pref' | 'more';
const STEPS: Step[] = ['lang', 'name', 'pref', 'more'];

type Gender = NonNullable<UserProfile['gender']>;

/** 新手流的草稿：跨过「选语言 → 整棵重挂」那一下；走完清空 */
const EMPTY = { step: 'lang' as Step, nickname: '', pref: null as LovePref | null, gender: 'unspecified' as Gender, pronoun: '', occupation: '' };
const draft = { ...EMPTY };
/** 草稿只从这里改（组件里不直接动模块级的东西） */
function saveDraft(patch: Partial<typeof EMPTY>) {
  Object.assign(draft, patch);
}

/** 重装回来等云端对账最多这么久（D-283）：没网也不能一直停在空白页 */
const RESTORE_WAIT_MS = 8000;
/** 这次启动等过了没有：选语言会让这一页重挂，不再等第二遍 */
const restore = { checked: false };
function markRestoreChecked() {
  restore.checked = true;
}

/** 信号格：四格由矮到高，走到第几步亮几格 */
const SIGNAL_HEIGHTS = [8, 12, 16, 20];

function Signal({ lit }: { lit: number }) {
  return (
    <View style={styles.signal} accessibilityLabel={`${lit} / ${SIGNAL_HEIGHTS.length}`}>
      {SIGNAL_HEIGHTS.map((h, i) => (
        <View key={h} style={[styles.signalBar, { height: h }, i < lit && styles.signalBarOn]} />
      ))}
    </View>
  );
}

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  useAppStore((s2) => s2.language); // 语言切换即重渲染

  const [step, setStepState] = useState<Step>(draft.step);
  const [nickname, setNicknameState] = useState(draft.nickname);
  const [pref, setPrefState] = useState<LovePref | null>(draft.pref);
  const [gender, setGenderState] = useState<Gender>(draft.gender);
  const [pronoun, setPronounState] = useState(draft.pronoun);
  const [occupation, setOccupationState] = useState(draft.occupation);

  // 重装回来的老用户（D-283）：登录还在就先等云端对一次账，不当成新人
  const onboarded = useAppStore((s2) => s2.onboarded);
  const [checking, setChecking] = useState(() => authConfigured() && !restore.checked);
  useEffect(() => {
    if (!authConfigured() || restore.checked) return;
    let alive = true;
    void (async () => {
      try {
        if (await signedInSession()) {
          await Promise.race([reconcileNow(), new Promise((r) => setTimeout(r, RESTORE_WAIT_MS))]);
          if (alive && useAppStore.getState().onboarded) showToast(t('欢迎回来'));
        }
      } catch {
        // 对不上账就照常走开场
      }
      markRestoreChecked();
      if (alive) setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 每次改动同时记进草稿：重挂后从草稿接着走
  const setStep = (v: Step) => {
    saveDraft({ step: v });
    setStepState(v);
  };
  const setNickname = (v: string) => {
    saveDraft({ nickname: v });
    setNicknameState(v);
  };
  const setPref = (v: LovePref) => {
    saveDraft({ pref: v });
    setPrefState(v);
  };
  const setGender = (v: Gender) => {
    saveDraft({ gender: v });
    setGenderState(v);
  };
  const setPronoun = (v: string) => {
    saveDraft({ pronoun: v });
    setPronounState(v);
  };
  const setOccupation = (v: string) => {
    saveDraft({ occupation: v });
    setOccupationState(v);
  };

  const index = STEPS.indexOf(step);
  const back = () => setStep(STEPS[Math.max(0, index - 1)]);

  const finish = (withMore: boolean) => {
    const name = nickname.trim();
    // 她填的时候存档刚好接回来了：不盖
    if (!name || !pref || useAppStore.getState().onboarded) return;
    useAppStore.getState().setMe({
      nickname: name,
      gender: withMore ? gender : 'unspecified',
      pronoun: withMore ? pronoun.trim() || undefined : undefined,
      occupation: withMore ? occupation.trim() || undefined : undefined,
    });
    saveDraft(EMPTY);
    // onboarded 一变，下面的 Redirect 就带她走
    useAppStore.getState().completeOnboarding(pref);
  };

  // 存档在了（接回来的，或者刚填完的）：这一页让开，往哪落由桌面定
  if (onboarded) return <Redirect href="/" />;
  if (checking) return <View style={styles.screen} />;

  const topBar = (
    <View style={[styles.top, { marginTop: insets.top + 6 }]}>
      <View style={styles.topSlot}>
        {step !== 'lang' ? (
          <Pressable onPress={back} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel={t('返回')}>
            <IconSymbol name="chevron.left" size={20} color={Romance.ink} />
          </Pressable>
        ) : null}
      </View>
      <Signal lit={index + 1} />
      <View style={[styles.topSlot, styles.topSlotEnd]}>
        {step !== 'lang' ? (
          <Pressable onPress={() => setStep('lang')} hitSlop={8} style={styles.langChip} accessibilityRole="button">
            <Text style={styles.langChipText} maxFontSizeMultiplier={CONTROL_FONT_SCALE}>
              {LANGS.find((l) => l.key === getLang())?.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  let body: React.ReactNode;
  let footer: React.ReactNode = null;

  if (step === 'lang') {
    const chosen = getLang();
    body = (
      <>
        <View style={styles.globe} accessible accessibilityRole="image" accessibilityLabel={t('语言')}>
          <IconSymbol name="globe" size={GLOBE_SIZE} color={Romance.ink} />
        </View>
        <View style={styles.options} accessibilityRole="radiogroup">
          {LANGS.map((l) => {
            const on = chosen === l.key;
            return (
              <Pressable
                key={l.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, checked: on }}
                style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && styles.optionPressed]}
                onPress={() => {
                  // 就地选中：切语言会重挂整棵树，步子还在语言步（草稿里记着），这一屏的字跟着换
                  if (!on) useAppStore.getState().setLanguage(l.key);
                }}>
                <Text style={styles.optionText}>{l.label}</Text>
                {on ? (
                  <View style={styles.check}>
                    <IconSymbol name="checkmark" size={13} color={Romance.bg} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </>
    );
    footer = (
      <>
        <Button label={t('继续')} onPress={() => setStep('name')} />
        {authConfigured() ? (
          <>
            <Text style={styles.signInHint}>{t('已有账号？')}</Text>
            <Button label={t('登录')} variant="outline" onPress={() => router.push({ pathname: '/auth', params: { restore: '1' } })} />
          </>
        ) : null}
      </>
    );
  } else if (step === 'name') {
    const ok = !!nickname.trim();
    body = (
      <>
        <Text style={styles.question}>{t('怎么称呼你？')}</Text>
        <TextInput
          value={nickname}
          onChangeText={setNickname}
          placeholder={t('昵称')}
          placeholderTextColor={Romance.faint}
          maxLength={12}
          autoFocus
          returnKeyType="next"
          onSubmitEditing={() => ok && setStep('pref')}
          style={styles.bigInput}
        />
      </>
    );
    footer = <Button label={t('继续')} disabled={!ok} onPress={() => setStep('pref')} />;
  } else if (step === 'pref') {
    body = (
      <>
        <Text style={styles.question}>{t('更倾向于和什么样的人建立关系？')}</Text>
        <View style={styles.options}>
          {PREFS.map((o) => {
            const on = pref === o.key;
            return (
              <Pressable
                key={o.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && styles.optionPressed]}
                onPress={() => setPref(o.key)}>
                <Text style={styles.optionText}>{t(o.label)}</Text>
                {on ? (
                  <View style={styles.check}>
                    <IconSymbol name="checkmark" size={13} color={Romance.bg} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </>
    );
    footer = <Button label={t('继续')} disabled={!pref} onPress={() => setStep('more')} />;
  } else {
    body = (
      <>
        <Text style={styles.question}>{t('先让 TA 们认识你')}</Text>
        <Field label={t('性别')}>
          <View style={styles.chips}>
            {GENDERS.map((g) => (
              <Chip key={g.key} label={t(g.label)} selected={gender === g.key} onPress={() => setGender(g.key)} />
            ))}
          </View>
        </Field>
        <Field label={t('称呼 / 代词')}>
          <Input value={pronoun} onChangeText={setPronoun} placeholder={t('比如：她、他，或你喜欢的叫法')} maxLength={12} />
        </Field>
        <Field label={t('职业')}>
          <Input value={occupation} onChangeText={setOccupation} placeholder={t('比如：学生、设计师、护士')} maxLength={20} />
        </Field>
      </>
    );
    footer = (
      <>
        <Button label={t('进去看看')} onPress={() => finish(true)} />
        <Pressable onPress={() => finish(false)} hitSlop={8} style={styles.skip} accessibilityRole="button">
          <Text style={styles.skipText}>{t('跳过')}</Text>
        </Pressable>
      </>
    );
  }

  return (
    <View style={styles.screen}>
      {topBar}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Animated.View key={step} entering={FadeIn.duration(220)}>
            {body}
          </Animated.View>
        </ScrollView>
        {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** 这一屏比 App 里的页面多留一点边：一屏只有一件事 */
const EDGE = Space.screen + 8;
/** 语言步顶上的地球仪（D-285）：和别的步子的问句一样高 */
const GLOBE_SIZE = 40;

const styles = themed(() =>
  StyleSheet.create({
    flex: { flex: 1 },
    screen: { flex: 1, backgroundColor: Romance.bg },
    top: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: EDGE - 8,
    },
    topSlot: { width: Space.topBarSlot, flexDirection: 'row', alignItems: 'center' },
    topSlotEnd: { justifyContent: 'flex-end', paddingRight: 8 },
    back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    signal: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 20 },
    signalBar: { width: 7, borderRadius: Shape.radiusPill, backgroundColor: Romance.stroke },
    signalBarOn: { backgroundColor: Romance.ink },
    langChip: { backgroundColor: Romance.card, borderRadius: Shape.radiusPill, paddingVertical: 7, paddingHorizontal: 13 },
    langChipText: { fontSize: Type.scale.label.size, fontWeight: '600', color: Romance.ink },
    content: { flexGrow: 1, paddingHorizontal: EDGE, paddingTop: 36, paddingBottom: 24 },
    question: {
      fontSize: Type.scale.display.size,
      lineHeight: Math.round(Type.scale.display.size * 1.3),
      fontWeight: '700',
      color: Romance.ink,
    },
    bigInput: {
      marginTop: 40,
      paddingVertical: 10,
      fontSize: Type.scale.h1.size,
      fontWeight: '600',
      color: Romance.ink,
      borderBottomWidth: Shape.borderStrong,
      borderBottomColor: Romance.ink,
    },
    globe: { height: GLOBE_SIZE + 4, justifyContent: 'center', alignItems: 'flex-start' },
    options: { marginTop: 28, gap: Space.inlineLoose + 2 },
    option: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      borderRadius: Shape.radius,
      backgroundColor: Romance.card,
      borderWidth: Shape.borderStrong,
      borderColor: Romance.card,
    },
    optionOn: { borderColor: Romance.ink },
    optionPressed: { opacity: 0.7 },
    optionText: { fontSize: Type.scale.lg.size, fontWeight: '600', color: Romance.ink },
    check: {
      width: 24,
      height: 24,
      borderRadius: Shape.radiusPill,
      backgroundColor: Romance.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    footer: { paddingHorizontal: EDGE, paddingTop: 10, gap: 12, backgroundColor: Romance.bg },
    signInHint: { fontSize: Type.scale.label.size, fontWeight: '500', color: Romance.sub, textAlign: 'center' },
    skip: { alignSelf: 'center', paddingVertical: 6 },
    skipText: { fontSize: Type.scale.sub.size, fontWeight: '600', color: Romance.sub },
  })
);
