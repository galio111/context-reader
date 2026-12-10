# Context Reader Agent Guide

## 个人数据站 · 2026-12-05

当前首页是站主私人目录，英文工作区移至 /english。访问范围、Dots、睡眠和跨电脑部署以[个人站交接](docs/personal-workspace.md)为准。日记按月/日组织。每次新增专区或有正文的个人记录类型，同一改动应在 `lib/personalSections.ts` 与 `/dots` 接入可发现的只读入口和分页正文，并验证现有授权的 Dot 可读与匿名拒绝。沿用已有授权，睡眠与健康的单独开关继续控制对应数据。下方公共产品说明保留为历史与功能参考。

## Project

### Current priority: personal use (2026-10-23)

目前网站只有站主本人使用，短期内只服务其开发者账号，目标是帮助本人阅读、科研、学习和自我提升。以该账号的真实使用体验为第一优先级，充分利用现有资源优化加载、刷新、滚动、缩放、划词和翻译的速度与连续性；不要为假设中的其他用户、多租户规模或未来并发牺牲当前体验，也不要仅为这些假设增加限流、等待、保守缓存或不必要的架构复杂度。性能优化须用本人实际文档和操作验证，不以构建成功代替体验验收。仍须保留账号认证、私人文档保护、学习记录完整性、备份与可恢复性；单人使用不代表允许丢数据或无界资源消耗。直到站主明确改变方向为止，本条优先于旧的公共产品或规模化假设。

2026-10-24 站主进一步明确：不新增云服务费用，不要求完全达到 WPS，只要求实际阅读流畅可用。优先利用现有服务器减少首屏等待，提前准备接下来阅读的页面，保持滚动、缩放和划词连续；不要把带宽限制当作停止软件优化的理由。PDF 阅读的性能验收以实际可用性为准：连续滚动不白屏、缩放立即保留可见画面、重复打开复用本地数据、划词准确且不拖慢阅读。必须使用真实论文和 Edge 等实际浏览器验证首屏、连续滚动、连续缩放、重复打开与选词；不能用构建、接口成功或单次截图替代流畅度验收。首次跨设备下载单独计时；未达到上述标准不得宣称性能优化完成。出现影响已有论文阅读的回退时，先恢复已验证的可读版本，再在隔离环境修复。


Context Reader is a Next.js 15 / React 19 reading tool for Chinese-speaking learners reading real English articles. Reading flow is primary; lookup, translation, vocabulary, recommendations, accounts and native vocabulary study support it. Historical Anki records remain compatibility data.

Primary production is `https://context-reader.com` on the mainland-China stack. The legacy Vercel alias `https://context-reader-ten.vercel.app` only redirects reads to the canonical homepage and refuses writes. The managed Supabase project is a historical reference. The canonical homepage is the bare domain root; legacy `/home-v2` links permanently redirect to `/` while preserving their query string.

Production account, Auth, sync, REST and Storage traffic must use the Docker-internal `http://supabase-api:8000` gateway. The `SUPABASE_*` variable names remain compatibility names for the self-hosted adapters; they do not authorize Supabase Cloud as a production backend. A production container with any external `SUPABASE_URL` must refuse to start, and `/api/connectivity` must report `backendMode: "mainland_internal"`. Never rebuild `app` from the legacy mutable `/opt/context-reader/ops/mainland` directory; use the accepted release under `/opt/context-reader-current` or the stable versioned release entrypoint.

The public beta uses an unverified mainland-China phone identifier, nickname and password of 8–72 non-space printable ASCII characters containing at least one letter and one digit; existing six-digit numeric passwords remain login-compatible until voluntarily changed. It sends no SMS and offers no self-service password recovery without verified ownership. The internal synthetic email is never user-visible. Email OTP remains legacy/future code and is not launch-ready until custom SMTP and a `{{ .Token }}` template are configured.

## Commands And Release

Chrome 扩展相关改动还要运行 `npm.cmd run build:extension`（更新网站下载 ZIP）和 `npm.cmd run test:extension`。扩展入口为 `/browser-extension`，保存目标由网站已验证登录选择，不能把网站切号自动应用到扩展。保留稳定的 `chrome-extension/identity.json` 公钥身份、按连接隔离的缓存/请求、封闭 Shadow DOM 与随机 nonce 的 iframe 授权。不要将 Supabase 会话或服务密钥放入扩展。首次发布须应用 `ops/mainland/extension-connections.sql`；详细边界见 `docs/browser-extension.md`。

