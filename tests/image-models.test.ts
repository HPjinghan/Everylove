/**
 * 生图走哪家（D-266）：千帆 2026-11-23 退役了 Qwen-Image——动漫与 TA 自己拍的走蒸汽机，
 * 其余画风的文生图走百度点播的 gpt-image（只经服务端代理）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { imageModelFor, PORTRAIT_STYLES } from '@/content/prompts/portrait';
import { IMAGE_MB, imageModelOf, mbFor } from '@/supabase/functions/_shared/economy';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

describe('生图走哪家（D-266）', () => {
  it('动漫走蒸汽机，其余七种画风走 gpt-image；退役的千问生图不再是哪种画风的模型', () => {
    expect(imageModelFor({ artStyle: 'anime' })).toBe('musesteamer-air-image');
    const rest = PORTRAIT_STYLES.filter((s) => s.id !== 'anime');
    expect(rest).toHaveLength(7);
    for (const s of rest) expect(s.model, s.id).toBe('gpt-image-2');
    // 没选过画风的老角色按缺省画风算
    expect(imageModelFor({})).toBe('gpt-image-2');
  });

  it('按张扣流量分档：模型名与代理服务名都认得出，gpt-image 沿用它替下的那一档', () => {
    expect(imageModelOf('musesteamer-air-image')).toBe('muse');
    expect(imageModelOf('qianfan.musesteamer')).toBe('muse');
    expect(imageModelOf('gpt-image-2')).toBe('gpt');
    expect(imageModelOf('vod.images')).toBe('gpt');
    // 老包还在发的千问请求照旧记那一档
    expect(imageModelOf('qianfan.images')).toBe('qwen');
    expect(imageModelOf('qwen-image')).toBe('qwen');
    expect(IMAGE_MB.gpt).toBe(IMAGE_MB.qwen);
    expect(mbFor({ kind: 'image', images: 2, model: 'gpt' })).toBe(IMAGE_MB.gpt * 2);
  });

  it('gpt-image 只经服务端代理：App 把它交给 vod.images，服务器认这个服务并记成生图', () => {
    const app = read('lib/imagegen.ts');
    expect(app).toContain(`vod ? 'vod.images' : muse ? 'qianfan.musesteamer' : 'qianfan.images'`);
    // 本机有千帆 key 也不直连：点播的 key 只在服务器
    expect(app).toContain('if (key && !vod) {');
    // 服务器已经扣过账，本机不再扣一次
    expect(app).toContain('metered: vod || !key');
    const fn = read('supabase/functions/ai/index.ts');
    expect(fn).toContain(`case 'vod.images':\n      return 'image';`);
    expect(fn).toContain(`if (service === 'vod.images') {`);
    // 质量档与出图张数由服务器定，客户端传不进来
    expect(fn).toContain('quality: VOD_IMAGE_QUALITY');
    expect(fn).not.toMatch(/quality: (?:b|body)\.quality/);
  });

  it('TA 自己拍的（平台出）不走 gpt-image', () => {
    const app = read('lib/imagegen.ts');
    expect(app).toContain(`const HOUSE_PHOTO_MODEL = 'musesteamer-air-image';`);
    expect(app).toContain(`billing === 'house' ? HOUSE_PHOTO_MODEL`);
  });
});
