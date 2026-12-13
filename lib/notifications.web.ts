/**
 * 网页版的通知（D-278）：浏览器没有「到点自己响」的本地通知，TA 主动找她在网页上要靠服务器到点推送——那一步还没接。
 * 在接上之前这里全是空的：不问权限、不排通知、不收点开。导出的名字与 notifications.ts 一一对应。
 * TA 主动的那一条照旧在她打开页面时落进会话（lib/reach-out 到点补投），只是页面关着的时候叫不到她。
 */

export interface NotificationTarget {
  bondId?: string;
  screen?: string;
}

export async function hasNotificationPermission(): Promise<boolean> {
  return false;
}

export async function requestNotificationPermission(): Promise<boolean> {
  return false;
}

export async function scheduleArrivalNotification(
  _title: string,
  _body: string,
  _at: Date,
  _bondId: string,
  _extra: { screen?: string } = {}
): Promise<string | null> {
  return null;
}

export function onNotificationOpened(_cb: (target: NotificationTarget) => void): () => void {
  return () => {};
}

export async function cancelScheduled(_notifId?: string): Promise<void> {}

export async function cancelAllScheduled(): Promise<void> {}
