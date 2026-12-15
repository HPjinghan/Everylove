# 发包手册（TestFlight / Expo Go 试装）

两条分发通道（D-059 / D-087）：

| 通道 | 给谁 | 命令 | 渠道 |
|---|---|---|---|
| Expo Go 试装 | 朋友，免安装包 | `npx eas-cli update --channel preview --message "..."` | `preview` |
| TestFlight | 正式测试 | `eas build` → `eas submit`（下文） | `production` |

开发者自己真机调试用的 dev build **不是分发通道**，见 §4（D-165）。

所有命令在项目根目录跑；`eas-cli` 不用全局装，`npx eas-cli@latest ...` 即可。

## 0. 前置条件（一次性）

- **Apple Developer Program** 已付费并生效（TestFlight 的硬门槛）。
- Expo 账号在 `harperzs-team` 组织里：`npx eas-cli login`，`npx eas-cli whoami` 确认。
- **EAS 环境变量（production）**——只放 Supabase 公开配置，**不放任何 AI key**（分发包 AI 走服务端代理）：

  ```powershell
  npx eas-cli env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value https://xxxx.supabase.co
  npx eas-cli env:create --environment production --scope project --visibility plaintext --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value eyJ...
  ```

  （语音音色 `EXPO_PUBLIC_SPEECH_TTS_VOICE_*`、`EXPO_PUBLIC_BAIDU_TTS_PER` 等按需同法添加。`.env.local` 不会被上传。）
- **Supabase → Authentication → Providers → Apple → Client IDs** 含 `com.biibit.ringring`（逗号分隔，保留 `host.exp.Exponent` 给 Expo Go）。不加的话正式包里 Apple 登录会报 audience 不匹配。

## 0.5 已完成的一次性配置（2026-10-19 迁到 BIIBIT LIMITED，D-214）

- **Apple Team = BIIBIT LIMITED**（Team ID `VBX2VT55M4`，已写进 `eas.json` 的 `appleTeamId`；账户持有人 Yunjia Guo）。之前在 Kotoko 的组织账号下（`com.kotoko.everylove` / ascAppId `6808620565`，构建号 8 为止），那条记录不再用。
- **开发者后台已手动建好**：App Group `group.com.biibit.ringring`；App ID `com.biibit.ringring`（App Groups → 上面那个组、Push Notifications、Sign in with Apple）；App ID `com.biibit.ringring.share-extension`（App Groups → 同一个组）。能力先在网页上开好，EAS 只需要做证书和描述文件。
- **App Store Connect 记录**：编号 `6824664796`（已写进 `eas.json`），名称暂为 `ringring: pocket lover AI`（`ringring: pocket lover` 被 Kotoko 那条占着，Apple 比较名字忽略空格和标点；旧记录改名 / 删掉后在「App 信息」里改回），主要语言英语（美国），SKU `everylove`，**有限访问权限**，公司名称 BIIBIT LIMITED。
- **App Store Connect API Key**：App Store Connect 里有一把团队密钥 `[Expo] EAS Submit`（Key ID `22U3G6HSL3`，管理权限，2026-10-26 用过；名字是 EAS 自动生成的样式，私钥应在 EAS 那头，本机没有 .p8——2026-11-15 在网页上核的，没用 CLI 核）。下面是没有这把 Key 时的做法：build 走交互式 Apple 登录（2FA）；**submit 要用 App 专用密码**：Expo 账号里存着一把 Kotoko 团队的 Key，不设的话 submit 会拿它去传、报「app 6824664796 was not found」。做法是在 account.apple.com →「登录与安全 → App 专用密码」生成一个，然后在同一个终端里先设 `$env:EXPO_APPLE_ID` 和 `$env:EXPO_APPLE_APP_SPECIFIC_PASSWORD` 再 submit（2026-10-23 构建号 1 这样传成功）。有了 Key 存进 EAS（`eas credentials` → App Store Connect API Key），之后就能无人值守。
- 推送密钥**没有生成**（本机通知用不着，做远程推送时 `eas credentials` 补，不用重新 build）。
- EAS production 环境变量：`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`（Expo 项目没换，原样可用）；Supabase Apple provider 的 Client IDs 要含 `com.biibit.ringring`。
- Supabase Auth 已开 **Anonymous sign-ins**（D-088）：分发包没本地 key，游客靠匿名会话走服务端代理；关掉它 = 没登录的人聊不了。
- **生图的服务器配置**（D-266）：Supabase Edge Functions 的 Secrets 要有 `VOD_API_KEY`（百度点播「能力调用」的 key，和千帆不是同一把；可选 `VOD_BASE_URL` 默认新加坡、`VOD_IMAGE_QUALITY` 默认 medium），填好后重新部署 `ai` 函数（`npx supabase functions deploy ai --project-ref ehdqdibvvzxcnzekqhmq`）。没填时动漫以外的画风生图回 503。**2026-12-10：key 已填、`ai` 函数已部署，线上用游客身份画过一张，通过**（47 秒、扣 60 RB）；同日已发 production 渠道热更（到 commit `6805260`：D-265 界面 + D-266 生图，更新组 `7a7d602e-294d-4e84-a32a-1cc22f5c3b4c`），收到更新的包走 `vod.images`。**同日第二次 production 热更**到 commit `889cd80`（D-268～D-275：连发并一轮、记忆的事件簿与检索词、外出演绎不停在原地、「现在」带日期、设定去方括号；历史吃缓存的放法线上实测有问题、没发就撤回了，流量的算法不动），更新组 `11f8157e-5be2-41a4-9433-02becf76f00d`。**2026-12-11 production 热更**到 commit `cf4b79f`（D-277：打字聊天整段聊天排成一条消息、回复写进 JSON 字段，日子上的事由代码算好；连着聊的每轮扣的流量变少，怎么算见 OPEN_QUESTIONS #44），更新组 `4c06ca7c-b609-46c7-a1ea-38a5489d434b`；经服务器代理的那条路发之前只读过代码、没实测，要退回上一版：`npx eas-cli@latest update:republish --group 11f8157e-5be2-41a4-9433-02becf76f00d --destination-channel production --message "回滚到 889cd80"`。
- 出口合规已在 app.json 预答（`ITSAppUsesNonExemptEncryption=false`），TestFlight 里不会再弹「缺少合规证明」。
- **迁主体的代价**：Sign in with Apple 给的用户 ID 按 Team 分——老测试员在新包里用 Apple 登录会变成 Supabase 里的新用户，旧存档还挂在旧账号下（要接回就在 Supabase 后台把 `snapshots` 的 user_id 改过去）；邮箱验证码登录不受影响。新旧两个包是两个 App，能同时装，本机存档不互通。