Chrome 扩展 1.1：不完整选区先按原文补齐两端单词（包括跨 inline 节点的单词），同步扩展高亮，再按补齐后的词数分流。1–3 个词继续解释，至少 4 个英文词只翻译所选内容；周边句子只能作为上下文，不能扩大翻译目标。句译可主动收藏到连接账号的「好句」，新收藏仅进入好句列表，保留此前已加入背诵的句子及其学习进度。已有句子卡正面是中文译文，背面是所选原文。已学、熟悉和待巩固按 FSRS 最近作答时间倒序，其余词表按收藏时间倒序。守住按原文摘要识别好句的同步迁移。弹窗不展示保存账号。固定图钉保留本页窗口位置并在新查询时替换结果 iframe，不能仅修改 hash 而停留旧结果；未固定时任何外部点击（含空白）立即关闭，迟到响应不得重开。版本统一取 `chrome-extension/release.json`，更新 ZIP 时保留扩展身份和已有设置。

```powershell
npm install
npm run dev
npm.cmd run test:architecture
npm.cmd run build
```

Pure documentation changes require no build or deployment. For user-visible code, run the production build, deploy through the versioned `ops/mainland/` workflow, and verify the public site plus affected account, sync, Admin, health, backup and rollback paths. Routine cutover may recreate only `app` and `caddy` with Compose dependencies disabled; never restart PostgreSQL, Auth, REST, Storage or the internal gateway for an app-only release. Do not routinely redeploy Vercel. The root `vercel.json` disables Git-triggered deployments with `git.deploymentEnabled: false`; preserve this on all pushed branches to avoid obsolete full-app builds and failure emails. Bring old task branches up to date before pushing. The separate overseas-fetcher project is not disabled by this root-project policy; manual rollback deployments remain an explicit operation.

Every user-visible production release must preserve the reading core as a hard gate, even when the edited feature is unrelated: run the automated critical suite, then complete live signed-in smoke tests for contextual word explanation including sentence translation, standalone dictionary, and full-article translation. Contextual explanation and standalone dictionary must prove the default `deepseek-flash` route; the forced retryable-provider regression must verify independent Zhipu fallback with one user charge; do not restore Flash/Pro swapping. Build success alone never satisfies this gate.

Changes to Reader models, translation sessions/jobs/cache, vocabulary repositories, learning storage or account preparation must also pass `npm run test:architecture`. Preserve the one-way module responsibilities documented in `docs/architecture-refactor/implementation.md`; do not relax dependency guards just to permit a cross-layer shortcut. Add regression coverage for changed interactions, especially mounted login, account switching, delayed results, forced regeneration and storage migration. GitHub runs architecture/core/provider/release checks and a production build on pushes and pull requests; a workflow pass does not replace live release acceptance.

Production releases are cumulative and single-writer even when development sessions run in parallel. Never package the shared dirty workspace or an independent copy of an older release. Start from the currently accepted production release in a dedicated Git worktree, merge and commit every intended change, then use `ops/mainland/package-release.py` with an explicit reviewed changed-file list. The manifest parent must equal the active production release, `sourceRevision` must be the clean worktree's exact commit, and the archive delta must exactly equal `changedFiles`. Run the stable server entrypoint `/opt/context-reader/bin/deploy-release`; never trust a deploy script supplied only by the candidate archive. Its global lock, parent recheck, internal-backend check and protected contracts must stay enabled. If the parent changed, rebuild from the new accepted release instead of editing the manifest or retrying a stale package.

Every parallel code task must use its own `codex/*` branch and dedicated worktree; use `scripts/new-task-worktree.ps1` rather than editing the shared dirty root. Task-worktree retention has a warning target of 8 and a hard cap of 12. Before creating a task, the helper removes ordinary clean merged worktrees older than 24 hours; when 12 task directories exist, it may also remove the oldest clean unmerged worktree directories older than 24 hours until 8 remain, while preserving their local branches and commits. It still refuses creation when C: has less than 20 GB free or when recent, dirty, locked, current, detached, or orphan directories prevent safe convergence below 12. Commit the task before handoff. Remove its worktree promptly after handoff; run `scripts/cleanup-task-worktrees.ps1` for an audit, add `-Apply` for merged cleanup, or use `-IncludeUnmerged -TargetCount 8 -Apply` only for the same branch-preserving retention cleanup. Never delete the caller's current worktree or any dirty, locked, recent, detached, or orphan directory. Do not copy an entire task worktree over another task or production integration tree; merge or cherry-pick its commit so overlapping edits produce an explicit Git conflict. Documentation-only inspection may remain in the shared root only when it cannot overwrite another task's files.

