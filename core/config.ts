/**
 * 工程配置（D-086）：所有 EXPO_PUBLIC_* 只在这里读一次。
 * 玩法与供应商从 CONFIG 取值，不各自摸 process.env——要加一项配置，先在这里登记、再补 .env.example。
 * 注意：Metro 只内联**字面量**的 process.env.EXPO_PUBLIC_XXX 访问，不能用变量拼 key；改 .env.local 后要重启 expo start。
 * 试装期 key 打进客户端包只为自测；分发包不带 key，由登录后的服务端代理供给（D-057）。
 * 上游 key 只在开发构建生效（D-183 `devOnly`）：production 构建就算环境里有也当没有，永远走代理；热更用 scripts/release-update.mjs 剥 key + 扫 bundle。
 */

/** 网页版（D-278）：浏览器不让页面直连上游（跨域），key 也不该进网页——网页里上游 key 一律当没有，永远走代理。EXPO_OS 由打包器按平台写死 */
const onWeb = process.env.EXPO_OS === 'web';

/** 只在开发构建（__DEV__）返回值；production 构建与网页一律空串。node（测试）里没有 __DEV__，当开发 */
const devOnly = (v: string | undefined): string => (onWeb || (typeof __DEV__ === 'boolean' && !__DEV__) ? '' : (v ?? ''));

export const CONFIG = {
  /* ── 聊天引擎（D-069：引擎与 key 只从工程配置读） ── */
  /** LLM Gateway 的 key（D-216）：Claude 统一经 LLM Gateway 调，不直连 Anthropic（直连的并发额度低） */
  llmgatewayKey: devOnly(process.env.EXPO_PUBLIC_LLMGATEWAY_API_KEY),
  /** Claude 模型 ID（D-108 → D-205）：默认 Haiku 5.5，全部文字调用都走它；可换 claude-sonnet-5-5 / claude-opus-5-5（默认开思考的家族供应商侧自行加余量） */
  anthropicModel: process.env.EXPO_PUBLIC_ANTHROPIC_MODEL || 'claude-haiku-5-5',
  qianfanKey: devOnly(process.env.EXPO_PUBLIC_QIANFAN_API_KEY),
  /** 千帆上挂着多家模型，默认 DeepSeek V4（千帆模型 ID：deepseek-v4-pro） */
  qianfanModel: process.env.EXPO_PUBLIC_QIANFAN_MODEL || 'deepseek-v4-pro',
  /** 指定引擎（供应商 id）；空 = 有本地 key 的优先，否则默认供应商走代理 */
  engine: process.env.EXPO_PUBLIC_AI_ENGINE ?? '',

  /* ── 生图 / 看图（千帆同一把 key） ── */
  // D-266：千帆 2026-11-23 退役了 Qwen-Image——非动漫画风的文生图改走百度点播的 gpt-image（名字以 gpt-image 开头的只经服务端代理，App 里没有它的 key）；蒸汽机仍在千帆
  qianfanImageModel: process.env.EXPO_PUBLIC_QIANFAN_IMAGE_MODEL || 'gpt-image-2',
  qianfanVisionModel: process.env.EXPO_PUBLIC_QIANFAN_VISION_MODEL || 'qwen3.5-397b-a17b',

  /* ── 百度语音（同一把千帆 key） ── */
  baiduTtsPer: process.env.EXPO_PUBLIC_BAIDU_TTS_PER || '',
  baiduAsrDevPid: Number(process.env.EXPO_PUBLIC_BAIDU_ASR_DEV_PID) || 0,

  /* ── 她的语音识别（D-139 / D-282）：四门语言默认都走多语种通道；中 / 英在它认不成时换百度再认一次。
   *    通道供应商：eleven（ElevenLabs Scribe，与合成同一把 key，默认，D-241）或 whisper（Whisper 协议：Groq / OpenAI …，下面三项） ── */
  asr: {
    provider: (process.env.EXPO_PUBLIC_ASR_PROVIDER === 'whisper' ? 'whisper' : 'eleven') as 'eleven' | 'whisper',
    baseUrl: (process.env.EXPO_PUBLIC_ASR_BASE_URL || '').replace(/\/+$/, ''),
    apiKey: devOnly(process.env.EXPO_PUBLIC_ASR_API_KEY),
    model: process.env.EXPO_PUBLIC_ASR_MODEL || 'whisper-large-v3-turbo',
    /** 哪些界面语言走这条通道：逗号分隔的语言码，或 all（默认，D-282）；写成 ja,ko 就是中 / 英只走百度 */
    langs: process.env.EXPO_PUBLIC_ASR_LANGS || 'all',
  },

  /* ── TA 的声音（D-241）：ElevenLabs，语音与电话同一个模型；不配则回落百度（只会中 / 英） ── */
  eleven: {
    apiKey: devOnly(process.env.EXPO_PUBLIC_ELEVENLABS_API_KEY),
    model: process.env.EXPO_PUBLIC_ELEVENLABS_MODEL || 'eleven_v4_turbo',
    /** 她的语音识别的模型（Scribe） */
    asrModel: process.env.EXPO_PUBLIC_ELEVENLABS_ASR_MODEL || 'scribe_v2',
    /** 兜底音色 id（角色没选、音色池又空时按人称取） */
    voice: {
      he: process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_HE || '',
      she: process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_SHE || '',
      ta: process.env.EXPO_PUBLIC_ELEVENLABS_VOICE_TA || '',
    },
  },

  /* ── 账号与云端（D-054） ── */
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
} as const;