- 有了 API Key 之后，**一条命令从构建到上传**、无人值守：

  ```powershell
  npx eas-cli@latest build -p ios --profile production --non-interactive --auto-submit
  ```

## 1. 构建（每次发包）

> **新增原生目标（如分享扩展）后的第一次 build 必须交互式跑**（2026-09-11 构建号 5 记录）：`--non-interactive` 只能走 App Store Connect API 同步能力，给新 bundle id（`com.kotoko.everylove.share-extension`）开 App Groups 时 Apple 会报「request entity is not a valid request document」，重跑无效。去掉 `--non-interactive`、在自己的终端跑：主 App 旧描述文件会提示「no longer valid」→ **不复用、生成新的**（旧的不带 App Groups）；分发证书 → 复用；分享扩展的描述文件 → 生成。之后无人值守的一条命令照旧可用。

```powershell
npx eas-cli build -p ios --profile production
```

首次会交互式问：
- 登录 Apple ID（开发者账号，走 2FA）、选 Team；
- 是否让 EAS 生成 **Distribution Certificate** 与 **Provisioning Profile** → 都选是（EAS 托管，同时把 Sign in with Apple 能力同步到 App ID）；
- 是否配置 **Push Notifications key** → 现在可以跳过（试装只用本地通知）。

之后在云端排队构建，10~25 分钟；进度看终端或 expo.dev 的 Builds 页。构建号由 EAS 远程自增，不用手改。

## 2. 提交到 TestFlight

```powershell
npx eas-cli submit -p ios --latest --profile production
```

App Store Connect 的 App 记录已经手动建好（`6824664796`，见 §0.5），submit 直接传到它下面。想一步到位可在 build 时加 `--auto-submit`。

上传后 App Store Connect → **TestFlight** 等处理（10~30 分钟）：
- **内部测试**：App Store Connect 团队成员（最多 100 人）加进内部群组即可装，不用审核；
- **外部测试**：建外部群组 → 开「公开链接」发人；**第一个 build 要过 Beta App Review**（通常一天内），之后同版本号的新 build 一般免审。
- **审核文案**：Test Information / Review Notes / What to Test 的英文原稿在 `docs/APP_REVIEW.md`，直接粘贴；产品变了（真订阅、举报 / 拉黑上线）要同步改。
- **审核账号**（D-127）：App Store Connect → App Review 信息 / Test Information 的「Sign-in required」填 `test@kotoko.ai` + 密码（密码在 Harper 手里，不进仓库）。App 端 `@kotoko.ai` 邮箱自动走密码登录，其他用户仍是验证码。账号云端存档为空；要重置密码或再建一个，用 Supabase admin API（`SUPABASE_ACCESS_TOKEN` → 管理 API 取 service_role → `POST /auth/v1/admin/users`，`email_confirm: true`）。审核备注里顺带写：虚拟角色对话、有内容安全兜底、第一次入册后才要求登录。
- 装包的人手机装 **TestFlight** App，点链接/接受邀请即可。Build 有效期 90 天。

