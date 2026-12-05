# Context Reader

## 个人数据站 · 2026-12-05

当前首页是站主私人目录，英文工作区移至 /english。访问范围、Dots、睡眠和跨电脑部署以[个人站交接](docs/personal-workspace.md)为准。下方公共产品说明保留为历史与功能参考。

Chrome 网页划词助手：在网站 Menu 选择“浏览器扩展”，或打开 `/browser-extension`，下载扩展并设置生词保存账号。浮窗的大小、背景透明度和颜色可调。选中至少 4 个英文词可获得句译，并可点「收藏到好句」。收藏后自动进入网站背诵，卡片正面显示中文，背面显示原文。「已学」「熟悉」「待巩固」按最近学习时间排序，其余词表按收藏时间排序。安装与开发说明见 [Chrome 扩展说明](docs/browser-extension.md)。


## 站内背单词（已生产，2026-10-06）

原生 FSRS-6 学习面板已部署，可从 `/study`、登录工作台、Menu 和生词本进入。支持本机背词记录、联网后台同步、可选新词穿插、原文往返、学习奖励及主动生成阅读画像。部署需增量执行 `docs/study-migration.sql` 与 `docs/study-flexible-rewards-migration.sql`，以及 `docs/study-evidence-v2-migration.sql`、`docs/study-learning-v3-migration.sql`、`docs/study-import-batches-migration.sql` 和 `docs/study-offline-v1-migration.sql`；历史 Anki 字段保留，用户入口退休。规则与限制见[背单词说明](docs/vocabulary-study.md)，当前上线检查见[发布证据](docs/study-order-offline-20261014.md)。

Unified points and one-time monthly/annual plans are available at `/pricing`; Admin → 付费管理 controls prices and points. WeChat Native checkout stays disabled until merchant setup. See [billing rules](docs/account-usage-plan.md), [WeChat onboarding](docs/wechat-pay-setup.md) and [release evidence](docs/unified-billing-release.md).

四六级阅读支持自测原文与题目四色下划线、提交后只读划记定位与查词，以及练习/自测分别保存的同题型浏览顺序与当前位置。自测暂停时原文和题目保持可见。生产身份、验证与开放项见 [发布治理](docs/release-governance.md) 和 [产品历程](docs/product-journey.md)。

Context Reader is a Next.js reading tool for importing real English articles and understanding them with Chinese context-aware explanations, full-article translation, vocabulary capture and native spaced repetition.

- Production: `https://context-reader.com`
- Primary route: `/`; legacy `/home-v2` links permanently redirect to the root and preserve query parameters
- Rollback/reference app: `https://context-reader-ten.vercel.app`
- Overseas fetch-only service: `https://fetch.context-reader.com/api/fetch` (server-to-server only; no product UI or data)
- Stack: Next.js 15, React 19, TypeScript, DeepSeek, local-first browser data and a mainland self-hosted Supabase-compatible PostgreSQL/Auth/REST/Storage backend
- Production data boundary: all account, sync, recommendation and object-storage traffic stays inside the mainland Docker network; Supabase Cloud is a frozen rollback copy only and is never a live request target
- URL/feed egress boundary: mainland direct fetch remains first; only bounded public HTML/feed/robots reads may fall back to the isolated authenticated Vercel fetcher

The reader is the product center. Article text remains visually primary while lookup, translation, vocabulary, saving, recommendations and account tools support the reading flow.

Candidate discovery is controlled per website in Admin: daily targets, source verification, readable-image/content gates and quick rejection feedback. The editorial workbench shuffles older published selections across every homepage category while preserving today's selections at the front. Current source evidence and rollout limits are documented in [Candidate discovery controls](docs/candidate-discovery-controls.md).

GitHub default `main` carries the cumulative accepted source and reconciled documents. After validated work, both the task branch and default branch must be pushed and their remote commit verified; a branch-only push is incomplete. The live release identity and evidence are recorded in [release governance](docs/release-governance.md).

The complete current-function and UI compatibility inventory is in [the architecture refactor contract](docs/architecture-refactor/functional-contract.md). Module boundaries, measurements and release status are in [the implementation record](docs/architecture-refactor/implementation.md), with a separate [independent audit](docs/architecture-refactor/independent-audit.md).

## Current Product State

### Reading

