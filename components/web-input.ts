/**
 * 网页版的输入框补丁（D-278）：浏览器里的多行输入框是 textarea——不会自己长高，回车是换行。
 * App（iOS）里这两个都什么也不做：长高与回车发送是系统输入框自带的。
 */

import { useLayoutEffect, type RefObject } from 'react';
import { Platform, type NativeSyntheticEvent, type TextInput, type TextInputKeyPressEventData } from 'react-native';

const WEB = Platform.OS === 'web';

/** 跟着内容长高，到 maxHeight 为止；清空后缩回一行 */
export function useAutoGrow(ref: RefObject<TextInput | null>, value: string, maxHeight: number): void {
  useLayoutEffect(() => {
    if (!WEB) return;
    const el = ref.current as unknown as HTMLTextAreaElement | null;
    if (!el?.style) return;
    // textarea 默认两行高：按一行量
    el.rows = 1;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  }, [ref, value, maxHeight]);
}

/** 回车发送；Shift + 回车换行，输入法还在选字时的回车不算。App 里返回 undefined（系统键盘的「发送」键照旧） */
export function enterToSend(send: () => void): ((e: NativeSyntheticEvent<TextInputKeyPressEventData>) => void) | undefined {
  if (!WEB) return undefined;
  return (e) => {
    const key = e.nativeEvent as unknown as KeyboardEvent;
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing || key.keyCode === 229) return;
    e.preventDefault();
    send();
  };
}
