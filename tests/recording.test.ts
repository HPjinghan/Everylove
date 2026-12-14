import { describe, expect, it } from 'vitest';

import { encodeWav, toMono16k } from '@/lib/recording.web';

/** 网页上的录音转成识别认的格式（D-281）：16k 单声道 16bit 的 wav */
describe('toMono16k', () => {
  it('48k 立体声 1 秒 → 16k 单声道 1 秒，两个声道取平均', () => {
    const left = new Float32Array(48000).fill(0.5);
    const right = new Float32Array(48000).fill(-0.1);
    const out = toMono16k([left, right], 48000);
    expect(out.length).toBe(16000);
    expect(out[0]).toBeCloseTo(0.2, 5);
    expect(out[15999]).toBeCloseTo(0.2, 5);
  });

  it('44.1k 这种除不尽的采样率也降得下来，时长不变', () => {
    const out = toMono16k([new Float32Array(44100)], 44100);
    expect(out.length).toBe(16000);
  });

  it('已经是 16k 的原样', () => {
    const src = Float32Array.from([0.1, -0.2, 0.3]);
    expect(Array.from(toMono16k([src], 16000))).toEqual(Array.from(src));
  });
});

describe('encodeWav', () => {
  it('头是识别那头要的：PCM、单声道、16000、16bit，长度对得上', () => {
    const v = new DataView(encodeWav(Float32Array.from([0, 1, -1, 2, -2])));
    const tag = (at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(v.byteLength).toBe(44 + 10);
    expect(v.getUint32(4, true)).toBe(36 + 10);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(10);
    // 满幅与超幅都夹在 16bit 里
    expect([0, 1, 2, 3, 4].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767, -32768]);
  });
});