- Paste English text or import a public article URL.
- Preserve headings, paragraphs, lists, quotes, meaningful images and supported inline annotations while filtering navigation, related stories, author cards, media controls, credits, comments and other site chrome.
- Enter Reader as soon as text extraction succeeds; meaningful images keep stable reserved space while they are localized in the background, and a failed image never fails the text import.
- Click a word or deliberately select a phrase to receive a context-aware Chinese explanation.
- Run a standalone Chinese↔English dictionary for short inputs.
- Open the homepage dictionary as a draggable, resizable desktop window or a bottom-docked mobile sheet; results scroll independently and desktop geometry is not persisted across sessions.
- Start full-article translation from the reader sidebar; one upstream stream normally carries the article while completed blocks still appear and persist paragraph by paragraph.
- Edit article text directly in the reading canvas with session-level undo/redo. Imported images remain read-only blocks that can be removed whole.
- Enlarge imported images, zoom around the pointer, use stored layout-word overlays and download validated remote images.

### Learning Data

- Save articles and vocabulary locally, then synchronize versioned objects after login.
- On desktop, use 本篇记录 below the reading shortcuts to add private notes to a text, URL, PDF or Word article. Saving the first note on an unsaved text article also adds the article to 我的文章. Notes reopen with the source and synchronize with the account.
- 背单词 includes 单独查词 in the navigation. Hover over 今日学习进度 to reveal the three counters and open 复习安排详情, or activate the control from a keyboard or touch screen.
- Preserve source sentence, contextual meaning, phonetics, study state and historical import identity.
- Export vocabulary as CSV or study it with the native FSRS scheduler.
- Use identical cloud-generated US/UK pronunciation audio across website surfaces.
- Merge duplicate/recovery article records into one logical article and keep saved articles ordered by latest open time.

### Accounts And Offline

- Account and usage supports up to three saved logins in this browser, explicit switching and inactive-session removal. See [behavior and verification limits](docs/multi-account-switching.md).

- Public beta registration uses nickname + mainland-China phone identifier + a password of 8–72 non-space printable ASCII characters containing at least one letter and one digit; existing six-digit numeric passwords remain login-compatible until voluntarily changed. No SMS or phone-ownership verification is provided.
- Guest trials use separate Shanghai-day pools: 10 article lookups, 5 standalone dictionary lookups, 2 pasted-text imports and 2 URL imports. Cache hits, failures and timely cancellations do not consume them; Admin can change all four allowances.
- Registered plans expose separate Shanghai-month summary and full-translation allowances. A new full-translation job costs one action regardless of paragraph count; replay is free, regeneration costs another. A curated prepublished translation costs one action on the member's first click but creates no DeepSeek execution.
- Saving generates a summary only when that article has no valid one. A curated public article reuses its reviewed Chinese summary without a DeepSeek call while still consuming one plan summary action; once saved, the action becomes `已保存` and there is no second summary-generation control.
- Admin can generate a unique single-use Basic, Plus, or Max invitation code with a redemption deadline, post-redemption duration and private note. A signed-in user redeems it from Menu; the account then shows the granted limits and expiry, returns to Free at expiry, and can redeem a new code.
- Registration collects only nickname, phone identifier and password. Publication personalization owns level/interests; legacy demographic fields are not a new registration step.
- Learning data uses IndexedDB with verified legacy migration and recoverable writes. Login opens the account before background restoration; protocol-2 sync restores learning records before caches, resumes interrupted pages and verifies article/vocabulary content. Only acknowledged explanation caches have an automatic eviction budget.
- Offline mode reopens only the last verified account's browser-local articles, vocabulary and caches. It never restores Admin, plan, quota or server authorization.
- Online payment is not connected. Commercial labels remain behind their build-time flag; actual usage balances and reset times are visible to every signed-in account.

### Recommendations And Admin

