/**
 * 界面上几条不该被改回去的做法（D-283，读源码的守卫）：
 * 编辑页的页签一直挂着、开场先等云端对一次账、从 TA 的主页去别的页先把主页收起、购买时整屏挡住；
 * 开场的语言步（D-285）与不问口味（D-286）、照片下面不写「TA 在看」（D-288）、登录页只有一句话（D-289）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('编辑页的页签来回切不丢进度', () => {
  it('五栏都一直挂着：不按「现在看哪一栏」决定挂不挂，只决定摆在哪', () => {
    const edit = read('app/apps/character-edit.tsx');
    for (const key of ['basic', 'look', 'settings', 'lines', 'story']) expect(edit, key).toContain(`<Pane active={tab === '${key}'}>`);
    expect(edit).not.toMatch(/\{tab === '\w+' \? /);
  });
});

describe('重装回来的老用户', () => {
  const onboarding = read('app/onboarding.tsx');

  it('开场先等云端对一次账：登录还在就不当成新人', () => {
    expect(onboarding).toContain('await signedInSession()');
    expect(onboarding).toContain('reconcileNow()');
    expect(onboarding).toContain('if (checking) return');
  });

  it('存档接回来了这一页就让开；填到一半才接回来的，新填的名字不盖原来的资料', () => {
    expect(onboarding).toContain('if (onboarded) return <Redirect href="/" />');
    expect(onboarding).toContain('|| useAppStore.getState().onboarded) return;');
  });
});

describe('从 TA 的主页去别的页', () => {
  it('先把主页收起再走：主页里不直接压一页进去', () => {
    const bond = read('app/bond/[bondId].tsx');
    const profileLinks = bond.match(/<Pressable hitSlop=\{8\} onPress=\{\(\) => [^\n]*router\.push[^\n]*/g) ?? [];
    expect(profileLinks.length).toBeGreaterThanOrEqual(2);
    for (const line of profileLinks) expect(line).toContain('leaveProfile(');
    expect(bond).toContain('onDismiss={flushProfileNav}');
  });
});

describe('购买时整屏挡住', () => {
  it('买与恢复购买都经 withBusy，遮罩挂在根布局', () => {
    const settings = read('app/apps/settings.tsx');
    expect(settings).toContain('withBusy(() => buyIap(productId))');
    expect(settings).toContain('withBusy(restoreIap)');
    expect(read('app/_layout.tsx')).toContain('<BusyHost />');
  });
});

describe('开场的语言步（D-285）', () => {
  const onboarding = read('app/onboarding.tsx');
  // 只看渲染的部分：注释里可以提别的语言
  const code = onboarding.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  it('一个按钮只写一门语言：不再把几门语言并排写死', () => {
    expect(code).not.toMatch(/Language ·|Sign in ·|Already have an account/);
    expect(code).not.toMatch(/ログイン|로그인|アカウント|계정/);
    expect(code).toContain("t('已有账号？')");
    expect(code).toContain("label={t('登录')}");
  });

  it('顶上是地球仪；点语言就地选中，不直接跳下一步', () => {
    expect(code).toContain('<IconSymbol name="globe"');
    const langStep = code.slice(code.indexOf("if (step === 'lang')"), code.indexOf("} else if (step === 'name')"));
    expect(langStep).toContain('accessibilityState={{ selected: on, checked: on }}');
    const pick = langStep.slice(langStep.indexOf('onPress={() => {'), langStep.indexOf('<Text style={styles.optionText}>'));
    expect(pick).toContain('setLanguage(l.key)');
    expect(pick).not.toContain('setStep(');
    expect(langStep).toContain("<Button label={t('继续')} onPress={() => setStep('name')} />");
  });
});

describe('开场不问想认识什么样的人（D-286）', () => {
  const onboarding = read('app/onboarding.tsx');
  const code = onboarding.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  it('三步：语言 → 昵称 → 可跳过的资料；昵称填完直接到资料', () => {
    expect(code).toContain("const STEPS: Step[] = ['lang', 'name', 'more'];");
    expect(code).not.toContain("'pref'");
    expect(code).not.toContain('更倾向于');
    expect(code).toContain("onPress={() => setStep('more')}");
    expect(code).toContain('completeOnboarding()');
  });
});

describe('登录页只有一句话（D-289）', () => {
  const auth = read('app/auth.tsx');
  const code = auth.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  it('标题是「注册以存储数据」，说明文字与页脚都不摆', () => {
    expect(code).toContain("t('注册以存储数据')");
    for (const gone of ['把 TA 存进云端', 'TA 已经在你的通讯录里了', '换手机，TA 们也都还在', '数据按最高敏感级对待', '把 TA 们接回这部手机']) {
      expect(code, gone).not.toContain(gone);
    }
  });

  it('最底下「已有账号？去登录」把这一页换成登录的样子，再点换回来', () => {
    expect(code).toContain("signingIn ? t('没有账号？') : t('已有账号？')");
    expect(code).toContain("signingIn ? t('去注册') : t('去登录')");
    expect(code).toContain('setSigningIn(!signingIn)');
    expect(code).toContain('useState(restoring)');
  });
});

describe('她发的照片下面不写「TA 在看」（D-288）', () => {
  it('看图的那几秒没有提示，没看清才说', () => {
    const thread = read('components/chat-thread.tsx');
    const photo = thread.slice(thread.indexOf("msg.kind === 'image' && msg.imageUri"), thread.indexOf("msg.kind === 'image' && !msg.imageUri"));
    expect(photo).not.toContain("t('TA 在看…')");
    expect(photo).toContain("t('TA 没看清这张')");
  });
});
