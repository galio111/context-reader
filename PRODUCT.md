# Product

## 个人数据站 · 2026-12-05

当前首页是站主私人目录，英文工作区移至 /english。访问范围、Dots、睡眠和跨电脑部署以[个人站交接](docs/personal-workspace.md)为准。下方公共产品说明保留为历史与功能参考。

个人 UI 工作台采用“先保存设计方案，再应用到全站”。编辑使用真实页面与隔离学习样例，方案不得改变业务事件、FSRS、收费或账户边界。已接入能力与专用动效留档分开标示，不把技术验证当作用户审美认可。见[工作台](docs/ui-design-studio.md)。


## 站内背单词（已生产，2026-10-06）

站内背单词已上线，阅读 → 保存生词 → 复习 → 返回阅读形成站内闭环。使用 FSRS-6 默认参数，固定先复习再学新词；奖励按实际完成的学习任务结算，后台可调整。入口在登录工作台、Menu 和生词本；Anki 用户入口已退休，历史记录和待迁移词隔离保留。galio 历史迁移已完成，个人参数训练尚未执行，界面仍待用户体验后调整。详见[产品规则](docs/vocabulary-study.md)。

Paid reading support uses one point balance, one-time monthly or discounted annual purchases, and no automatic renewal. Pure reading stays available after exhaustion. Display used/total in Menu → 账号与用量; a 5%-remaining notice lasts about three seconds, links to that Menu and does not keep returning within the same browser session/window/threshold. The pricing dialog preserves the Menu state when closed. [Current billing rules](docs/account-usage-plan.md).

## Register

product

## Users

Context Reader is for Chinese-speaking English learners who read articles from pasted text or imported URLs. They are usually trying to understand real English prose without leaving the reading flow, and they need fast word-level or short-phrase explanations in Chinese.

The primary context is active reading: the user is looking at an article, taps or selects unfamiliar language, reviews the explanation, and saves useful vocabulary for native spaced repetition.

## Product Purpose

Context Reader helps learners read English articles with less interruption. It preserves article structure when importing from URLs, explains selected words or phrases using nearby sentence context, stores learning data locally first, synchronizes it across devices after login, and supports CSV export and native FSRS study.

Success means the reader can move between reading, lookup, vocabulary capture, and review without fighting the interface. The article remains readable, the lookup action feels immediate, saved words keep IPA phonetics when available, mobile scrolling does not accidentally trigger word queries, and login or sync never silently discards local learning data. Routine background synchronization stays silent; explicit manual sync progress and results belong only in the account panel. Critical local-save failures remain visible. Ordinary logout affects only the current browser session. When connectivity is lost, the interface keeps the last server-verified account as an explicitly labeled offline identity, exposes only that account's browser-local articles, vocabulary, and caches, and never treats the offline snapshot as server authorization.

Failure states are part of the reading experience. The product must say whether an action is unsupported, blocked by account/quota rules, waiting on connectivity, or unavailable because Context Reader or an upstream service failed. Raw transport text such as `Failed to fetch` is never user-facing. Offline messages state both what remains usable locally and which actions require reconnection; site faults provide a traceable error id when automatic reporting succeeds.

The mainland application remains the only product and data plane. Public webpage and feed reads try bounded mainland egress first; only a retryable reachability or origin-block failure may use the isolated `context-reader-overseas-fetch` Vercel function. That function is a credentialed, DNS-pinned byte relay with no UI, account, database, Storage, AI, cookies, private content, or article parsing. Vercel must not become a second application runtime or a path for any other capability.

Guests can read immediately and receive a small daily lookup trial. Login is requested only when that trial is exhausted or at a restricted action such as saving, vocabulary/Anki, private translation, or summary. The public-beta login uses an unverified mainland-China phone identifier, nickname, and a password of 8–72 non-space printable ASCII characters containing at least one letter and one digit; existing six-digit numeric passwords remain login-compatible until voluntarily changed. Registration sends no SMS; this is a low-friction temporary identity, not proof that the user owns the phone number. Admin may privately issue a unique single-use invitation code that grants Basic, Plus, or Max for a fixed number of days after redemption; the account shows the granted limits and expiry, returns to Free at expiry, and may then redeem another code. Plans and quotas are configurable product experiments; online payment is not connected.

## Brand Personality

The resource switch starts on curated publications on fresh visits and restores the chosen resource when returning from Reader. Guest CET previews show twelve records per level. The unselected resource label is 6px smaller and lighter. The guest showcase gently contracts and fades before resource titles rise together by at most 28px, beginning around 82% of viewport height and settling by 54%; ordinary reverse scrolling restores both sections. Both resources retain the same guest bridge into personal article import.

Quiet, focused, practical, with one memorable brand surface rather than continuous spectacle.

The reading workspace should remain calm and compact. The homepage may be more expressive, but its first job is to create a quick path into a real article. Expressive motion must earn its repeated-use cost; an effect that is impressive once but delays reading or competes with natural scrolling is not successful product motion.