- `/` receives recommendation summaries during server rendering; article bodies load only on intent/open.
- The homepage external-publication header includes a persistent personalization control for guests and members. Guests reach a bottom “登录查看更多” action without losing the following homepage sections; signed-in users may expand the remaining library in place with category and search. The redundant difficulty selector has been removed.
- `/admin` accepts saved, pasted, URL-imported and crawler-discovered candidates. Its daily editorial workbench combines the real Reader, autosaved metadata, previous/next navigation, expandable candidate/published drawers and one-step URL intake. On desktop the inspector stays left while lookup, vocabulary, saved articles and queue controls stay right; on mobile the top row is `返回后台 / 文章设置 / 精选 / 候选 / Menu`, and each queue opens as a top-down list. The crawler uses reviewed RSS/Atom sources, requires more than 400 English words plus a usable image for every automatic candidate, records the source publication time when available, and keeps manual single-source intake as candidates. The opt-in [automatic editorial pipeline](docs/automated-editorial.md) reviews full text and actual images before publishing, requiring at least 14 per category per Shanghai day with no category or total publication ceiling. Hourly feed collection preserves links in a durable queue; technical failures remain retryable or visible for inspection instead of becoming quality rejections. Daily review keeps its cost, time and attempt bounds.
- Selecting a candidate publishes it and applies three independent editorial choices: topic-column featured, recommendation-pool membership and recommendation featured. The recommendation pool is an authoritative Admin whitelist: an unchecked article never returns through a whole-inventory fallback. The collapsed window targets one featured card plus three complete rows; text-only cards never fill those three rows and are woven later through the expanded library. Rejected candidates remain undoable records and are excluded from rediscovery.
- Candidate and published articles open in the real `ReaderView`, including lookup, translation, saving and in-place body editing.
- Candidate media is localized to first-party WebP during intake. If a remote image cannot be stored it is omitted instead of hotlinked; genuinely no-image articles remain publishable and use an intentional text-edition card.
- If a published article already has a reviewed cover but duplicate cleanup left its body with no image, the same cover is restored as its leading article media by an idempotent, backup-verified maintenance script.
- Server-authorized Admin also manages accounts, separate summary/translation quotas, DAU/WAU/30-day MAU, per-user article usage, invitation codes, password resets, private feedback and detailed product/site error records. A published article can directly upload its complete current-body translation when one exists; candidates reuse a complete cache automatically on publication and have no separate translation-entry flow.

### OCR

OCR routes and compatibility data remain in the repository, but OCR is not a current user-facing feature. No shipped page exposes image upload, and URL-imported article images do not trigger automatic OCR.

## Homepage Design Status

Mainland production runs the connected `HomeRedesign` review baseline: it keeps Ballpit as the brand surface, removes page turns, and connects SSR recommendations, personalization, import, Menu, Reader, account state and Admin curation. Complex motion, Chinese copy and several return paths are still explicitly unaccepted; see the implementation audit before describing the redesign as complete.

Do not create a separate `/home-lab` or a static mock homepage. Iterate on the real root homepage. Read `docs/home-redesign-current-decisions.md` first for the latest accepted choices, then `docs/home-v2-implementation-contract.md` for detailed current/target status and the three-part technical, visual and product-experience acceptance process.

## Setup

```powershell
npm install
Copy-Item .env.local.example .env.local
npm run dev
```

Open the URL printed by Next.js, normally `http://localhost:3000`.

The complete environment reference lives in `.env.local.example` and `docs/integration-guide.md`. Important groups are:

```env
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-v4-pro
ZHIPU_FALLBACK_MODEL=glm-4.5-air
ZHIPU_FALLBACK_ENABLED=true
AI_PRIMARY_WAIT_MS=6000
DEEPSEEK_LOOKUP_MODEL=deepseek-flash
DEEPSEEK_TRANSLATION_MODEL=

SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
ACCOUNT_COOKIE_SECRET=
ADMIN_PASSWORD=
ADMIN_SESSION_SECRET=
ADMIN_SESSION_VERSION=1
CRON_SECRET=
OVERSEAS_FETCH_URL=https://fetch.context-reader.com/api/fetch
OVERSEAS_FETCH_TOKEN=

VOLCENGINE_TTS_APP_ID=
VOLCENGINE_TTS_ACCESS_TOKEN=
VOLCENGINE_TTS_CLUSTER=volcano_tts
VOLCENGINE_TTS_ENDPOINT=https://openspeech.bytedance.com/api/v1/tts
VOLCENGINE_TTS_US_VOICE=en_female_amanda_mars_bigtts
VOLCENGINE_TTS_UK_VOICE=en_female_emily_mars_bigtts

OCR_PROVIDER=zhipu
ZHIPU_API_KEY=
ZHIPU_BASE_URL=https://open.bigmodel.cn/api/paas/v4
ZHIPU_OCR_MODEL=glm-4.6v-flash
OPENAI_API_KEY=
OPENAI_OCR_MODEL=gpt-4o-mini
```

