/**
 * 录完的文件交给识别之前过一道（D-281）。App 里录出来的已经是识别认的格式（16k 单声道 wav，lib/media 的 ASR_RECORDING），原样交回；
 * 网页上浏览器录的是 webm / mp4，要先转——见 recording.web.ts。
 */

import { t } from '@/lib/i18n';

export async function asrReadyUri(uri: string): Promise<string> {
  return uri;
}

/** 录音权限被拒时那句话：App 里去系统设置开；网页上是浏览器给这个网页的许可 */
export function micDeniedHint(): string {
  return t('在系统设置里允许录音后再试。');
}