Do not say a release is live because code was edited, committed, built, uploaded or accepted by a candidate container. “Production deployed” requires the public `/api/connectivity` response to report the exact new `releaseId`, `parentReleaseId` and `backendMode: "mainland_internal"`, plus the affected public regression checks. Record the accepted release id, parent id, source commit and evidence in final-state docs and `docs/product-journey.md`. Full invariants and recovery steps live in `docs/release-governance.md`.

After each completed and validated change, automatically commit and push its reviewed `codex/*` branch, then integrate the cumulative accepted production source and reconciled documentation into GitHub default `main`. A task-branch push alone does not complete GitHub synchronization. Fetch `origin/main`, merge without discarding either history, and use a normal non-force push; if main advanced, re-integrate and verify. Confirm the remote main SHA equals the reviewed integration commit with `git ls-remote`, and report that SHA. Never include credentials, logs, caches, archives, worktrees or unrelated dirty-root edits. Source synchronization is not production deployment.

## Product Boundaries

- The explicit 2026-10-10 decision retires website Anki controls, setup help and local connection checks. Preserve historical fields, imported-word exclusions and migration data; never reintroduce the UI from older docs. Personal UI judgments and concrete accepted/rejected patterns live in `docs/study-refinement-20261010.md` and the local Design Lab `DESIGN.md`.

- Keep article text visually primary in `ReaderView`. The homepage may be expressive, but article entry must remain immediate and the site must not become a generic AI landing page, game or social feed.
- Article editing stays directly in the reading canvas. Read and edit modes share typography and layout; never replace the article with a textarea or controlled per-keystroke editor. Preserve explicit blank paragraphs. Images remain read-only blocks that may be deleted whole.
- Undo/redo is reading-session history that survives saves until returning home; it is not browser `execCommand` history.
- Mobile vertical movement is reading scroll. Phrase selection requires deliberate horizontal movement or long press.
- Full-article translation starts only after the user clicks inside its sidebar. Opening or switching tools must not auto-start or cancel it. The visible contract is progressive block-by-block output, while the provider may receive bounded multi-block batches with full-article context serialized once. Parse complete JSON object boundaries across stream chunks without depending on physical newlines. The provider may put the Chinese value under `translation` or under the exact requested block-type key; accept only those two id-aligned forms, retain completed blocks, reuse unchanged caches and make force-regenerate non-destructive. Zero completed blocks must never be described as preserved progress. Candidate publication automatically reuses a complete current-body cache when one exists; candidates expose no translation-entry or paste UI.
- PDF word lookup must resolve the complete sentence around the native selected occurrence, including ordinary/double line spacing, first-line indentation and figure references. Use native PDF text-item advances/baselines for mixed-font context, and test original-file caches as well as disposable reading pages. Verify both sentence ends in the real PDF, submitted model input and visible Chinese; a current-line fragment is not an accepted sentence fix.
- Structured and streaming word lookup must share full target-sentence preparation. Never crop the target to a field/token budget or replace it with an earlier matching word; shorten background first. Preserve the complete-context cache marker, and do not replay/prepublish legacy long-sentence results generated by the old 500-character crop.
- Streamed explanation/dictionary fields are the visible authority. Merge them into the durable result so progressive, completed and replayed layouts remain the same.
- Article summaries are first-save metadata. Save the article immediately, generate only when no valid summary exists, and then disable the saved action as `已保存`; do not expose or reintroduce summary regeneration.
- Regenerating a saved vocabulary item preserves its id, creation time and Anki record. Vocabulary virtualization uses measured content heights; do not restore fixed oversized rows.
- Anki cloze hints use only durable `contextMeaning`. Pronunciation is click-to-play, and note import continues if deck autoplay configuration cannot be written.
- User-visible failures distinguish unsupported input, connectivity, account/quota and site/provider faults. Never expose raw transport messages such as `Failed to fetch`.
- Long readers keep distant blocks as plain text and hydrate lookup tokens only near the viewport; blocks leaving that window dehydrate again. Never mount or retain the whole article's interactive token tree for lookup or source jumps.
- A mobile Reader bottom sheet owns every wheel/touch gesture that begins inside it, including empty sheets and scroll edges; the exposed article above the sheet remains ordinary document-scroll territory.

## Account, Data And Security

