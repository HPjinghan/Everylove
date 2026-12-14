/**
 * 网页上的录音（D-281）：浏览器的 MediaRecorder 录出来是 webm（Chrome / Firefox）或 mp4（Safari），识别那头只认 16k 单声道 16bit 的 wav。
 * 录完在页面里解码、转成那个格式，存进本机的小文件系统（scripts/web/file-system-shim.js，地址 /_fs/doc/voice/…），
 * 之后识别、重播走的都是和 App 一样的路径。转不了就把原文件交回去——识别会失败，气泡下照常露出来。
 */

import * as FileSystem from 'expo-file-system/legacy';

import { t } from '@/lib/i18n';

const RATE = 16000;

type Ctor = typeof AudioContext;
const audioContextCtor = (): Ctor | undefined =>
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;

/** 解码成 PCM：先请浏览器直接按 16k 解（它自己重采样，音质最好），不行再按默认采样率解 */
async function decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const Ctx = audioContextCtor();
  if (!Ctx) throw new Error('no AudioContext');
  let ctx: AudioContext;
  try {
    ctx = new Ctx({ sampleRate: RATE });
  } catch {
    ctx = new Ctx();
  }
  try {
    // 老 Safari 只有回调式的 decodeAudioData，两种写法都接
    return await new Promise<AudioBuffer>((resolve, reject) => {
      const p = ctx.decodeAudioData(bytes, resolve, reject) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** 混成单声道、降到 16k（每个输出采样取它盖住的那一段输入的平均——顺带滤掉高频，够识别用） */
export function toMono16k(channels: Float32Array[], fromRate: number): Float32Array {
  const frames = channels[0]?.length ?? 0;
  const mono = new Float32Array(frames);
  for (const ch of channels) for (let i = 0; i < frames; i++) mono[i] += ch[i] / channels.length;
  if (fromRate === RATE) return mono;
  const ratio = fromRate / RATE;
  const out = new Float32Array(Math.floor(frames / ratio));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.min(frames, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = from; j < to; j++) sum += mono[j];
    out[i] = sum / (to - from);
  }
  return out;
}

/** 16bit 小端 PCM 的 wav：44 字节头 + 数据 */
export function encodeWav(samples: Float32Array, rate = RATE): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt 块长度
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // 单声道
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); // 每秒字节数
  v.setUint16(32, 2, true); // 每帧字节数
  v.setUint16(34, 16, true); // 位深
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

export async function asrReadyUri(uri: string): Promise<string> {
  try {
    const decoded = await decode(await (await fetch(uri)).arrayBuffer());
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
    const wav = new Blob([encodeWav(toMono16k(channels, decoded.sampleRate))], { type: 'audio/wav' });
    const from = URL.createObjectURL(wav);
    const to = `${FileSystem.documentDirectory}voice/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.wav`;
    try {
      await FileSystem.copyAsync({ from, to });
    } finally {
      URL.revokeObjectURL(from);
    }
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
    return to;
  } catch (e) {
    console.warn('[recording] 录音转不成识别要的格式：', e);
    return uri;
  }
}

export function micDeniedHint(): string {
  return t('在浏览器里允许这个网页用麦克风后再试。');
}
