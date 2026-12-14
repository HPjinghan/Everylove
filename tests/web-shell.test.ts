import { describe, expect, it } from 'vitest';

import { fitScale, isPhoneScreen, PHONE } from '@/lib/web-shell';

/** 网页版的手机框（D-279）：浏览器窗口怎么拉，框都是手机的比例、整部放得下 */
describe('fitScale', () => {
  const windows: [number, number][] = [
    [1920, 1080], [1568, 710], [1280, 400], [700, 300], [500, 900], [420, 420], [320, 240], [2560, 1440], [844, 390],
  ];
  it.each(windows)('%i × %i：整部手机放得下、不放大', (w, h) => {
    const s = fitScale(w, h);
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThanOrEqual(1);
    expect(PHONE.width * s).toBeLessThanOrEqual(w);
    expect(PHONE.height * s).toBeLessThanOrEqual(h);
  });

  it('窗口够大时就是原尺寸', () => {
    expect(fitScale(1920, 1080)).toBe(1);
    expect(fitScale(2560, 1440)).toBe(1);
  });

  it('窗口矮了整部缩小，高度贴着窗口', () => {
    const s = fitScale(1568, 710);
    expect(s).toBeLessThan(1);
    expect(PHONE.height * s).toBeGreaterThan(710 * 0.9);
  });
});

describe('isPhoneScreen', () => {
  const desktopUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36';
  const iphoneUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1';

  it('手机竖着、横着都算手机', () => {
    expect(isPhoneScreen({ screenW: 390, screenH: 844, coarse: true, ua: iphoneUa })).toBe(true);
    expect(isPhoneScreen({ screenW: 844, screenH: 390, coarse: true, ua: iphoneUa })).toBe(true);
  });

  it('电脑不算：窗口拖得再窄、页面放得再大，看的都是屏幕与指针', () => {
    expect(isPhoneScreen({ screenW: 1920, screenH: 1080, coarse: false, ua: desktopUa })).toBe(false);
    // 浏览器放大到 300% 时屏幕的逻辑尺寸会变小，但指针还是鼠标
    expect(isPhoneScreen({ screenW: 640, screenH: 360, coarse: false, ua: desktopUa })).toBe(false);
  });

  it('平板套框', () => {
    expect(isPhoneScreen({ screenW: 820, screenH: 1180, coarse: true, ua: 'Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X)' })).toBe(false);
  });
});