- Guests receive separate Shanghai-day pools: 10 article word/phrase lookups, 5 standalone dictionary lookups, 2 pasted-text imports and 2 URL imports. Cache hits, failed work and timely cancellations do not consume these pools. Save, vocabulary/Anki, private translation and summary require login; admin-prepublished caches remain public. All four guest allowances are server-configurable in Admin.
- Admin-issued invitation codes are random, unique and single-use. Each grants Basic, Plus or Max for a configured number of days beginning at redemption, may have a separate redemption deadline, and binds atomically to the signed-in account. Active invitation grants do not stack; after expiry the account resolves to Free and may redeem another code. Store only a hash and a non-secret hint after the one-time plaintext display.
- Cloud sync is authoritative after login but must preserve local data. Keep protocol-2 snapshot bootstrap, opaque `(updated_at, kind, object_key)` cursor, version/hash manifest, compare-and-swap merges, article deduplication/tombstones and isolated recovery only for genuinely ambiguous vocabulary conflicts. Never clear unrelated `localStorage` data.
- A failed live session check enters explicit limited offline mode, not guest/logout state. A local identity snapshot may reopen only that account's browser-local articles, vocabulary, reading state and caches; it never restores Admin, plan, quota or server authorization.
- Only a server-verified active `admin` entitlement may expose the normal Admin entry or authorize `/api/admin/*`. The legacy password session is recovery-only. The browser receives no Supabase key.
- Preserve bounded bodies, cost-aware throttling/concurrency, same-origin admin mutations, pinned-DNS remote fetches, private-network blocking, generic client errors, RLS and browser-role revocations. The in-process limiter is defense in depth; larger traffic also needs a platform/distributed limit or provider spending cap.
- Personal reading must not be limited by middleware HTTP counts: one lookup legitimately starts stream and JSON requests, while translation, cache, session and background Study traffic add more. Keep the exact reading method/path allowance in `lib/requestSecurity.ts`, route-level identity/usage/billing and AI concurrency; do not restore the old 20/minute or shared 500/day reading limits. Study reconciliation has a separate bounded bucket. Repeated focus/visibility events must coalesce, background refreshes must honor Retry-After and hidden panels must stop revision polling while durable pending answers continue to drain.
- Detailed site/provider/config/client-processing faults are stored privately and visible only in server-authorized Admin. Network and input failures are not developer bugs. Email alerts are optional and never replace durable storage.
- `consume_usage` is shared by article lookup, standalone dictionary, summary, translation and later quota metrics. Any migration that replaces it must restore a real backup into an isolated database and run `verify-usage-contracts.sql` across every configured metric before touching production; testing only the newly added feature is insufficient.

## Recommendations And Admin

- Public recommendations are server-rendered by `app/page.tsx`. Changes to article data, caches, import or schema must be checked against Admin publishing, preload storage and public replay.
- New recommendations enter one `/admin` candidate workflow from saved article, pasted text, URL or reviewed RSS/Atom discovery. URL intake and crawling reuse `/api/import-url` and the shared article-boundary sanitizer. The explicitly enabled automatic editorial mode may publish only after full-text/image review, content-version checks and diversity gates; ordinary and single-source manual crawling remains candidate-only. See docs/automated-editorial.md.
- Candidate and published rows open the real `ReaderView`; body edits write back to that row, while title/summary/cover metadata stay in Admin. Publishing requires a reviewed cover.
- Published homepage-placement toggles persist immediately and rollback visibly on failure; candidate toggles remain draft until publication. Recommendation and category featured choices stay singletons. Do not restore a separate placement save button.
- The Admin recommendation pool is an authoritative whitelist: excluded published articles never return through whole-inventory fallback. Keep the three post-feature desktop rows free of image-less cards; defer and interleave those cards only in the expanded library, with Admin-only cover-status markers.
- Admin and Reader publication dates use the source article's `publishedTime`; never present crawl/storage `createdAt` as the publication date.
- A published article exposes one direct `上传全文翻译` action that reports none/already uploaded/success from the current complete cache. Do not restore paste, block-mapping, preview-confirmation, or candidate translation-entry UI.
- Remote candidate covers must be fetched through the pinned-DNS safe path, converted to bounded content-addressed WebP and stored in the active `public-article-covers` bucket before publication. Published failures show a calm source-labelled fallback, never browser broken-image UI.
- A genuinely text-only publication remains a text edition. If a published row already has a reviewed cover but its body has no image because duplicate-image cleanup removed the only body image, restore that same cover as the leading media block with the idempotent backfill and verification scripts; never invent a different image.
- Automatic editorial publications still require at least one stored body image. The user supplied a screenshot of gray cover placeholders while quickly scrolling the homepage featured-article grid and also reported Reader image delays. Keep both experiences open until rapid cold-cache desktop/mobile visual tests and user acceptance; storage URLs and build output do not prove timely display.
- Feedback and up to three validated private images live in the private feedback bucket. Only Admin can list, view, update or delete them; deletion also removes attachments.
- Exact crawler, feedback, error, classification, storage and schema behavior belongs in `docs/architecture.md` and `docs/integration-guide.md`, not duplicated here.

