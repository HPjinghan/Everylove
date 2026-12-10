/**
 * 她是不是还在打字（D-268）：输入框每次有变化记一下，回合管线经 TurnUi.stillTyping 来问——
 * 她发完一条接着在打下一条时 TA 先不回，等她发出来并进同一轮。同一时刻只有一个输入框，所以记在模块里。
 */

/** 输入框里有字、且这么久之内还动过 = 还在打 */
const COMPOSING_IDLE_MS = 2500;

let hasText = false;
let lastAt = 0;

/** 输入框的字变了（发出去清空也算：清空 = 不在打了） */
export function noteComposing(text: string): void {
  hasText = text.trim().length > 0;
  lastAt = Date.now();
}

export function isComposing(now = Date.now()): boolean {
  return hasText && now - lastAt < COMPOSING_IDLE_MS;
}
