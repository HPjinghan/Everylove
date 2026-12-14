/**
 * 「正在办一件不该被打断的事」（D-283）：付款、恢复购买——办的时候整屏挡住（遮罩在 components/busy.tsx）。
 * 任何地方 `await withBusy(() => 做事())`；`isBusy()` 同步可读，当连点锁用。
 * 不会把人关在里面：自家界面在前台的时间累计到上限就放开（系统的付款面板盖着时不算），那件事照常办完。
 */

import { AppState } from 'react-native';

/** 最多挡这么久（只数自家界面在前台的时间）：比一次购买当场确认的那一分钟略长 */
export const BUSY_GIVE_UP_MS = 90_000;
const TICK_MS = 1000;

const holders = new Set<object>();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeBusy(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isBusy(): boolean {
  return holders.size > 0;
}

/** 办这件事的时候挡住整屏；结果与错误原样交回 */
export async function withBusy<T>(run: () => Promise<T>): Promise<T> {
  const token = {};
  let frontMs = 0;
  const release = () => {
    clearInterval(tick);
    if (holders.delete(token)) emit();
  };
  const tick = setInterval(() => {
    if (AppState.currentState !== 'active') return;
    frontMs += TICK_MS;
    if (frontMs >= BUSY_GIVE_UP_MS) release();
  }, TICK_MS);
  holders.add(token);
  emit();
  try {
    return await run();
  } finally {
    release();
  }
}