## OCR Boundary

- OCR is not a current user-facing feature. Keep all shipped pages, Menu previews, guide, quota copy and offline messages free of OCR entries or promises.
- Legacy routes and stored image metadata remain for compatibility. `ArticleInput` and `ReaderView` keep their OCR gates disabled, including automatic OCR for URL-imported images.
- The image viewer may still use stored layout words, cursor-anchored zoom and `/api/download-image`.

## Homepage Boundary

- `/` is the only canonical homepage and receives server-rendered public articles. `/home-v2` is compatibility-only and must redirect to `/`. `HomeClient` owns every real transition into `ReaderView`. Do not create `/home-lab` or a disconnected fake homepage.
- `HomeClient` renders `HomeRedesign`; `BookHome` and `CurvedPageTurn` remain legacy source, not the live homepage or a protected motion system.
- Current guest flow is Ballpit brand cover, recording-led feature showcase, real recommendations, import and feedback; members enter the reading workbench. Page turns are superseded. Lusion fidelity and repeated-use visual acceptance remain separate gates.
- Continue redesign work on the real root homepage in a branch and connect each visual slice to real SSR recommendations, HomeClient callbacks, Menu/account surfaces and `ReaderView` from the first iteration. Do not finish UI first and synchronize functionality later.
- Homepage layout, Menu presentation and visual hierarchy may be redesigned, but existing capabilities cannot disappear by implication. Any removal requires an explicit functional decision.
- Suppress native blue selection only through scoped/shared selection rules while restoring normal selection in inputs, textareas, editable fields and the translation panel. Never apply site-wide `user-select: none`.
- Homepage standalone dictionary is a fixed docked work surface, not a draggable/resizable floating window and not a position restored from browser storage. Mobile uses a bottom-docked sheet with an independently scrolling result.
- Full current/target status and the implementation workflow live in `docs/home-v2-implementation-contract.md`.

## Motion And UI Verification

- **User-protected image-layer invariant (2026-09-23):** Existing image visuals, original high-definition clarity, entry/exit/re-entry animation, hover 3D strength and timing, and image-to-reader transitions are non-negotiable. Performance work must preserve them together. Never weaken, disable, replace or permanently lower image quality to improve metrics. Only a later explicit user request may change this invariant. Check the actual rendered image layer, not just event handlers, flags, CSS presence or successful builds.

### Day And Night Theme Contract

- Every user-visible UI change must design and implement its day and night colors in the same change. A new surface, card, control, overlay, empty state or interaction state is incomplete if only its daytime colors exist.
- Use semantic component hooks or explicit state attributes for night styling. Do not infer active, selected, loading, error or regenerate states from utility-class substrings; later UI refactors may change those classes without updating the theme.
- Foreground and background colors must change as a pair. Cover default, hover, focus-visible, active, selected, disabled, loading, warning, error and placeholder states, including surfaces embedded inside Menu previews as well as their standalone page form.
- Validate both themes on desktop and at 390×844 mobile after every UI change. Normal text and placeholders must reach at least 4.5:1 contrast; large text and non-text controls must reach at least 3:1. Browser screenshots or computed contrast evidence must include every changed surface before release.
- Keep the shared night ramp in `app/globals.css` and the final-state contract in `docs/architecture.md` current when a new palette role or independently themed CSS-module surface is introduced.

