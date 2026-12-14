import { describe, expect, it } from 'vitest';

import { fitScale, isPhoneScreen, isPhoneSizedWindow, PHONE } from '@/lib/web-shell';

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

/** 窗口本身是普通手机的大小就铺满（D-280），别的大小才另画一部手机 */
describe('isPhoneSizedWindow', () => {
  it.each([[360, 640], [375, 667], [390, 844], [412, 915], [430, 932], [400, 800]])('%i × %i：铺满', (w, h) => {
    expect(isPhoneSizedWindow(w, h)).toBe(true);
  });

  it.each([
    [844, 390], // 横着
    [400, 500], // 太矮
    [400, 1300], // 太长
    [600, 1200], // 太宽
    [820, 1180], // 平板
    [1920, 1080],
    [300, 600], // 太窄
  ])('%i × %i：另画一部手机', (w, h) => {
    expect(isPhoneSizedWindow(w, h)).toBe(false);
  });
});
