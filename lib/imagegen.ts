/**
 * 图像生成（文生图）：两家——动漫画风与 TA 自己拍的走百度千帆的蒸汽机（与聊天共用一把千帆 key，D-014）；
 * 其余画风走百度点播的 gpt-image-2（D-266：千帆退役了 Qwen-Image；点播的 key 只在服务器，一律经服务端代理）。
 * 用途：立绘、外出拍照、TA 在聊天里发来的照片、传记配图、X 的随手拍。
 * 红线约束写死在 prompt：暧昧合规、不做真人。
 * 生成图存到本机（千帆给的图片地址 24 小时过期、点播只回图片数据，资产不能丢）。
 */

import * as FileSystem from 'expo-file-system/legacy';
import { Image, type ImageSourcePropType } from 'react-native';

import { seedPortrait } from '@/content/portraits';
import { buildPortraitPrompt, imageModelFor, PORTRAIT_NEGATIVE } from '@/content/prompts';
// （外出拍照的 prompt 由调用方拼好传入，见 content/prompts/photo.ts 的 buildOutingPhotoPrompt，D-051）
import { CONFIG } from '@/core/config';
import { GenerationBlockedError, generationBlocked, reportUsage, type Billing } from '@/core/usage';
import { postJsonWithTimeout, proxyJson, proxyReadySync } from '@/lib/proxy';
import { uid } from '@/lib/format';
import type { Character } from '@/lib/types';
import { findCharacter, useAppStore } from '@/store/app-store';

export const QIANFAN_IMAGE_MODEL = CONFIG.qianfanImageModel;

/** 只读工程配置（开发者面板手填已下线，D-069） */
function imageKey(): string {
  return CONFIG.qianfanKey;
}

/** 可出图 = 本地有千帆 key（直连），或已登录（走服务端代理，D-057） */
export function imageKeyReady(): boolean {
  return Boolean(imageKey()) || proxyReadySync();
}

async function downloadTo(url: string, subdir: string, name: string): Promise<string> {
  const dir = `${FileSystem.documentDirectory}${subdir}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const local = `${dir}${name}.jpg`;
  // 千帆返回 http 的 BOS 地址，iOS ATS 只放行 https
  const dl = await FileSystem.downloadAsync(url.replace(/^http:/, 'https:'), local);
  return dl.uri;
}

/**
 * 取回一张生成的图存到本机：上游给地址就下载；给 data URI 就直接写文件（百度点播的 gpt-image 只回图片数据、不给地址，D-266）。
 */
async function saveImage(first: { url?: string; b64?: string } | undefined, subdir: string, name: string): Promise<string> {
  if (first?.b64) {
    const m = /^data:image\/(\w+);base64,([\s\S]+)$/.exec(first.b64);
    if (!m) throw new Error('bad image data');
    const dir = `${FileSystem.documentDirectory}${subdir}/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const local = `${dir}${name}.${m[1] === 'png' || m[1] === 'webp' ? m[1] : 'jpg'}`;
    await FileSystem.writeAsStringAsync(local, m[2], { encoding: FileSystem.EncodingType.Base64 });
    return local;
  }
  if (!first?.url) throw new Error('no image url');
  return downloadTo(first.url, subdir, name);
}

/** 百度蒸汽机 Air-Image 走专用端点（通用端点对它不回，2026-09-02 实测；D-071）；它不收 n */
const MUSE_MODEL_PREFIX = 'musesteamer';
/** 百度点播的 gpt-image（D-266）：只经服务端代理（App 里没有它的 key），不收 n 与反向提示，质量档服务器定 */
const VOD_MODEL_PREFIX = 'gpt-image';
/** 生图等待上限（D-109）：gpt-image 约 40 秒、偶尔更久；蒸汽机约 10 秒 */
const IMAGE_TIMEOUT_MS = 180_000;

/**
 * 同步文生图，存到本机后返回本地 URI。
 * model 由画风决定（D-076：动漫 → 蒸汽机；其余 → 百度点播的 gpt-image，D-266）；不传按工程默认。
 * 蒸汽机本地有千帆 key 就直连、没有走服务端代理；gpt-image 一律走服务端代理。
 */