- For a complex effect, accept a URL, 5–15 second recording, screenshots or public source as the specification. Before coding, summarize the start/end state, trigger, layers, timing, uncertain technology and smallest reviewable slice.
- Technical correctness, visual fidelity and repeated-use product experience are separate gates. Build success, HTTP 200, correct state transitions or one implementation-side browser pass do not prove reference fidelity or product suitability.
- Compare actual browser keyframes at start, 25%, 50%, 75% and end when possible. If the browser/reference cannot be inspected, mark visual verification incomplete. Static bundle inference is not observed behavior.
- Self-inspect desktop, mobile, keyboard, reduced-motion, console and repeat flows, but treat the user's visual acceptance as the final gate. Only user-confirmed complex motion may become protected behavior.
- Every recommendation image card, including the featured card and the last card revealed before “显示更多”, must receive the same entry animation. Paint the reset keyframe before observation so already-visible cards do not skip it.
- Treat existing visible behavior as a release constraint during performance work. Before editing a homepage/Reader loading, image, virtualization or scroll path, record the affected entry, exit, hover, category-switch, article-open and return behaviors; verify each after the change. Faster loading does not authorize disabling an existing motion or interaction, including the expanded recommendation library.
- Cover previews are temporary loading aids, never permanent replacements for the original high-resolution covers. Nearby and pointer-entered cards must load the original stored image; preview and full image must share the existing pointer transform and reduced-motion behavior. Verify the rendered image layer actually moves, not only that a motion flag or CSS variable exists. Preserve image sharpness alongside entry/exit motion and loading performance.
- Featured, ordinary and expanded-library recommendation covers must enter from a clear 0.90 scale, reset when they leave the viewport and replay on entry from either scroll direction. Keep the bounded per-card delay, category-switch transition, pointer response when enabled, article-opening transition and return-to-card position. Optimize network requests, observers and decoding around those behaviors instead of suppressing them. An explicit later user decision is required to remove one.
- A motion or performance release needs a focused regression check for each behavior it could affect and a real desktop/mobile browser check when the browser is available. If browser access fails, record visual acceptance as open and never claim that build success, HTTP status or static assertions prove the effect looks right. Do not close the user-visible issue until the user confirms it.
- Every visible mobile action must provide at least a 44px coarse-pointer target and remain above any drag-handle hit layer. Across every viewport, a visually present control whose center hit lands on a decorative, media or handle layer is a blocking defect; verify the actual hit target, not only its CSS dimensions.
- Long-article source jumps must not synchronously fuzzy-scan every saved article during render, wake all preceding lazy images, or push metadata back through the entire Reader after alignment. Cache/index matching, yield between fallback articles, keep real block heights, and persist the aligned reading-state without rerendering the long token tree.

## Documentation Discipline

- `docs/home-redesign-current-decisions.md`: canonical current decision register for the pending homepage redesign. Read it before any homepage questionnaire, design or implementation work; a later explicit correction overrides older questionnaire or journey text.
- `docs/home-redesign-interview-archive.md`: structured interview choices and material user supplements. Archive a completed round here before replacing the live questionnaire with the next round.
- `PRODUCT.md`: durable product principles and current design direction.
- `README.md`: concise setup, feature, route and deployment overview.
- `docs/architecture.md`: internal flows and implementation invariants.
- `docs/integration-guide.md`: API, environment, Supabase-compatible backend, OCR and Anki integration.
- `docs/home-v2-implementation-contract.md`: current homepage status, accepted redesign and UI verification contract.
- `docs/fixed-issues.md`: regression history. Read the matching entry before fixing a returning symptom, then record the verified reproduction, current fix and remaining gaps there.
- `docs/product-journey.md`: chronological product history. Append every completed UI, function, infrastructure or major decision milestone with status, reason, validation and evidence.
- `docs/gpt-brief.md`: compact portable context for conversations that cannot read the repository.
- `docs/account-usage-plan.md` and its SQL: account gating, quotas and sync.
- `docs/mainland-deployment-and-migration-plan.md`: production topology, migration, backup and rollback.

After every completed task, update the affected fix records, current status and validation limits, and append a concise durable memory note under the configured memory extension directory. Never claim local or candidate work is deployed. When behavior changes, update final-state documents in place instead of appending history to them. Put chronology only in `docs/product-journey.md`. Always distinguish shipped behavior, accepted-but-pending direction and rejected/superseded ideas.

For homepage redesign continuity, update the current decision register, interview archive, implementation contract, GPT brief and product journey in the same discussion round. Historical text is evidence, not authority; never recover an older decision merely because keyword search finds it first.


Chrome 扩展 1.2 联网问答：用户于 2026-11-15 明确授权 DeepSeek Search 费用，复用服务端 DEEPSEEK_API_KEY，EXTENSION_WEB_SEARCH_ENABLED=false 可关闭。仅认证扩展作用域启用通用搜索；不能信任客户端 webSearch 标记。搜索只发送规划后的公共关键词，回答携带真实来源，语法问题可跳过，检索失败须明示。单词、词典和句译后都保留问答，连续追问按当前弹窗/连接隔离；切号清理问答，不能重现旧账号内容。