Do not commit `.env.local` or any production credential. Apply both `docs/public-articles-supabase.sql` and `docs/account-usage-supabase.sql` for a fresh compatible backend.

### Local Development Identity

On `localhost`/`127.0.0.1`, an ignored `.env.development.local` may use `LOCAL_DEVELOPER_USER_ID`, `LOCAL_DEVELOPER_PHONE` and `LOCAL_DEVELOPER_NICKNAME` to attach `next dev` to one real account through normal sync. This shortcut never runs in production builds or non-loopback requests and never grants Admin without the matching server-side entitlement.

Without usable backend credentials, loopback development falls back to browser-local learning data. That mode supports local reading state but does not grant Admin or cross-device sync.

## Main Routes

| Route | Purpose |
|---|---|
| `/` | Canonical homepage and recommendation entry |
| `/home-v2` | Compatibility redirect to `/`, preserving query parameters |
| `/guide` | New-user reading and native vocabulary guide |
| `/account/usage` | Account status and usage |
| `/admin/ui-studio` | Developer-only real-page design preview, saved drafts and one-click site-wide application; [guide](docs/ui-design-studio.md) |
| `/admin` | Server-authorized recommendations, accounts, feedback and error console |
| `/api/import-url` | Safe, conservative text-first webpage extraction; selected images are localized to bounded first-party WebP assets after Reader opens |
| `/api/explain-word*` | Context explanation, structured and streaming |
| `/api/dictionary*` | Standalone bidirectional dictionary |
| `/api/translate-article` | Batched streaming full-article translation with progressive block events |
| `/api/pronunciation` | Cached cloud pronunciation audio |
| `/api/public-articles*` | Public recommendation summaries/details |
| `/api/auth/*` | Phone/password beta auth and legacy email compatibility |
| `/api/account/*` | Learning-data sync, export and repair |
| `/api/admin/*` | Server-authorized content and operations |

See `docs/integration-guide.md` and `docs/architecture.md` for payloads, security and data-flow details.

## Security Summary

Server routes enforce bounded request bodies, route-aware throttling, AI concurrency limits, same-origin admin writes and generic public errors. Outbound URL/image reads pin verified DNS, block private/reserved networks, recheck redirects and cap streamed bodies. Admin/account cookies are HttpOnly and production-secure. Browser roles have no direct access to server-only or public-content tables.

The in-process limiter is a second line of defense, not a distributed public-traffic control. Before broader promotion, add a mainland platform/distributed rate limit or provider spending cap.

## Documentation

- `AGENTS.md` — concise rules and hard boundaries for coding agents.
- `PRODUCT.md` — durable product purpose and design principles.
- `docs/home-redesign-current-decisions.md` — canonical current homepage redesign decisions and superseded directions.
- `docs/home-redesign-interview-archive.md` — structured user choices and material supplements from completed design rounds.
- `docs/home-v2-implementation-contract.md` — homepage current state, accepted redesign and visual verification contract.
- `docs/product-journey.md` — chronological UI, feature, infrastructure and decision history.
- `docs/architecture.md` — internal flows and invariants.
- `docs/integration-guide.md` — environment, API and external integration guide.
- `docs/gpt-brief.md` — compact portable context when a conversation cannot read the repository.
- `docs/account-usage-plan.md` — auth, quota and sync product rules.
- `docs/mainland-deployment-and-migration-plan.md` — mainland production, backup and rollback boundaries.
- `docs/manual-site-regression-checklist.md` — the owner's weekly, monthly and post-release browser test checklist.

Final-state docs are edited in place. Historical narrative belongs only in `docs/product-journey.md` so normal project context stays lean.

## Build And Deployment

Documentation-only changes need no build or deployment. For user-facing code:

```powershell
npm.cmd run build
```

Then use the cumulative versioned workflow under `ops/mainland/`. Package only a clean dedicated integration worktree with `package-release.py`; its manifest must name the exact active production parent, source commit and reviewed file delta. The stable server deploy guard serializes releases and rejects stale parents, missing protected behavior or undeclared files. A routine release recreates only `app` and `caddy` with `--no-deps`; PostgreSQL, Auth, REST, Storage and the internal gateway stay running. Verify `https://context-reader.com/api/connectivity` reports the exact new release identity, then check the affected product, account sync, Admin, health, backup and rollback gates. Keep the current and direct-parent accepted application images for runtime and rollback; the daily image-prune timer may remove only older Context Reader tags and unused dangling layers. See `docs/release-governance.md`.