async function generateImage(prompt: string, subdir = 'portraits', model: string = QIANFAN_IMAGE_MODEL, billing: Billing = 'user'): Promise<string> {
  // 生成闸门（D-133）：流量用完了就不画；TA 自己拍的看平台的保险丝（D-210）
  const blocked = generationBlocked('image', billing);
  if (blocked) throw new GenerationBlockedError(blocked);
  const key = imageKey();
  const muse = model.startsWith(MUSE_MODEL_PREFIX);
  const vod = model.startsWith(VOD_MODEL_PREFIX);
  // 千帆的通用端点带反向提示（D-092：别把名字画进画面）；蒸汽机与 gpt-image 不收该参数（同样的要求写在 PORTRAIT_SYSTEM 里）
  const body =
    muse || vod
      ? { model, prompt, size: '1024x1024' }
      : { model, prompt, size: '1024x1024', n: 1, negative_prompt: PORTRAIT_NEGATIVE };
  let data: { data?: { url?: string; b64?: string }[]; usage?: { generated_images?: number; output_tokens?: number; total_tokens?: number } };
  if (key && !vod) {
    const endpoint = muse
      ? 'https://qianfan.baidubce.com/v2/musesteamer/images/generations'
      : 'https://qianfan.baidubce.com/v2/images/generations';
    const res = await postJsonWithTimeout(
      endpoint,
      { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body,
      IMAGE_TIMEOUT_MS
    );
    if (!res.ok) throw new Error(`Qianfan image ${res.status}: ${res.text.slice(0, 160)}`);
    data = JSON.parse(res.text);
  } else {
    data = await proxyJson(vod ? 'vod.images' : muse ? 'qianfan.musesteamer' : 'qianfan.images', body, { timeoutMs: IMAGE_TIMEOUT_MS, billing });
  }
  const first = data.data?.[0];
  if (!first?.url && !first?.b64) throw new Error('no image url');
  // 一律按张（D-219）：API 报了张数就用它，否则 1 张
  const u = data.usage;
  const images = u?.generated_images && u.generated_images > 0 ? u.generated_images : 1;
  reportUsage({ kind: 'image', provider: model, images, billing, estimated: !u, metered: vod || !key });
  return saveImage(first, subdir, uid('img'));
}

// 立绘 prompt（画风表 / system / 红线）在 content/prompts/portrait.ts（D-017/D-087）

/** TA 自己拍的（平台出）一律走蒸汽机：一张约 $0.007，比另一家便宜得多（D-235） */
const HOUSE_PHOTO_MODEL = 'musesteamer-air-image';

/** 外出拍照（D-051）：她主动按快门的场景照——非会话自动投放（D-037 纪律不变）；模型跟角色画风走（D-076）。TA 自己拍的传 house（D-210），走便宜的那家（D-235） */
export async function generateScenePhoto(prompt: string, character?: Pick<Character, 'artStyle'>, billing: Billing = 'user'): Promise<string> {
  const model = billing === 'house' ? HOUSE_PHOTO_MODEL : character ? imageModelFor(character) : QIANFAN_IMAGE_MODEL;
  return generateImage(prompt, 'photos', model, billing);
}

/* ────────────────────────────── 立绘（D-019） ────────────────────────────── */

/**
 * 角色立绘（D-092 起统一从这里取）：她自己生成 / 上传 / 重画的（store.portraits）优先，其次种子角色的内置立绘。
 * portraitSource 给 <Image source>；portraitFor 给需要 URI 字符串的地方（相册、分享），内置资源经 resolveAssetSource 解成 URI。
 */
export function portraitSource(characterId: string, stored?: string): ImageSourcePropType | undefined {
  const own = stored ?? useAppStore.getState().portraits[characterId];
  if (own) return { uri: own };
  return seedPortrait(characterId);
}

export function portraitFor(characterId: string): string | undefined {
  const own = useAppStore.getState().portraits[characterId];
  if (own) return own;
  const seed = seedPortrait(characterId);
  if (!seed) return undefined;
  // 网页预览里 require 的图片直接是地址（没有 resolveAssetSource）
  if (typeof seed === 'string') return seed;
  return Image.resolveAssetSource?.(seed)?.uri ?? (seed as { uri?: string }).uri;
}

/** 只生成、不入库：捏＋预览用（角色还没创建，先看一眼、可重生成） */
export async function generatePortraitFor(character: Character, billing: Billing = 'user'): Promise<string> {
  return generateImage(buildPortraitPrompt(character), 'portraits', imageModelFor(character), billing);
}

const portraitInflight = new Set<string>();

/**
 * 确保某角色有立绘：没有（本机没生成过、也没有内置）就生成并入库（后台、静默失败）。force=true 重生成（结果存本机，盖过内置）。
 * 返回最终的立绘 URI；没 key / 失败返回 undefined。
 */
export async function ensurePortrait(
  characterId: string,
  force = false
): Promise<string | undefined> {
  const existing = portraitFor(characterId);
  if (existing && !force) return existing;
  if (!imageKeyReady() || portraitInflight.has(characterId)) return existing;
  const character = findCharacter(characterId);
  if (!character) return existing;
  portraitInflight.add(characterId);
  try {
    // 后台补画平台出，她点「重画」才记她的账（D-210）
    const uri = await generatePortraitFor(character, force ? 'user' : 'house');
    useAppStore.getState().setPortrait(characterId, uri);
    return uri;
  } catch (e) {
    console.warn('[imagegen] 立绘生成失败：', e);
    return existing;
  } finally {
    portraitInflight.delete(characterId);
  }
}