The curated-publication surface has two deliberate depths. Signed-out visitors see a finite homepage window whose target is one featured article plus three complete three-card rows. The four topic categories may each keep an explicit first featured article; `推荐` is a separately editable, authoritative Admin whitelist with an optional default featured article. An article removed from that pool never silently returns from the full published inventory. Without saved preferences, the optional Admin recommendation feature remains the lead. Once level or interest preferences are saved, the strongest matching article inside the whitelist becomes the actual featured card, so changing preferences visibly changes the recommendation lead. The following three rows never use a text-only card; no-image items move to the expanded library's later, interwoven positions rather than forming one block. Its final action is a direct “登录查看更多” handoff into the existing account surface, while the following homepage sections remain in the document flow. Signed-in returning users reach publications only after their direct workbench; within that final homepage section they first see the same image-safe window, then may reveal the rest of the inventory directly below it. Publication inventory, category placement and recommendation-pool membership remain separate editorial concepts; the Admin default feature is the no-preference fallback rather than an override of an active preference ranking.

Editorial value is not conditional on photography. Candidates with meaningful images localize them into first-party storage before review; images that cannot be safely retained disappear instead of becoming broken browser UI. Strong text-only sources remain eligible for selection and receive an intentionally composed text-edition cover using source and summary, so “no image” reads as an editorial choice rather than a loading failure.

Personalization is a separate reading preference, not another publication category. The external-publication header always exposes it to guests and members; the five familiar reading levels and eight interest themes affect the default `推荐` order and its featured first item inside the Admin whitelist. Explicit topic-category and pool choices remain authoritative. Guest preferences persist in that browser, account preferences synchronize, and signing in mid-journey must not unexpectedly reflow the page the user is currently reading.

The current cover and Ballpit collision field are an accepted brand/IP direction. The old book page-turn and wheel-to-turn system is not. New or signed-out users see a near-full-height brand cover followed by a recording-led feature showcase and curated publications. Its accepted structural direction is a spacious brand surface with an unframed Ballpit field and restrained left-aligned copy, not a conventional split-column hero. Visual whitespace does not impose a permanent physics wall: the desktop “ball aperture” begins from the live, freely colliding Ballpit state on one full-viewport canvas, first opens a central route, then moves the same spheres out only as the publication list settles. A ball must remain whole until it reaches the real viewport edge; no moving internal clip, scene switch, re-randomization, mid-scroll flash, wheel jump, or idle jank is acceptable. Desktop browser scrolling directly drives this reversible timeline. Mobile instead uses fewer balls behind the copy and one explicit upward hero swipe that smoothly snaps to the feature showcase top; short taps, horizontal gestures and later sections remain ordinary document scrolling. The cover background remains a near-white brand field; no recognizable background image is accepted. The first screen uses the confirmed main line and one entry action; the explanatory sentence and its exact location remain unapproved. For signed-in returning users, a short falling-particle Context Reader wordmark opening leads to a centered workbench where a smaller continue-reading module and a larger import module are visible together; recent-article lists are not repeated there. Curated content and self-import are coequal entries, while contextual explanation/translation remains the core capability. On pointer devices, the top-left `Context Reader` pill reveals four independent high-frequency controls on the signed-out homepage; signed-in home and Reader show those controls persistently. They sit close to the left viewport edge, use short Chinese labels and their own non-pill hover language, and never become a full-height side panel. The Menu remains a separate top-right control and does not duplicate these desktop entries. Touch devices use one bottom Menu and no left handle or sidebar. Cursor-letter motion remains a confirmed non-Reader brand detail, at lower intensity in the closing area. Signed-out users encounter a five-module recording showcase immediately after the cover: personalized publications, contextual lookup, paste/URL import, vocabulary study, and further reading tools. User selection drives the active module; videos play silently in a loop when supplied. The publications module uses the supplied silent recording; the other media slots remain labeled placeholders. Paste and URL import share one future edited recording rather than two simultaneous frames. The recording feathers into a module-tinted background, with editorial headings, single-line rounded selectors and a pale lilac/mint typographic finale. Desktop keeps the copy inset from the left and uses a deliberately smaller recording than the prior oversized revision. Mobile stacks compact copy and recording within one viewport. The showcase holds one stable viewport-height stage across modules, keeps playback controls visible at the cover handoff, and does not move the document when capsules switch. The guide lanyard preloads while the showcase is visible on desktop so selecting Explore produces an immediate physical drop; mobile omits the lanyard and uses a direct guide action. Night mode has its own palette. The former seven-card 3D ring is superseded.

## Anti-references

Do not make the homepage a generic AI landing page or let decorative effects replace the reading interaction. Avoid global black brand bars, nested cards, unrelated 3D mascots, tiny explanatory copy, and interface chrome that competes with the sentence demo or article entry. The reader itself remains a quiet tool rather than a campaign surface.

Avoid playful language-learning gamification unless explicitly requested. The product should not feel like a toy, quiz app, or social feed.

## Design Principles