## 四六级阅读真题

首页与精选外刊并列的真实阅读题库，复用 ReaderView；支持阅读练习、自测、按卷/题型、正计时/倒计时、进度同步与重做。游客每级预览十二套试卷或十二篇同题型阅读；全新打开默认外刊，Reader 返回恢复原分类。自测可在原文、题干、选项及词库划记，提交后按划记定位查词；分题型数字按练习/自测分别表示历轮看过的不同题组。题库包含来源2013–2026年间有完整阅读题序及答案解析的149套试卷（四级73套、六级76套），材料清单、性能与扩库流程见 [docs/cet-reading.md](docs/cet-reading.md)。生产状态以 [release-governance](docs/release-governance.md) 和产品历程为准。

部分真题现已具备听力实现（62套），音频、提交后原文及缺失清单见 [听力来源与缺项报告](docs/cet-listening-supplement-report.md)；生产发布状态见 [本轮进度](docs/cet-listening-progress.md)，来源水印与页脚清理见 [修复证据](docs/cet-listening-watermark-release.md)。


站内背词接入个人 UI 库：单卡、独立数据/奖励/设置、统一提示弹窗；每日复习默认上限 100，新词无每日目标，短期 Again/Hard 默认 5/10 分钟。每日复习 30 个不同的到期旧词即可打卡，连续里程碑的个人券可手动兑换。详见 [站内学习](docs/vocabulary-study.md)。

划词语境卡支持可选居中拼写与逐段批改；背词/生词本详情原句优先、单列全展开。已发布 `20261014T115435`，见 [验证与边界](docs/study-spelling-20261014.md)。

## Document reading

The import panel supports signed-in text PDF and Word `.docx` uploads (50 MiB, PDF up to 500 pages, extracted text up to 1,000,000 characters). PDFs retain their original canvas plus selectable text layer; Word uses an isolated original-layout renderer. Imports save to My Articles and synchronize private document references. Scans and legacy `.doc` are unsupported. Source files are read-only; translation appears beside the unchanged original. See `docs/document-import-20261022.md`.


### PDF fidelity and translation scope (2026-10-22 correction)

User requires the complete original PDF, including images, figure labels, annotations, font sizes and page layout. The correction renders source pages with selectable text, retries original loading without substituting plain text, and separates fit width from actual 100%. Translation selects academic body content; captions are optional, with Chinese-first reading, source comparison and page navigation. Saved source blocks and historical caches remain unchanged. The supplied paper has 51 body blocks and 6 captions; 127 metadata/reference blocks are excluded from translation, never from original display. The progressive reading baseline was accepted as `20261024T013000` (parent `20261024T005500`, source `3e5101b06c5977e1d6901b87894be406ea08eb5e`). Private native PDF reading copies preserve text/layout and initially reduce eligible large JPEGs, then restore original image detail without replacing the text selection. The source file remains intact. Real gggg cold first frame was 6.462 s; after 20 s reading, pages four/five appeared in 37/32 ms; cached reopen was 1.044 s. No paid service was added. See `docs/document-controls-20261023.md` for limits and evidence; the user now requires practical fluency, not exact WPS parity. The existing gggg article was repaired after actual cloud metadata loss was reproduced. Server sync now protects its original source from older serializers; real-account 11-page rendering, lookup, 51/6 cached translation replay, refresh and mobile-width checks passed. Current evidence: `docs/document-import-20261022.md` (relative to repository root).


Imported PDF/DOCX reading: single-click does not look up; double-click or drag selects whole words. Selections over five words show translation only, and punctuation is ignored. Original pages stay intact. A private account-scoped local original cache avoids re-downloading reopened files; cold opening still depends on network transfer. See [current document acceptance](docs/document-import-20261022.md).

### Document context and research questions

Imported PDF/Word lookup uses the selected occurrence’s actual sentence. Body translation includes unlabelled abstracts and continues past first-page submission dates; captions remain separate. Both lookup and passage translation offer “继续问 AI” for paper-wide scientific questions, with automatic external encyclopedia/chemical/academic reference lookup and per-account/per-document question histories with cloud synchronization and offline backfill. See [current behavior and acceptance](docs/document-context-and-questions.md).
