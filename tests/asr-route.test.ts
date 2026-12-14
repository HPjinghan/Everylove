/**
 * 她的语音识别走哪家（D-282）：四门语言都先走 ElevenLabs；它认不成时中 / 英换百度再认一次，日 / 韩没有第二家。
 * 没听清、流量用完不算通道坏了，不换一家重认。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GenerationBlockedError } from '@/core/usage';
import { setLang } from '@/lib/i18n';
import { transcribeVoice } from '@/lib/media';

const calls: string[] = [];
let eleven: () => unknown = () => ({ text: '到家了' });
let baidu: () => unknown = () => ({ err_no: 0, result: ['到家了'] });

vi.mock('@/lib/proxy', () => ({
  TIMEOUTS: { asr: 1000, vision: 1000 },
  postJsonWithTimeout: async () => {
    throw new Error('no direct call in this test');
  },
  proxyJson: async (service: string) => {
    calls.push(service);
    return service.startsWith('eleven.') ? eleven() : baidu();
  },
}));

vi.mock('@/lib/engine', () => ({
  AiUnavailableError: class extends Error {},
  aiRoute: async () => 'proxy',
  envKey: () => '',
}));

vi.mock('expo-file-system/legacy', () => ({
  documentDirectory: '/tmp/',
  EncodingType: { Base64: 'base64' },
  getInfoAsync: async () => ({ exists: true, size: 64000 }),
  readAsStringAsync: async () => 'AAAA',
}));

beforeEach(() => {
  calls.length = 0;
  eleven = () => ({ text: '到家了' });
  baidu = () => ({ err_no: 0, result: ['到家了'] });
});

describe('她的语音识别走哪家（D-282）', () => {
  it('四门语言都先问 ElevenLabs，认出来就不再问百度', async () => {
    for (const lang of ['zh', 'en', 'ja', 'ko'] as const) {
      calls.length = 0;
      setLang(lang);
      expect(await transcribeVoice('/tmp/a.wav')).toBe('到家了');
      expect(calls, lang).toEqual(['eleven.asr']);
    }
  });

  it('ElevenLabs 出错：中 / 英换百度再认一次', async () => {
    eleven = () => {
      throw new Error('proxy 502: upstream');
    };
    setLang('zh');
    expect(await transcribeVoice('/tmp/a.wav')).toBe('到家了');
    expect(calls).toEqual(['eleven.asr', 'baidu.asr_pro']);
    calls.length = 0;
    setLang('en');
    expect(await transcribeVoice('/tmp/a.wav')).toBe('到家了');
    expect(calls).toEqual(['eleven.asr', 'baidu.asr']);
  });

  it('ElevenLabs 出错：日 / 韩百度不会，原样报错；服务器没接上时说「还没接上」', async () => {
    eleven = () => {
      throw new Error('proxy 502: upstream');
    };
    setLang('ja');
    await expect(transcribeVoice('/tmp/a.wav')).rejects.toThrow('proxy 502');
    expect(calls).toEqual(['eleven.asr']);
    eleven = () => {
      throw new Error('proxy 503: {"error":"eleven not configured"}');
    };
    setLang('ko');
    await expect(transcribeVoice('/tmp/a.wav')).rejects.toThrow();
    expect(calls.filter((c) => c.startsWith('baidu.'))).toEqual([]);
  });

  it('没听清不是通道坏了：不换百度再问一遍', async () => {
    eleven = () => ({ text: '  ' });
    await expect(transcribeVoice('/tmp/a.wav')).rejects.toThrow();
    expect(calls).toEqual(['eleven.asr']);
  });

  it('流量用完了被拦下：不换百度绕过去', async () => {
    eleven = () => {
      throw new GenerationBlockedError('流量用完了');
    };
    await expect(transcribeVoice('/tmp/a.wav')).rejects.toBeInstanceOf(GenerationBlockedError);
    expect(calls).toEqual(['eleven.asr']);
  });
});