## 3. 之后改动怎么发

- **只改了 JS / 文案 / 资源**：热更，TestFlight 包下次冷启动拿到（第一次打开后台下载、第二次打开生效）。**打包时不能带 AI key**——用脚本（D-183），它会：要求工作区干净 → `EXPO_NO_DOTENV=1` 只带 Supabase 公开配置导出 → 扫 `dist` 里有没有 `.env.local` 任何一个 key 的值或 `sk-ant-` / `bce-v3` 前缀（有就中止不发）→ `eas update --skip-bundler` 发这份 dist：

  ```powershell
  npm run update:production -- "一句话说明"     # TestFlight
  npm run update:preview -- "一句话说明"        # 朋友的 Expo Go
  ```

  就算漏了，production 构建里上游 key 也不生效（`core/config.ts` 的 `devOnly`：非 `__DEV__` 一律空串、永远走代理）。

  **导出前先 `git status`**：`expo export` 打的是磁盘上的工作区，不是 HEAD。2026-09-15 另一个 Claude 会话正在同一目录里改 `lib/bond.ts`（未提交的 D-126 数值），被一起打进 production，只好 `eas update:republish --group <上一组> --destination-channel production --message …` 回滚。工作区不干净时到临时目录 `git worktree add --detach <dir> <commit>`、`cmd /c rmdir` 能删的 junction 把 `node_modules` 接过去（`New-Item -ItemType Junction`）、在那里导出 + 发布，完事 `git worktree remove --force`。

  Expo Go 朋友那条同理，`--channel production` 换成 `--channel preview`。导出如果在 90% 左右报 worker 被 SIGTERM，多半是机器上还挂着别的 node 进程（如没退出的 vitest），杀掉再跑。

- **动了 `app.json` 插件、原生依赖（新的 expo-* 原生模块、react-native-maps 之类）、SDK**：必须重新 `build` + `submit`，**不要**只推 update（runtimeVersion 用的是 sdkVersion 策略，同 runtime 的旧包会拿到不兼容的 JS）。新原生模块的 JS 要先查原生在不在再加载（如 `lib/live-voice.ts` 的 `liveVoiceReady`），旧包拿到新 JS 才不会崩、只是用不到新能力。
- 朋友的 Expo Go 试装照旧 `--channel preview`，两个渠道互不影响。
- **升过 SDK 之后（D-102，54 → 57）**：runtime 从 `exposdk:54.0.0` 变成 `exposdk:57.0.0`——TestFlight 必须新 `build` + `submit`；Expo Go 那边朋友的 Expo Go 也得是 57，再 `eas update --channel preview` 一次新 runtime 的包，老 runtime 的 update 他们看不到。

## 4. Dev build（开发者真机调试，D-165）

Expo Go 跑不了的原生能力（分享扩展、之后的实时语音 / 远程推送）在 dev build 里调。它是**开发者自己装的包，不是分发通道**：`eas.json` 的 `development` 档 = dev client + ad-hoc internal 分发，只能装到注册过 UDID 的 iPhone；Windows 上没有 iOS 模拟器，只能真机。

- **账号**：`npx eas-cli whoami` 的 Accounts 里要有 `harperzs-team`；不在组织里就先接受邀请，或在 PowerShell 里 `$env:EXPO_TOKEN = '<token>'` 再跑（eas-cli 只读环境变量，不读 `.env.local`；用 token 跑的操作以 token 主人的身份记录）。
- **注册设备（每台新机一次）**：`npx eas-cli device:create` → 选 BIIBIT LIMITED 的 Team → 选「Website」出一个链接 / 二维码 → 用 iPhone 打开、装描述文件，UDID 即注册。
- **打包**：`npx eas-cli build --profile development --platform ios`。第一次交互式跑：Apple 登录（2FA）→ 让 EAS 生成 ad-hoc 描述文件（已注册的设备会写进去）→ 分享扩展的描述文件同样生成（App Groups，见 §1 的 2026-09-11 记录）。**之后每注册一台新设备都要重新打包**，描述文件里才有它。
- **安装**：构建页的二维码 / 链接在 iPhone 上打开即装。bundle id 与正式包相同，和 TestFlight 装的那个不能共存：先删旧的再装，本机存档会丢，登录后从云端恢复。
- **跑起来**：项目目录 `npx expo start`（默认就是 dev build 模式，Metro 读 `.env.local`）→ 相机扫码在 dev build 里打开；局域网不通加 `--tunnel`。改 JS 热重载；**动了原生依赖 / app.json 插件要重新打 dev build**。
- **对别人的影响**：装了 expo-dev-client 后 `npx expo start` 默认连 dev build，Expo Go 试装要 `npx expo start --go`（或终端里按 `s` 切换）；production 的 release 构建不含 dev client，下一次 TestFlight 包照常打，不用为它单独 build。

