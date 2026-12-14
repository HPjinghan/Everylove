/** 等一下的遮罩（D-283）：办事的时候挡着、办完放开；自家界面在前台太久就放开，系统面板盖着的时间不算 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppState } from 'react-native';

import { BUSY_GIVE_UP_MS, isBusy, subscribeBusy, withBusy } from '@/lib/busy';

const appState = AppState as unknown as { currentState?: string };

/** 一件由测试决定什么时候办完的事 */
function pendingJob<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('withBusy', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    appState.currentState = 'active';
  });
  afterEach(() => {
    vi.useRealTimers();
    delete appState.currentState;
  });

  it('办的时候挡着，办完放开，结果原样交回；每次变化都通知一声', async () => {
    const seen: boolean[] = [];
    const off = subscribeBusy(() => seen.push(isBusy()));
    const job = pendingJob<string>();
    const done = withBusy(() => job.promise);
    expect(isBusy()).toBe(true);
    job.resolve('ok');
    await expect(done).resolves.toBe('ok');
    expect(isBusy()).toBe(false);
    expect(seen).toEqual([true, false]);
    off();
  });

  it('出错也放开，错误原样抛回', async () => {
    const job = pendingJob<never>();
    const done = withBusy(() => job.promise);
    job.reject(new Error('boom'));
    await expect(done).rejects.toThrow('boom');
    expect(isBusy()).toBe(false);
  });

  it('两件事叠着：都办完才放开', async () => {
    const a = pendingJob<void>();
    const b = pendingJob<void>();
    const da = withBusy(() => a.promise);
    const db = withBusy(() => b.promise);
    a.resolve();
    await da;
    expect(isBusy()).toBe(true);
    b.resolve();
    await db;
    expect(isBusy()).toBe(false);
  });

  it('自家界面在前台挡到上限就放开，那件事照常办完', async () => {
    const job = pendingJob<number>();
    const done = withBusy(() => job.promise);
    await vi.advanceTimersByTimeAsync(BUSY_GIVE_UP_MS - 1000);
    expect(isBusy()).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(isBusy()).toBe(false);
    job.resolve(7);
    await expect(done).resolves.toBe(7);
  });

  it('系统面板盖着（不在前台）的时间不算', async () => {
    const job = pendingJob<void>();
    const done = withBusy(() => job.promise);
    appState.currentState = 'inactive';
    await vi.advanceTimersByTimeAsync(BUSY_GIVE_UP_MS * 3);
    expect(isBusy()).toBe(true);
    appState.currentState = 'active';
    await vi.advanceTimersByTimeAsync(BUSY_GIVE_UP_MS - 1000);
    expect(isBusy()).toBe(true);
    job.resolve();
    await done;
    expect(isBusy()).toBe(false);
  });
});