1. Keep reading primary: article text should remain the visual anchor, with lookup and vocabulary tools supporting it instead of taking over.
2. Preserve flow: common actions such as returning home, editing text directly on the article, copying content, saving articles, and opening vocabulary should be reachable without layout surprises. A visible “返回首页” action always returns home; browser/system Back alone restores a previous Reader article. Entering edit mode must preserve the exact viewport as well as the article's typography, width, wrapping, paragraph spacing, and one-copy content structure.
3. Respect mobile touch intent: vertical scrolling is reading, while phrase selection requires a deliberate horizontal or long-press gesture.
4. Make study artifacts durable: vocabulary data should preserve phonetics, source sentence, contextual meaning, copied explanations, CSV fields, and Anki fields. Anki pronunciation should be available on demand without auto-playing when a card answer is shown.
5. Keep entry immediate even when the homepage is expressive: the bare production domain is the canonical homepage, while legacy `/home-v2` links redirect to it without losing query parameters. The accepted redesign keeps the cover/Ballpit identity, removes page turns, and lets the cover hand off to the recording-led feature showcase, then real curated publications before presenting paste/URL import to new users. Signed-in returning users enter a direct workbench with continue reading and import/lookup actions. Standalone lookup, paste, URL, saved articles and recommendations must remain real connected capabilities, although their layout may be redesigned.
6. Reset ephemeral UI state: closing and reopening tools should feel fresh. Search terms, panel scroll offsets, temporary previews, status messages, and resized sheet positions should return to defaults unless preserving them clearly supports uninterrupted reading.
7. Validate motion in three dimensions: technical correctness, visual fidelity to the chosen reference, and repeated-use product experience. Passing a build or state-machine check does not establish the other two.
8. Keep long-reader work incremental: an explicit source jump may index and align the target, but it must not synchronously rescan every saved article during render, bulk-wake preceding media, or rerender the complete token tree after alignment.
9. Do not manufacture repeat actions without a learning need. Article summary is generated once when first save lacks one; the saved state remains disabled rather than offering regeneration.

## Accessibility & Inclusion

Target practical WCAG AA readability for body text and controls. Maintain strong contrast for article text, explanations, buttons, and status messages. Do not rely on color alone for important states.

Day and night are equal product states. Every new or redesigned interface must define both palettes together, including embedded and standalone forms plus hover, focus, selected, disabled, loading, warning and error states. A light-only component is not finished even when the surrounding page already supports night mode.

Support reduced-motion expectations by avoiding unnecessary animation in the reading workflow. On mobile, keep scroll behavior predictable and avoid gestures that accidentally block reading. The homepage must never reinterpret ordinary vertical wheel/touch movement as a different action without an explicit, user-understood interaction boundary.

探索模块只保留一份大字主画面。桌面使用说明由可拖拽的 Lanyard 吊牌进入正常 Menu guide preview；手机不显示吊牌，使用直接的“打开使用说明”。文字不参与边缘渐隐；桌面真实刚体参考 React Bits，具体视觉仍待用户验收。

## 四六级阅读方向

真实真题与精选外刊并列，是现有精读工具的阅读材料入口。先做阅读与练习，不扩听力、写作和翻译试题。阅读练习与限时自测创建独立答卷：练习可辅助、按篇提交；自测空白开始、固定范围统一提交，不能在同一答卷切换目标。自测中可选中原文和题目加彩色下划线，划记只属于该答卷，提交后冻结并用于定位、查词。分题型进度按练习、自测分别表示该账号历轮实际看过的不同题组数，未作答也计入，按年份直接进入累计。精读是学习阶段，原结果与努力保留。只收录有参考答案的材料并提供来源解析，未来五到十年扩库坚持目录分页、按需正文和原网站性能边界。本站接触、重复材料、中断与旧记录未知条件必须如实说明，不宣称监考或真实水平认证。


站内学习使用独立设计库的浅色单卡布局与克制工具栏。新词由用户阅读收藏和当天投入决定，不设置每日新词目标；默认每日最多复习 100 词。连续学习要求完成当天安排的复习并首次学完至少 5 个新词，后台可调。获得奖励时提示，待领取奖励存入奖励页，用户点击后到账；会员领取与启用分离。Anki 已导入词在进度迁移前不混入站内词库和统计。


个人 UI 规范以 Design Lab/DESIGN.md 与 [截图纠偏记录](docs/study-refinement-20261010.md) 为持续依据：简短操作文案、自动保存、复用已认可的控件、鼠标无粗蓝圈但保留中性键盘焦点、宽度服务内容、可渐进揭示提示与词义。功能正确与最终观感接受分别验收。


## 阅读与等待反馈

等待应有连续、明确的动态反馈，并遵循降低动态设置；已加载内容先显示，重新进入保留结果和位置。工作台背词入口在导入文章上方，继续阅读的长标题不拉长全页。学习统计只显示有证据的活动：文章有效阅读、真题提交成绩和背词各自计算；不把打开页面当成阅读。开发者在隔离的真实组件预览中检查游客/套餐及额度状态。

## Original document reading

Text PDF and Word `.docx` are an additional article entry beside paste and URL. Preserve the original reading surface and add contextual lookup and an adjacent Chinese translation. Preserve PDF pages, columns, images, and equations; do not claim exact Word pagination when browser fonts/layout differ. Document originals are private to their account, saved into My Articles, and read-only. Scanned documents remain outside the shipped OCR boundary.