## 5. 网页版（D-278）

同一套代码另出一份网页，发到 EAS Hosting。和热更一样只动 JS，不用 build。

- **本机开发**：`npm run web`（127.0.0.1:8081）。电脑上会看到页面中间一部手机（窗口小了整部等比缩小；把窗口拖成手机大小就铺满）；开发构建的控制台有 `__everylove`（要在框里那一份里用：开发者工具的上下文选 iframe）。
- **发布**：`npm run release:web` → 工作区干净 → 只带 Supabase 公开配置打包到 `dist-web/` → 扫 key（`.env.local` 的每个值与常见前缀，有就中止）→ `eas deploy` 发到一个预览地址（每次一个新地址，旧的还在）。看过没问题再 `npm run release:web -- --prod` 换到正式地址。`-- --no-deploy` 只打包和扫描；`-- --dirty` 跳过工作区检查。
- **一次性配置已做完**（2026-12-14）：
  1. 带跨域放行的 `ai` 函数已部署：`npx supabase@latest functions deploy ai --project-ref <ref> --yes`（要 `SUPABASE_ACCESS_TOKEN`；CLI 部署线上要带 `--yes`，Claude 这头先问过再带）。App 的请求不带来源、不受影响；退回 = 从上一个提交重新部署这个函数。以后只有动了 `supabase/functions/` 才要再部署。
  2. 项目在 EAS Hosting 上的子域名定为 `ringring-app`（第一次发时带 `-- --dev-domain=ringring-app` 定的，之后不用再带）。`supabase/functions/_shared/cors.ts` 放行的就是它；换子域名或绑自己的域名时把完整来源（`https://xxx`，逗号分隔）填进 Supabase Secrets 的 `WEB_ORIGINS`，不用改代码。
- **公开之前还要做的**：发码邮件现在走 Supabase 内置邮件服务，量很小，要配 SMTP（D-163）；防刷怎么做见 OPEN_QUESTIONS #49。
- **发布记录**：2026-12-15 正式地址更新到 e09a394（D-286～D-289：开场不问口味、种子的第一句、照片下不写「TA 在看」、登录页只留一句；部署地址 `https://ringring-app--1nvg9a27fg.expo.app`，和本机点过一遍的那份是同一个包）。2026-12-14 正式地址更新到 024223d（D-285 开场的语言步；部署地址 `https://ringring-app--86x6qm9ivn.expo.app`）。同一天早些时候 **正式地址第一次启用** `https://ringring-app.expo.app`（到 9894ca5：D-278～D-284；这一份的部署地址 `https://ringring-app--88l6rxo7qb.expo.app`；发完在正式地址上走了一遍开场、配对、真发一句有回复）。退回 = 在 EAS 后台把上一份部署重新设成 production，或从那次提交再 `-- --prod` 发一遍。同一天的预览：`https://ringring-app--2efa5776q3.expo.app`（到 481b9f9：D-282～D-284，她的语音识别走 ElevenLabs）；同一天更早的 `https://ringring-app--y994flxo9z.expo.app`（到 c283da7：D-278～D-281，带她的麦克风与电话）；再早的一份 `https://ringring-app--q02akwy9ns.expo.app`（到 51fbd31，没有麦克风）还开着；正式地址 `ringring-app.expo.app` 还没换。
- **清单的 `id` 不要改**（`public/manifest.json`）：改了，已经加到主屏幕的人会被当成另一个 App。`public/sw.js` 里的缓存名同理——改名 = 所有人本机存的照片、立绘、语音都找不到。
- **真机要看的**（模拟不出来）：iPhone Safari 里键盘升起时输入栏是否贴着键盘；加到主屏幕后是否全屏、状态栏与底部横条的留白；主屏幕那一份和 Safari 里的存档是分开的（在哪边登录的就在哪边）。
