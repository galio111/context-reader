# Context Reader GPT 项目上下文包

## 个人数据站 · 2026-12-05

当前首页是站主私人目录，英文工作区移至 /english。访问范围、Dots、睡眠和跨电脑部署以[个人站交接](personal-workspace.md)为准。Dot 可按上海日期读复习与查词、逐项核对待办完成、按文献查看 DOI 与正文，并翻阅各专区历史。日记按月/日组织。新增专区默认在已授权 Dot 中提供对应只读上下文，睡眠保留单独开关。下方公共产品说明保留为历史与功能参考。

## 私人科研论文专区（2026-11-30）

`/research` 沿用私人待办绑定的站主身份。独立论文目录、原件、可定位的批注、词句收藏、逐篇问答及设置均有专用数据路径。多论文标签保留每篇的页位、缩放与问答，可将功能区折叠为一行。文字批注有同色下划线和行旁空白处的方块；阅读区底部预览支持改色与删除。PDF、Word 拖选可穿过空白。翻译浮窗支持跟随选区、固定、拖动和缩放。跨设备按页加载可划词的 PDF，优先读取当前页，后台缓存后续页；独立词句数据使用 Study 的生词本组件展示。操作与部署见[科研论文库](research-library.md)。

## 私人待办（2026-11-24）

站主专属 `/todo` 使用同站登录、独立工作区和云端跨端保存。以当天该开始或完成的事项为核心，随手记先确认自然语言候选，默认月历直接显示标题，以较深底色标识高优先事项，日期右侧显示相对日期，每格列出当天所有安排。「全部待办」支持在分类内添加和长按调整顺序。月历隐藏已完成事项，支持在选中日录入以及单次、周内日期待定及每周或每月固定事件，课程可限定到学期结束。月历在日期右侧标注传统节日，用户可用「每年农历」记录生日与纪念日。回看支持补勾，站主每日日志保留计划版本，记录实际勾选时间并支持按日期范围导出 CSV。每日任务仅出现在今日清单，邮件仅提醒已启用通知的一次性事项。实现与操作见[私人待办](personal-todo.md)。

## Chrome 网页划词扩展与复习（2026-11-22）

扩展 1.3.1 支持 `forward P/E` 等含符号的英文词组，缩写内部的斜杠和连接号在原句解释、独立词典和生词收藏中保留。划句结果可收藏到生词本的「好句」。新收藏的好句只保存在生词本，此前已加入背诵的句子继续原排程。背词时选择「熟悉」并核对答对后使用 FSRS Easy（4）。已学、熟悉和待巩固按最近一次学习或复习倒序，其他分类按收藏时间倒序。每天复习 30 个不同的到期旧词即打卡，连续里程碑发放手动兑换的个人券。手机学习数据首先显示当月学习日历。语境解释可从中断的流恢复并保存完整结果。

扩展的选词与弹窗行为：图钉固定本页窗口位置，新词替换内容但不移动；未固定时外部点击含空白立即关闭，再查词贴近选区。不完整选区先按原文补齐两端单词并扩展高亮，再以 1–3 词解释、至少 4 词仅翻译选中文本分流，周边原句只当上下文；弹窗不展示保存账号，网站仍负责选择。版本取 `chrome-extension/release.json`，更新需覆盖原扩展目录并在 Chrome 重新加载。发布状态与证据以 `docs/browser-extension.md` 为准。

新增 `/browser-extension` 下载与账号连接页面，Menu 有“浏览器扩展”。支持 Chrome 网页选词后快捷键/右键查询，可选自动划词；浮窗可移动、缩放并调背景不透明度和颜色。语境模式打包复用真实 `ExplanationPanel`、流式/结构化接口与云端发音；取不到完整句时降级词典。保存目标由网站现有有效登录明确选择，独立于网站当前账号，后续切号不自动改变扩展归属。随机连接凭证只在扩展 trusted storage，服务端仅存摘要并允许撤销，保存复用账号对象/CAS。Windows Chrome 已加载线上下载包，通过连接账号、划句翻译、收藏、背诵评分及刷新重开的实际操作，并复验了划词中断时的恢复。Mac 真机待验。详见 `docs/browser-extension.md`。下载 ZIP 需手动加载，尚未上架商店，不能承诺网页静默安装。图片/OCR 与内置 PDF 不支持。

## 导入文档翻译与科研追问（2026-11-06）

Imported-document lookup uses the actual selected sentence; body translation retains unlabelled abstracts, and exact source-keyed caches remain authoritative. PDF questions now explain independent knowledge first, then paper evidence. Automatic concept lookup retrieves Wikipedia/PubChem/Europe PMC references; chemical Color/Form values are supported. Completed turns and sources persist per account/document in browser IndexedDB across selection changes and reopen, with per-turn protocol-2 cloud synchronization, offline backfill and owner isolation (device-sync accepted in 20261106T233432). The model receives four recent turns as actual conversation messages, with the current question last. Accepted `20261106T125200`, parent `20261106T123100`, source `b1c2ae0e5e6935f66ac7fd8a8094581e228ab701`. Two live questions, history/panel/conversation tests, builds and operational checks passed; physical-browser interaction verification remains incomplete. See [document behavior and limits](document-context-and-questions.md).

## PDF / Word 问答交互

PDF/Word 问答：输入框位于标题下方、历史之前。Enter 发送，Shift+Enter 换行，IME 确认不误发送。右侧短横条目录可悬停/键盘预览、点击定位；新问题立即显示并定位，完成不打断正在阅读的旧回答。独立账号/文档任务在收起、换选区、切工具或返回首页后继续，完成无视图也保存同步；失败保留问题，切账号取消旧任务并阻止迟到结果。新划词/选段将工具滚到下方词解/译文，不移动原文。自动检索固定开启，关键词由 AI 确定；隐藏检索设置、关键词/来源说明及链接，新回答提示词禁止参考文献、来源列表和引用编号。旧回答和来源元数据保留。刷新/关闭网页仍可中断未完成请求。详见 [本轮状态与验收边界](document-question-navigation-20261114.md)。

## 多账号切换（2026-10-26）

账号与用量支持在本浏览器保留最多三个登录，添加不退出原账号；满额时自行选择移除一个。切换验证服务器会话并复用账号本机归档，账号数据和权限保持隔离。当前实现通过重新进入账号页切断旧页面回调；接口回归已通过，浏览器整体速度与手感尚未验收。实现、发布状态与限制见 [多账号说明](multi-account-switching.md)。


## 启动与刷新速度（2026-10-22）

用户明确要求删除粒子掉落组成 Context Reader 的开场；首次进入、刷新及旧 opening 预览参数均不再播放，只有用户以后明确要求才能重新加入。首页原有球体互动保留。正常网络下刷新到可操作目标约 2 秒，以实际浏览器测量为准。

公开目录冷启动最多阻塞 SSR 600ms，超时后页面先可用、真实目录随后补齐；已缓存目录后台更新，发布/删除仍显式失效，封面预取等待账号恢复完成。

首屏仅携带当前展示文章的编排数据，完整编排随后台目录读取；SSR 只高优先级预载主推封面，其他封面按接近视口加载，保留清晰度和动效。离线缓存从应用挂载开始注册，不等待远处图片触发 window.load。

实现：页面和脚本流直接返回浏览器，离线缓存写入使用后台生命周期；已有有效公开根页面缓存时，在线响应超过 600ms 可先显示缓存，后台更新下一次页面，文章目录仍独立检查更新。仅根页面适用此提前回退，账号和 Admin 保持在线授权。账号实时检查提前到 HTML 解析阶段，与脚本下载并行，并只被 AccountProvider 消费一次；保留离线身份校验与原位置恢复。构建、发布和实测状态见 [本轮记录](startup-fast-20261022.md)。


## 刷新与离线连续性（2026-10-17）

刷新或浏览器历史恢复会按同一标签页、当前账号恢复文章正文和视口、CET 入口、背词窗口，以及首页分类、筛选、资源页签、工具窗口和滚动位置。主动回首页和新标签页仍按正常入口进入。恢复只保存展示状态，不重放学习作答、不授予在线账号或 Admin 权限；存储不可用时不阻断当前操作。所有入口均已取消开场，Menu 内容按需加载。

外刊目录在可见页面每分钟检查，切回窗口或联网时也检查（合并一分钟内重复请求），失败保留当前列表；更新包含公开编排，不中断 Reader。离线启动先等待本机存储就绪，只有历史身份和本机数据所有者一致时才能恢复该账号；首页使用本机账号访问状态选择工作台，在线权限仍需服务端确认。发布状态与证据见 [本轮记录](refresh-continuity-20261017.md)。


网址导入可靠性修复已生产：20261015T043000，parent 20261014T115435，source 5660a90a1e9cb6178eba8e1398afa467afea1569。TIME 正文误删、a16z 段内图表遗漏与 Reader 弹层滚动锁残留已修复；正文不足不再假成功，网络读取与前端等待有界。两个网址各两次公网导入、桌面及手机尺寸反复开关导入后滚动通过；真机及其他浏览器仍待验收。见 [实现与验收](url-import-reliability.md)。

2026-10-13 单词首次点击修复已生产：20261013T194152，parent 20261013T190024，source df4a1882ba16f4c21bcbe5de750e0ca2fd3f8795。背词入口不预加载，前版冷路径失败后第二次才走原生播放；现在点击内启动无声原生通道，下载后同一元素播放原录音，不依赖 Web Audio。48组跨浏览器检查及公网背词3词首次点击、延迟6.2秒后播放、英音共6次 ended 通过。缓存、独占、取消和稳定标签保持；Mac Safari 默认设置实际听音待用户复验。见 [首次点击记录](pronunciation-first-click-20261013.md)。

2026-10-13 旧页面跨更新读文章崩溃修复已生产（20261013T074100，parent 20261013T145900，source 4cc51cb）：已确认是旧 Reader 哈希脚本在发布后 404。实现永久不可变静态资源目录、切换前保留、容量不足拒绝发布，以及 Reader/CET 局部失败重试与返回首页；禁止靠强制刷新丢弃阅读状态。上线身份和实测结论统一见 [本轮记录](release-safe-reader.md)。

单词冷进入再次提速已生产：`20261013T161000`，parent `20261013T075029`，source `1a7f9fcd41a50ddc27b279e27619acb0066c623a`。真实旧请求7–12秒的主要瓶颈是整本释义传输；保留完整调度状态，全词表摘要加8条内联详情，其余按需只读获取，1166/1724词库压缩响应减少76.08%/81.10%。真实Chrome新版请求5.579秒、后一次0.994秒，暖重进70ms；首次联网仍可能慢。生词本「收藏顺序」（默认、原始时间从晚到早，最新在前）、「字母 A–Z」、「随机」均保持本地执行，公网受控2000词重排45ms。57学习/90关键/139架构/9发布安全/11契约及CI、线上界面和运维恢复通过；真实新增作答、真机和用户体感仍待确认，详见 [记录与限制](study-entry-performance.md)。

账号同步不再阻塞已有首张卡片，30秒暖返回不重复 start；账号隔离的24小时 IndexedDB 展示缓存可提前显示内容，联网确认后才取得进度写入授权。退出清展示缓存而不删待同步答案；旧回包、持久答案队列、权威设置、Anki记录和跨设备出题版本分别保护。
2026-10-13 背词连续操作优化已生产（`20261013T063535`，parent `20261013T031701`，source `c95525c24986fb1c48ff11240a8f14fa9d7db636`）：关联词与 Reader 共用单独查词窗口；取消点击/空格/弹窗返回后的内容焦点框，保留细中性键盘定位；作答持久化后后台保存并立即换词，左上三项计数分清正在背/待复习/真正今日新学，删除答案底部说明。公网延迟保存 2500ms 时 84ms 换词，回执不退回；真实 QA 数据、幂等、缓存、协议2、Admin、健康与39表恢复通过。状态与完整边界见 [本轮记录](study-flow-20261013.md)。

2026-10-13 设计工作台已生产（`20261013T084711`，parent `20261013T163700`，source `537e522f7fd1d29865b6aa024554d93422000ca6`）：`/admin/ui-studio` 的「正常操作」与「选择组件」分开，清单打开真实页面与具体弹窗；定位会关闭无关遮挡层。368 条效果清单、273 项可调外观、19 款按钮适配。原生胶囊已加入个人库，替换停用旧动效，恢复默认完整还原。草稿保存和全站应用分开，预览业务隔离。公网 22 条点选/跳转情景及胶囊三轮互换通过；最终跨发布旧页 QA 因脚本退出未完成，不能用新页面阅读验证替代。能力、证据与视觉边界统一见[工作台记录](ui-design-studio.md)。

2026-10-12 游客“继续探索”卡牌入场已实现，待发布和视觉接受：真实卡牌从上方约 1150ms 连续落下，每次点击重播，预热/冷加载不消耗动画，保留页面坐标和拖拽打开真实说明。手机不加载隐藏吊牌。最新身份和浏览器证据见 [本轮记录](guide-card-fall-20261012.md)。

2026-10-12 架构重构已生产：`20261012T161101`，parent `20261012T135500`，source `01927e6ec2a2a5ff2171d90f29d5a30cb4b8328f`。Reader 模型、翻译传输/进度/仓库/账户会话与生词仓库职责分离；修复账户准备期旧任务串写和静态资源占用业务限流，UI 与数据协议保持。139 项固定回归和 GitHub CI 通过；独立 493 项中 488 通过、5 项旧失败保留，浏览器两轮 8/8，公开真实 Flash 三链路/账号/同步/Admin/备份回滚验收通过。详见 `docs/architecture-refactor/implementation.md`；真机、其他浏览器及最终用户视觉验收未冒充完成。

`20261013T081227` 已上线独立查词与学习详情统一组件和最新缓存（parent `20261012T213932`，source `b590ed307cd9b94a740cc75cc33dd425c72c64dc`）：任一入口重新生成，已有生词和例句提示同步更新；词条箭头打开真实单独查词弹窗，返回保留原卡。划词按精确单词+原句同步，不影响其他语境和学习记录。发布与验证见 [词条同步记录](lookup-detail-sync-20261013.md)。

划词拼写与单列展开详情已上线 `20261014T115435`，发布状态见 [拼写验收](study-spelling-20261014.md)。

## 单词与阅读工作台当前规则（2026-10-12，已生产，视觉待确认）

背词入口位于导入文章标题右侧，与标题同行；手机保持紧凑并排；继续阅读保留在左列，长标题最多展示五行。入口旧灰紫底已被用户否定，当前白底细边框方案仍待用户视觉接受。划词中文提示默认折叠，点击揭示；划词卡支持单一下划线内可选拼写，数字和空格归输入，三种回忆选择均显示逐段批改；独立词典词按空格展开每义英文例句并再次收起；设置自动保存、复用 CET 列表、鼠标无粗蓝圈、键盘细中性焦点、学习页右上真实 Menu。生词本可遮挡中英文、单格反复揭示/隐藏、独立详情箭头、按状态过滤，词义使用宽弹窗与真实复制。趋势 30/90/365 天、新学/复习/正在背分列，方格年历。登录预取并保留面板；真实活动证据取代挂机累计。网站 Anki 入口与说明退休，历史记录保留；galio 的 965 个词及 6,345 条历史作答已于 10-11 完成迁移，见 [导入记录](anki-import-20261011.md)。持续 UI 判断与逐项证据见 [本轮记录](study-refinement-20261010.md)。

全站等待使用动态反馈（降低动态偏好下保留静态状态文字），优先复用已有结果。复习预估纳入积压并按每日上限分配；导入/查词工具按打开或主动聚焦次序叠放。账号页展示有效文章阅读、按已提交且实际作答的可靠题目计算真题正确率与画像入口；常驻计时说明已删除。Admin 左侧独立提供访问概览和留存分析，用户管理只管理账号，并提供隔离的游客/各套餐/额度耗尽预览。完整证据与待验证项见 [截图逐项优化](ux-detail-20261012.md)。本轮增量已生产接受 `20261012T205251`，实现与验证见 [后台加载与统计修订](admin-performance-20261012.md)；新配色与真人观感仍待确认。


## 每日精选自动排序（已生产，2026-10-10）

每日自动审核与发布结束后，自动打乱今日精选及所有往日精选，今日仍在前。推荐/时事/科学/文化/商业均持久化，保留当日头条和推荐白名单；四个主题分类的排序容量从500扩至10000，避免旧文章只在尾部按原序出现。排序与完成凭据同一行 CAS 提交，日账记录完成；重复唤醒不重排，补齐新增文章后在收尾阶段再排一次，正常硬边界结束也处理已发布文章。排序不产生模型调用，详细合同见 [自动精选](automated-editorial.md)。已接受 `20261010T142500`（parent `20261010T105000`，source `27ae351239ee9d8d240e20ffee65acee36a93b66`），真实五组排序、重复稳定、零新增审核费用/邮件、阅读核心与运维验收见 [证据](editorial-shuffle-20261010.md)。

## 自动精选可靠性（已生产，2026-10-06）

已接受生产版本 `20261006T122200`，parent `20261006T121000`，source `b2f55edd29877c228de598896f6b80a9e961edc9`；公网 `/api/connectivity` 与服务器记录一致，backendMode 为 `mainland_internal`。 每板块至少14，板块与总量无上限，达标后继续审核发布；保留¥1.50/240次/120分钟及401词、完整性和图片质量门槛。小时RSS发现无模型调用，付费审核06:00启动；TIME/a16z长期启用，链接持久化，技术故障重试/检查与内容拒绝分离。本次补审TIME14篇、a16z2篇，合计¥0.105308；77篇达标后真实定时流程仍发布3篇至80。来源计数由实际入库行计算，图片验证与审核均24张容量。完整发布、成本和定时证据见[核查报告](editorial-reliability-20261006.md)。



## a16z / Substack 导入与自动精选（已生产，2026-10-06）

原提取修复接受 20261006T110400，parent 20261006T104800，source 929237b34cd22a659c46d276a553689d5f9db267。真实原因是 newsletter-post 文章容器被通用 newsletter 噪声规则误删，非本次反爬/JS 缺失；跨两站八篇复现。按公开正文结构保护容器，缺失正文拒绝导入页尾；保留日期和图片，清除已确认的相关卡片。原 Top 100 文章现可导入 79 块/22 图/5 章节；已有残缺文章需重新导入。a16z RSS 来源已验证并启用，正式定时器 enabled/active，06:00 日任务按栏目及预算轮询。两篇实际候选复审后发布制造业文章、拒绝 doxxnet 推广；不承诺该站每天必有合格文章。回归、公开阅读、签入核心、图片、备份与回滚证据见 [a16z 接入](substack-a16z-import.md)。

## 站内背单词（已生产，2026-10-06）

正式站 `20261006T000033` 已上线 FSRS-6 学习，入口在工作台/Menu/生词本及 `/study`。固定先复习再新词；有效计时、暂停自然遗忘、原文查看后返回同一张卡；一新词 1 点每日上限 50，连续门槛完成安排的复习+至少 5 新词，八档额外点数/会员均后台可调。画像 60 分钟有效阅读+50 不同查词后主动生成 5 点，重看免费。Anki 用户入口已退休、历史字段仍保留，galio 历史已迁移；当前使用默认算法参数，未训练个人参数。规则、限制和真实验收见[学习说明](vocabulary-study.md)及[发布证据](vocabulary-study-release.md)。

## 2026-10-04 查词历史与发音

接受版20261004T212050（parent20261004T164800，source9c77b1694b257ad0aa1492424f8842a0bcea0b3f）已取消新查词完整结果80条淘汰，IndexedDB按条回放、完整后入历史；登录用户生成接口直接保存云端结果，历史点击只读缓存，不自动再调用模型或扣额度。英译中发音行补预加载，准备时再次点击不取消；按各口音保留真实词性读音差异，contemplate美音服务端改用核对后的CMU音素。89核心/44专项/构建/契约、公网刷新后零生成回放、真实账号生成5点后3次回放用量不变、Admin/协议2/七服务/23表备份恢复/父镜像通过；仅app/caddy重建。用户听音及实体设备/跨浏览器验收仍开放，见 [本轮状态](dictionary-replay-and-pronunciation.md)。

## 2026-10-04 自动精选恢复

接受版20261004T164800（parent20261004T160500，sourceefff93b47848ff055dc4e7b7d8f8519260e485ed）已修复候选/公开库存超1000截断、精选日期截断及重复发布异常，并统一后台编排入口/路由1MiB；自动补跑77篇，再从114篇积压通过候选新增发布23篇；最终100篇（时事51/科学17/文化15/商业17），最终报告邮件sent,count100。保留91篇含过时61/板块已满20/内容或网页问题10，未处理passed0；当前有效候选171。全日估算¥0.555424、156调用，无未知预留。当时数量规则已被 2026-10-06 的各板块至少14、无上限规则取代。旧通过候选按当前v3/完整性/图片/哈希/时效复核，先补文化商业；预算与尝试不重置。定时器已恢复，下一次10月5日06:00；关闭日不再付费工作，重复报告不重发。当前证据见 [恢复记录](editorial-recovery-20261004.md)。

## 外刊预加载与展开性能

外刊性能方案已部署 `20261003T005114`（parent `20261003T003600`，source `92f93af4fc69663e2c0592498507d0c53f8534bb`），体验验收仍开放：默认主推与三行共十张封面由 SSR 提前发出原清晰度预加载，空闲时静默预取全库，未完成的离屏图片不能阻塞队列，始终为可见图片预留通道；登录前、工作台和折叠“显示更多”期间均可准备公开封面。展开列表每批挂载 36 张，保留原出现/离开/再进入、悬停 3D、Reader 开启和返回。没有新增加载提示。极端冷网和任意速度下零灰图、实体设备与用户动效验收仍开放，见 [本轮证据](publication-preload-release.md)。 重复收起/展开与清空搜索也会重新从36张起步；公网两次展开的6秒样本均无超过50ms长任务。

## 2026-10-03 球体场景恢复与蓝色付费页

球体修复在当时累计版本的复验记录： `20261003T002636`，父版 `20261003T002000`，源码 `cfe444cd3ff6996c191da500f0d08ed2809b4558`，接受时间 `2026-10-02T16:31:59.494374Z`。已检查合并差异：球体校准函数、父层隐藏门和蓝色付费样式完整保留，后两份独立文件与本轮发布 SHA256 一致。该版本重新验证了桥接/导入区、锁滚动时窄屏切桌面以及付费页蓝色按钮；累积源码 13 媒体、7 加载测试和9契约通过。本轮原始发布身份及核心/服务验收仍保留在下文。 当前发布身份见文首外刊性能记录。

用户再次报告球体覆盖下方桥接文字和导入区，前一轮只修默认 prop 的修复不能视为完整验收。正式站复现另一路径：从窄屏页面下方打开 Menu 后切回桌面，body 锁滚动使 scrollY 为零，旧代码跳过几何校准，重建的桌面场景使用旧的零进度。现在锁定状态也根据 stage/showcase 的视口坐标同步；场景首次绘制、滚动、尺寸/布局改变、解锁、页面恢复共用同一校准逻辑。画布父层增加默认关闭的 opacity 门，场景自己的 visibility 无法越过；保留球体物理、逐颗离场和反向恢复，手机仍在 hero 内显示。付费页按用户要求改为蓝色系，价格/点数/抵扣规则不变。

构建、4 个新增场景回归、89 核心和7媒体测试及9发布契约通过；本地已确认锁滚动时重建场景的外层 opacity 为0，回顶部恢复为1。正式版 `20261003T002000`（父版 `20261002T233200`，源码 `9ca86e4a77d94d2ea8c3322b7db4ecf1d84dc655`）已确认；真题返回、菜单锁滚动/尺寸切换、蓝色付费页与返回账号面板、登录阅读核心、点数、同步、Admin、健康、23表备份恢复和回滚镜像已核验。复验中一次真题网络请求失败，重进成功，未将这一点隐去。用户原图的持续异常时序未稳定重现，物理手机和用户视觉接受仍待验证。详见 [本轮证据](ballpit-scroll-lifecycle-release.md)。


## Previous accepted unified billing release

Accepted `20261002T233200`, parent `20261002T232000`, source `38bba496bf233a2d4f6cac0a16b74a3ee1336ec4`, at `2026-10-02T15:36:08Z`. Public identity/current/accepted state agree. The initial 52-file billing release `20261002T232000` (parent `20261002T225700`, source `d2fbd6224c44a26b0481d810a97d5d64270ad9af`) and final three-file keyboard correction retain all CET work. Unified points, dynamic prices/Admin, purchase/credit/annual monthly grants and Native integration are deployed; actual payment is disabled pending merchant setup. Core/billing/CET/media/loading, SQL/concurrency/legacy contracts, build and egress checks passed. Real signed-in 1+5+2+10=18 point ledger, sync, pricing/Menu/Admin, threshold/exhaustion, guest CET returns, seven-service health, 23-table backup restore and current/parent images verified. Real payment/refund, physical-device and final user visual acceptance remain open. [Evidence](unified-billing-release.md).


## Unified points and one-time membership purchases

Signed-in non-Admin accounts use one learning-points balance: Free 300/month, Basic 5,000 at CNY 6/month or 60/year, Plus 15,000 at 15/150, and Max 30,000 at 30/300. Admin → 付费管理 owns public prices and next-cycle points; the public `/pricing` page reads that same configuration. Already issued grants and orders retain snapshots. Guest daily pools and Admin safety counters remain separate.

Lookup costs 1 point; standalone dictionary and sentence follow-up 5; summary 2; full translation 10 per 500 English words rounded up. First delivery of a curated summary/translation costs points even when provider work is cached. Own-result replay is free. Failed work refunds idempotently; partial translation settles completed server-verified blocks. Pure reading/import/save is free for members.

Monthly repurchase/upgrade starts a new cycle with remaining-value credit limited by both time and unused ordinary points. Annual plans issue monthly; unstarted months contribute to upgrade credit. Same-plan annual topups use monthly price and expire after one membership month. Neither term renews automatically. See [billing rules](account-usage-plan.md), [WeChat setup](wechat-pay-setup.md), and [release evidence](unified-billing-release.md). Payment remains disabled until merchant onboarding and real payment/refund acceptance.


## 当前生产（2026-10-02 GitHub听力增补）

当前接受 `20261002T202624`（parent `20261002T201050`，source `205c32b7a5d17c51c0126bfbffca9b58b21fb3fc`），公网/current/state一致；保留首页上浮及既有功能。现有149套中62套听力（四级31/六级31），1550题/465组原文/61份录音，原19套在增补阶段逐字节不改；本次其中6套来源污染定点纠正，原始哈希与可逆证明保留。来源、未接入87套及详细解析/人工/设备限制见[cet-listening-supplement-report.md](cet-listening-supplement-report.md)，听力增补的历史发布见[cet-listening-supplement-release.md](cet-listening-supplement-release.md)，最新水印/页脚修复18处、真实页面与运行证据见[cet-listening-watermark-release.md](cet-listening-watermark-release.md)。

## 首页资源标题上浮修订（2026-10-02，已生产，观感待用户接受）

该首页修订最初接受 `20261002T154123`，parent `20261002T152318`，source `e487bf297ce33751e9bb4196203f6fca660a7cb2`；公网mainland_internal与服务器current/state一致。12文件精确累计包只重建app/caddy。正式构建、关键/目录切换/媒体/CET/提供商回退计费回归、真实游客/登录字号差6px、滚动五帧、签入三项阅读核心及每次1用量、权限、七服务、17表备份恢复与当前/父镜像通过。物理手机与用户对新动效的观感接受仍开放。

全新打开默认精选外刊；从 Reader 返回恢复原分类。未选分类缩小 6px 且颜色更浅，游客和登录首页一致。游客四级/六级各预览 12 套或按题型 12 篇，接口授权、预览种子与页面共用常量；正文仍按需加载。功能展示先随自然滚动轻微收拢淡出，分类标题的静止顶边到达视口 82% 时开始整体上浮淡入，到 54% 时稳定显示；上浮幅度桌面至多 28px、窄屏约 24px，反向滚动沿原路径恢复；低动态或关闭动效时直接显示。“读到这里，下一篇由你决定。”在两类资源共用游客桥接区，保留原出现/离开动效。初次真题读取使用动态占位与明确等待提示；已有目录立即复用，失败与重试提示保留。 实际发布身份与未完成视觉验收以 [本轮记录](home-resource-rise-20261002.md) 为准。


## CET 听力增补（已生产，人工与设备验收开放）

当前接受 `20261002T202624`（parent `20261002T201050`，source `205c32b7a5d17c51c0126bfbffca9b58b21fb3fc`），公网/current/state一致；保留首页上浮及既有功能。现有149套中62套听力（四级31/六级31），1550题/465组原文/61份录音，原19套在增补阶段逐字节不改；本次其中6套来源污染定点纠正，原始哈希与可逆证明保留。来源、未接入87套及详细解析/人工/设备限制见[cet-listening-supplement-report.md](cet-listening-supplement-report.md)，听力增补的历史发布见[cet-listening-supplement-release.md](cet-listening-supplement-release.md)，最新水印/页脚修复18处、真实页面与运行证据见[cet-listening-watermark-release.md](cet-listening-watermark-release.md)。

## 首次19套听力的历史证据（当前已由62套增补取代）

听力修订接受 `20261002T152318`（parent `20261002T145029`，source `1667d2f8df69a8cdd7b8b2684432e5701d28ace6`）；公网mainland_internal与服务器current/state一致。现有149套中19套接入475题/143组听力原文、18份去重原始录音；127套源仓库缺音频、3套缺可靠原文不加听力。练习暂停/拖动、自测连续播放、提交后按材料显示原文并可查词；播放位置/原文/划记固定在原活动与同步/提交体系，旧30题范围保留。475题明确答案一致性审计、85CET/89核心/8计费及媒体/加载回归、九保护契约、本机/服务器构建、真实公网Reader/MP3/M4A/55题提交、两客户端同步、AI默认模型每次计费、Admin、七服务、17表隔离恢复、当前/父镜像通过。逐材料切片未做；完整人工听验、逐字OCR校订、物理手机/Safari/Edge及用户视觉接受仍开放。身份、截图和完整缺失清单见[cet-listening-release.md](cet-listening-release.md)。后续文档main提交不改变生产sourceRevision。


## CET 原位排版修订（已生产）

真题排版编辑已改为原文位置的 contentEditable，沿用阅读排版，支持分段、换行、空段及保存后的撤销/重做。保存同时更新当前原文与持久覆盖版本；历史提交包保持不可变。自测进行中或暂停时不编辑题库。删除正文与题目间的计时调整常驻提示，累计用时记录保留。已接受生产 `20261001T133400`（parent `20261001T132600`，source `3a4edb459e8bfe86fcb40fd889a647c5bd6aa40b`）。78 项 CET、89 项核心与8项提供商/计费回归通过，真实保存/重开与签入查词/句译/全文翻译通过；生产验证见 [本轮记录](cet-inline-layout-release.md)。

## 2026-10-01 发音格式与游客悬停修复

用户否定上一轮发音与重音；普通词恢复正常词汇朗读，异词性才通过支持的 CMU 音素指定读音，旧 IPA 合成缓存绕过。burglary、tertiary、alternate 词形已按 Cambridge 核实，alternate 保留词性音变。游客快捷栏展开态 nav 空隙恢复事件命中。已生产 `20261001T101112`（parent `20260930T120723`，source `0cd406d09026ba36a3a75e1434e7279f06e0f1e0`）。111 项回归与本机/服务器构建通过，公网新合成完整音频 751–878 ms、缓存 61–251 ms，游客经过快捷栏空隙仍可点击。完整生产与听验状态见 [本轮记录](pronunciation-20261001.md)。

## 2026-09-30 CET 浏览位置与暂停修订（已生产）

该轮接受 `20260930T120723`，parent `20260930T113229`，source `4eb1f036e1d508268e5dbbce760c8a4b56d892e9`。分题型只显示当前位置/该题型总题组数，完整六级仔细阅读分母仍是 152，不另显示已看数；上一题恢复前一项，下一题先恢复后一项，到末尾才随机追加未看题。未答、手选新题也进入持久浏览顺序。自测暂停仍可看正文、划记、答案和题目窗，停止计时，继续后恢复作答且不改变滚动位置。已累计合并父版词典发音修订，公网身份与页面专项、180 项回归、九项契约、构建、健康、17 表独立备份恢复及回滚镜像通过。物理触屏与签入跨设备复验仍开放；[证据](cet-navigation-pause-release.md)。

## 2026-09-30 查词.pdf 排版（发音实现已被后续纠正）

独立查词恢复简洁音标区：播放按钮紧邻音标，同音词性合并，只有实际读音不同时才标词性；不再显示“英美共用”或“语境发音”，也不加 the/to 朗读。只合并音标记号写法差异，保留真实英美、重音和元音差异。普通单词使用音色自带英文读法，异词性读音才指定音素；服务器仅生成经过完整 IPA→CMU 转换的受限 SSML，指定读音缓存版本为 cmu-ssml-v2，绕过旧错误 IPA 文件。所有独立查词失败不替换为本地 TTS。plead /pliːd/ 与 pled /pled/ 按 Oxford 词形记录校正，旧缓存也经过同一规则。已上线 `20260930T113229`（parent `20260930T091812`，source `101d6df3d120bb9f3e365da3dc6f1cf5ede90f0b`）。构建、114项专项/核心回归、生产词条与双口音音频请求通过；夜间、设备与听感开放项见 [查词修订记录](lookup-pdf-20260930.md)。

## 2026-09-30 CET 1234.pdf 修订（已生产，部分交互待复验）

自测划记扩展到题干、选项、右侧题窗和选词词库，提交后仍随单次答卷固定。分题型当前已按用户后续澄清改为浏览位置/总题组数，练习和自测分别保存顺序；以本页最新修订为准。按来源修正三套六级材料的页码与段落，不改题目答案；开发者现从侧栏或原文标题下直接在正文中编辑段落，保存即时显示新版；旧答卷快照不改。独立词典补足英美及词性不同读音，全文翻译改用较小批次并续传中断段落，首页账号加载时 Menu 保持可用。该轮生产 `20260930T091812`，父版 `20260929T232511`，source `fb1e5720f20fa574c35d9b27d2f5cc015dff4cc6`。公网身份、页面交互、自动回归、备份恢复和回滚镜像已验；物理触屏、登录跨设备划记和签入全文翻译尚未复验，详见 [发布记录](cet-pdf-1234-release.md)。

## 2026-09-29 自动精选供给修复（已生产，次日效果待观察）

已发布 `20260929T144645`，父版本 `20260928T125723`，source `43d96fa9014f3e2ef9db3c43ca01c43672830ad7`；公网与服务器接受记录一致。9 月 27/28/29 日分别自动发布 50/34/49 篇，商业仅 3/3/7 篇。任务每天 06:00 开始，约 33–42 分钟因来源耗尽或未知用量预留触及预算停止，并非只运行一小时。生产已验证并启用 The Conversation AU/US/UK Business、CNBC Economy；文字与图片审核改为 DeepSeek Flash 主用、MiMo 备用。源码对无内容/用量的 HTTP 200 响应走供应商故障备用，按近 72 小时真实分类优先补缺口。¥1.50、240 次、120 分钟及 401 词/图片门槛不变。下一次完整日跑与新文章 Reader 排版尚待验证；[三日账本与发布证据](editorial-supply-20260929.md)。

## 2026-09-28 CET 划记与已看进度（已生产）

自测中选中正文词句可加四色下划线，提交后划记与当时原文固定在该次答卷历史；结果页可按划记跳转并查词。分题型数字统计本轮实际看过的不同题组，未答也计，跨练习、自测和按年份直接进入累计；旧浏览无证据时不补算。移除自测提交按钮下的“切换将保存当前自测并暂停”。已接受生产 `20260928T125723`，父版本 `20260927T091952`，source `e766f905ecb76aa5078a4ddbfa87eee78d14e6a2`；公网身份、游客操作、71 项 CET 回归、健康与备份恢复通过。真实触屏、登录跨设备回放和用户视觉接受仍开放，详见 [本次发布记录](cet-underline-progress-release.md)。


## 2026-09-27 加载优化已发布（保留已知限制）

当前集成采用轻量公共元数据、按需完整目录、CET预览缓存、发布时高清同构图变体和有界媒体调度。中途登录保留视觉布局，但完整库权限独立跟随实时账号。用户明确接受快速滚动仍缺图的已知限制并要求先发布；不能宣称任务包全部验收通过。完整状态及证据见 [loading-hd-release.md](loading-hd-release.md)。已核验生产20260927T091952，source 00f34707feaedc8419bfc7737ae521bd38bd9eea；完整任务验收仍未全部通过。

## 555.pdf 小幅修复（2026-09-26，已生产）

已发布 `20260926T040318`，父版本 `20260925T163006`，sourceRevision `fafe892750e394aa2f0f69a717cc698fe8124287`；[逐项报告及截图](cet-revision5-release.md)。

用户明确：练习倒计时到零只停止计时，不自动提交，不添加自动提交文案。界面实现详见 [第五轮进度](cet-revision5-progress.md)：隐藏计时标签、共享时长输入、选词填空不设题窗、按最后一篇放置底部整卷提交、自测已提交历史可回看。此前题库、答卷状态和提交命令保持。

## 第四轮授权修复（2026-09-26，已生产）

已发布 `20260925T163006`，父版本 `20260924T184912`，生产sourceRevision `b6c64c6e089481c0153cdc0f48c805cf7c08528f`。同题型有效操作路线与答卷范围分离；计时支持显式归零/切换倒计时并保留累计用时；词典历史通过因果删除事件阻止旧会话恢复；右侧题窗复用原答案和提交命令，暂停自测同时隐藏两面。真实公网双向作答、整卷4快照30题、删后刷新/重查、六组视口和真实云端往返已验。未覆盖的设备/故障排列仍保留partial，详见[第四轮报告](cet-revision4-release.md)与[验收矩阵](cet-revision4-acceptance.json)。


## 第三轮授权修复（2026-09-25，已生产）

第三轮已上线 `20260924T184912`，父版本 `20260924T041127`，source `f87313909b3d3d12820ec5f07af7d9d9e47a1c10`。完整发布身份与逐项证据见[cet-revision3-release.md](cet-revision3-release.md)。全局历史默认跨全部真题；练习支持一次提交当前范围全部未提交篇，旧快照不变。目录连续加载元数据，宽屏历史按C01右侧工程默认，窄屏移下方。外刊固定裁剪外框，原缩放与3D移入框内，保护规则保持；摘要只在标题悬停/原卡片键盘焦点出现。每日提示独立按上海日和账号在本浏览器去重，累计可见两秒。开屏按实测字宽排版、缓存粒子布局；账号请求与本地存储并行；嵌入说明按容器宽度排版；夜间按钮配色由组件控制。真实局部验证和未验证范围见[cet-revision3-progress.md](cet-revision3-progress.md)，不能将开发环境矩阵或API当作生产视觉全通过。

2026-09-24 CET 第二轮：已发布 `20260924T041127`，父版本 `20260923T161000`，生产 sourceRevision `9682ee7d2f33301edf0f9116ca556266a5740c83`。公网为 `mainland_internal`，与服务器 current/state 一致。新增v3正计时、共享Reader划词、统一下拉、双区开始页、固定范围快照题卡和双列目录；补修普通编辑文章临时记录、手机Menu关闭命中和夜间对比度。32CET/89核心/22AI契约、正式构建、真实生产新旧客户端同步、AI单次计费及服务/备份通过。本机真实Reader日夜桌面/手机已验，公网视觉因浏览器超时未复验，macOS/物理触屏未验。详见 [发布记录](cet-revision2-release.md) 与 [逐项验收](cet-revision2-acceptance.md)。

2026-09-24 北京时间最新图片层修复：`20260923T161000` 恢复所有近视口卡片的原高清图，并让预览与高清共用实际 img 的原 3D 变换；预览不再永久替代高清。用户明确要求图片动效、视觉与高清永不作为优化代价，只有以后用户直接要求才可改变。组件行为、核心回归、构建及公网版本验证通过，浏览器连接不可用，实际视觉仍待验收。

2026-09-23 CET 新流程已发布 `20260923T150500`（parent `20260923T133000`，source `5c2b8dc6925d3ef13a98ffd938c67a474e417199`）：练习与自测创建时固定，练习按篇提交，自测空白开始/固定倒计时/统一提交，精读为提交后复盘或未完成结束。提交快照不可变，旧记录和手动计时兼容，游客认领与账号归档包含活动/提交包/接触记录。132 项回归、生产身份与 API、健康/备份/回滚通过；本机桌面/手机/夜间已看，公网浏览器复查因连接中断未完成。详见 [四六级阅读](cet-reading.md)。

2026-09-23 已发布 `20260923T133000`：会员完整外刊列表的普通卡片直接显示同图 256×192 内嵌 WebP，479/479 个现有有封面的精选已回填，新发布自动生成；所有接近视口或鼠标进入的卡片均加载原高清封面，预览仅为过渡且与高清共用实际 3D 图片层。上版误关展开库存动效已恢复：主推、普通卡和展开卡均保留清晰放大、离开复位/再次进入重播，指针反馈仍按用户偏好；受保护发布检查防止再次关闭。完整目录使用 60 秒本地缓存及压缩 ETag 条件重验；线上双路重复请求 304/零正文、各约 0.45 秒，但双路首次冷目录仍需 17.68/20.44 秒。公开文章返回时按卡片位置恢复。浏览器工具不可用，真实登录快滑、手机、动效与返回位置视觉验收仍开放，详见 [精选图片滚动问题](featured-image-scroll-open-issue.md)。此前商业缺口已用来源优先和调度修正，自动精选仍以 ¥1.50 为硬预算。

2026-09-22 已部署（20260922T083448）后台用户与额度重构：四分区、上海日期筛选、功能/实际模型成本、后台来源、失败与高用量账号。统计区分操作、扣量和调用，未知费用待核算。实现与验收见 [admin-usage-report.md](admin-usage-report.md) 和 product-journey.md。

2026-09-22 已部署（20260922T072500）：统一功能/套餐主备模型、MiMo 直连、当时的60参考目标及其他板块13–17策略（已被10月6日规则取代），¥1.50 硬上限。MiMo 真实及线上连接通过；Jev 无有效密钥，关闭。见 [模型控制说明](model-control.md)。

核验日期：2026-09-22。GitHub `galio111/context-reader` 的默认 `main` 是 ChatGPT 读取当前代码与文档的入口；任务分支仅推送成功不代表默认入口已更新。先读 `AGENTS.md`，再按问题读本文件链接的专题文档。

## 当前版本与范围

大陆生产当前 release `20261002T190651`，parent `20261002T183827`，source `2958b1ccce2ee6b563afb21137eaa593b81617c0`。累计保留词典简洁音标/指定读音、CET PDF 修订与首页 Menu 首次点击修复，以及大陆内部后端、账号/同步、手机划词追问、模型控制与后台用户/额度报表。本轮未更动账号套餐。

用户最新要求是在不增加付费的情况下改善两到三人完全同步使用。已优化 JS 分包与 Brotli 静态传输、各分类首批 SSR 与完整目录渐进获取、封面/二维码/视频加载顺序、手机隐藏吊牌下载及演示视频码率。426 篇目录、原展示排序和阅读字段保留；账号、保存、协议 2 同步及 Admin 边界保留。105 项相关回归、真实首页渲染和构建通过。

三人同步冷启动、查词、阅读和账号同步的分批证据，以及视频连续播放检查，见 [cold-start-performance.md](cold-start-performance.md)。浏览器验证使用真实公网和本机 Chrome 的桌面/手机尺寸，并非多地物理手机。此前 1,000 日活混合负载的成功与失败样本仍保留在 [capacity-plan.md](capacity-plan.md)；它仍是规划目标，不能据此宣称任意网络、任意功能组合均无等待或给出最大在线人数。没有购买带宽/CDN、增加服务套餐或更换付费模型。发布与回退边界见 [release-governance.md](release-governance.md)。

## 产品与架构

Context Reader 帮助中文母语用户阅读真实英文文章。阅读为主；语境解释、独立词典、翻译、生词与 Anki 支持阅读。技术为 Next.js 15、React 19、TypeScript，AI 模型配置以源码及环境覆盖为准。

- 正式地址 `https://context-reader.com`；`/` 唯一首页，`/home-v2` 保留参数永久重定向。
- `app/page.tsx` 服务端读取外刊摘要；`HomeClient` 负责文章、缓存、入口及 Reader 会话；`HomeRedesign` 是当前首页，旧 `BookHome`/`CurvedPageTurn` 仅为遗留代码。
- 腾讯云上海同机运行 Caddy、应用、PostgreSQL 17、GoTrue、PostgREST、Storage 和内部兼容网关。生产 `SUPABASE_URL` 必须是 `http://supabase-api:8000`。
- Vercel 旧完整应用和托管 Supabase 是冻结回滚参考。独立海外 fetch 服务仅处理受约束的公开网页/feed/robots，不承载账号或产品数据。
- 文章、生词、阅读状态、词典和缓存逐条写入 IndexedDB；localStorage 仅保留小型设置/身份/修复标记。旧数据先备份、校验迁移，不要求用户清站点数据。
- 登录完成与后台恢复解耦。协议 2 使用固定快照、opaque cursor、CAS、manifest 和 tombstone；只上传变化对象，恢复可续传。普通同步静默，真实本地写失败才显示备份/重试。

详情见 [architecture.md](architecture.md)、[integration-guide.md](integration-guide.md) 和 [account-usage-plan.md](account-usage-plan.md)。

## 当前产品行为

- 游客路径：Ballpit 品牌开幕 → 五模块录屏功能展示 → 精选外刊 → 正文/网址导入 → 联系反馈。登录用户新开页面进入粒子文字开场后的阅读工作台，途中登录不抢走正在阅读的位置。
- 手机保留少量背景球，明确上滑可对齐功能展示；探索仅直接打开说明，物理吊牌限桌面。普通工具层可拖动停留在 25–82dvh，低于四分之一屏或快速下甩关闭；手机划词解释也开放 AI 追问，局部滚动不串到正文。
- 首页独立查词按 2026-09-15 明确纠偏支持桌面拖动和调大小，不跨会话保存坐标；手机仍为底部面板。该决定覆盖此前固定窗口限制。
- 文章点击词或有意横划/长按短语查询；纵向移动始终是阅读滚动。IPA 和发音属于实际当前词形；流式、完成态、缓存回放保持内容一致。
- 全文翻译只由侧栏内明确动作启动；普通正文使用有界批次、逐块显示和保存。切换工具保留任务和译文滚动，重翻逐段替换而不先清旧结果。
- 保存先保住文章；首次缺有效摘要时才生成，超过 50,000 字符或失败仍可保存。保存后仅禁用的“已保存”，没有摘要重写。
- Reader 原位编辑，保留空段；撤销/重做属于阅读会话。“返回首页”回根来源快照，浏览器 Back 才逐篇恢复。长文只在视口附近挂载交互 token。
- Anki 以稳定 ContextReaderId/历史身份恢复导入回执，防止断线重试重复建卡；新卡需 US/UK 音频齐备。已有卡不被自动批量改写。
- TTS 复用私有 Storage、32 MiB/1000 条进程热缓存和 in-flight 请求；存储瞬断有限重试，写失败后台补存；重启/淘汰期间仍可能重复合成。

## 账号、额度与安全

手机号只是未验证的大陆手机号标识，不发送短信，不证明归属。注册只收昵称、手机号和密码；新密码/主动改密须 8–72 个不含空格的可打印 ASCII 字符、至少一字母和一数字。旧六位数字密码仅兼容登录。可改昵称/密码；自助找回待真实归属验证，不能通过昵称代替。

刷新 Cookie 滚动最长 400 天，但仍受上游会话、禁用、改密和撤销约束。普通退出先成功同步，使用 local scope，不退出其他独立设备会话。会话校验失败进入明确离线受限态，不能变成游客或恢复服务端权限。

- 游客上海日独立池：文章查询 10、独立词典 5、粘贴导入 2、URL 导入 2；缓存、失败、及时取消不扣。
- 注册用户的摘要和全文翻译是独立月池。新翻译任务算一次，缓存重看免费，明确重翻另算；精选预载译文首次点击算动作但模型成本为零。
- 所有登录账号均可见实际余额与北京时间重置点，独立于商业营销开关；会员耗尽不能提示“游客额度”。不完整流不能先结算成功，额度拒绝不再触发重复 fallback。
- 邀请码单次兑换 Basic/Plus/Max 有期权益；线上付款尚未接入。
- Admin 正常入口和 `/api/admin/*` 只认服务器 active admin entitlement，旧密码会话仅恢复用途。密钥不下发浏览器。
- 远程抓取保留固定 DNS、私网拦截、大小/类型限制；详细故障私存，网络/输入错误不算开发错误。

## 推荐与未完成事项

自动精选当前合同：时事、科学、文化、商业每天各至少 14 篇，四板块和总数均不设上限。缺口影响优先级，不排除其他来源；达标后继续发现、审核与发布。每小时分批保存所有已启用且已验证来源的 RSS 链接；06:00 开始付费审核。未处理及技术失败跨日持久保留，技术重试/需要检查与内容拒绝分开记录。v3完整性、图片入桶、正文哈希、48小时审核及新闻7日时效仍必需；240次尝试、120分钟、¥1.50共享硬预算保留，去掉达标后 ¥1 软停止。手动候选和高中标签不变；规则与限制见 automated-editorial.md。

OCR 仅存兼容代码，所有用户入口关闭。短信归属与密码找回、支付、异地备份完善、其余展示录屏素材、实机多端迁移/音频及复杂动效用户验收仍有未完成项，不能据构建通过统称已完成。

首页决定按 [current-decisions](home-redesign-current-decisions.md) → [implementation-audit](home-redesign-implementation-audit.md) → [interview-archive](home-redesign-interview-archive.md) → 历史读取。Lusion 逐帧视觉还原与重复使用体验仍须单独验收。

## 开发、发布与 GitHub 同步

使用 `scripts/new-task-worktree.ps1` 创建独立 `codex/*` worktree。生产从当前 accepted source 累计集成，构建、关键测试、契约检查后通过固定服务器发布入口；只重建 app/caddy，公网精确版本及相关回归通过才算部署完成。

完成验证后自动提交任务分支，并将累计接受版本与文档合入默认 `main`，普通非强制 push 后用 `git ls-remote` 验证远端 main 等于审查提交。保留并发分支，不上传日志、缓存、发布包、密钥和共享目录未完成改动。不以推送代替生产验收，也不以生产上线代替 GitHub 同步。


## 智谱备用模型（2026-09-19 已上线）

DeepSeek 保持首选；查词/划词及全文翻译继续默认 Flash，其他模型配置不变，不做 Flash/Pro 互切。共享服务端 transport 在繁忙、连接失败、空响应或 6 秒没有首段有效输出时转智谱 `glm-4.5-air`（关闭思考）；非流式请求以完成响应为超时边界。故障后进程内避开 DeepSeek 30 秒，取消不触发备用，复用原扣费动作。已显示内容不拼接另一模型，保留结构化补救/缺失段落续译机制；独立词典中途断流仍可能需要重试，不能承诺所有故障完全无感。release `20260919T230100`，parent `20260919T223456`，source `f012229a94e660799eb3de0df4286e2e5ca8d6da`；公网版本、强制故障下两类真实流式请求与各扣一次额度、账号同步、Admin、健康、备份恢复和回滚镜像均已验证。

后台账号面板在“每日运行情况”下显示“智谱备用调用”，按最近 30 个上海自然日的执行账本统计调用、成功/失败、token 和成本，列出最近 100 条智谱记录。点击“刷新数据”更新；此统计不声称覆盖尚未写账的失败连接尝试。

上述后台展示已由 release `20260919T232800` 上线（parent `20260919T230100`，source `5fa612eb68836158d5605f9c5fc4c703a14dc4e5`）；管理员接口实测显示两条成功的智谱验收调用，普通登录阅读核心三项接口保持 DeepSeek Flash 成功。




2026-09-21 为已授权的无费用上限 35 篇试验日（此前 ¥3 上限已撤回）；今晚不测试。邮件分列 Jev/DeepSeek、专门验证费及扣除验证后的成本，并报告模型间一致率与缺陷样本覆盖。完成试验且通过逐项门槛的 Jev 高置信判断次日起独立使用；不确定、未通过项及分类/难度/实际图片/修复仍保留 DeepSeek。样本不足不宣称可替代。日期外原 ¥1/日限制保留，等用户看邮件调整。

## 2026-09-22 本轮体验补充

重音 Latin 单词统一支持划词/查词/发音/追问；首页封面响应式 WebP、录屏提前加载；每日更新两秒提示按同账号同浏览器北京时间去重；Admin 增加今日划词与独立查询模型请求、失败、Token 与估算成本。独立任务分支 reader-media-0922，发布验收见 product-journey。

本轮已上线 `20260922T070500`（parent `20260921T083200`、source `44803366cdbe9419c2644ad9e1a71c26bdfd2316`），接口、缓存、健康与备份恢复通过；浏览器连接超时，视觉体验尚待用户设备复验。

### 四六级阅读题库本轮接入

首页真实资源切换与 ReaderView examSurface 已实现。本轮全来源扩库为149套（四级73、六级76），覆盖2013–2026来源中可用考次，596个阅读题组、4470题；96套新增，原有53套内容/ID保持。缺答案4套排除、共用阅读去重；详细名单和来源勘误见 docs/cet-source-audit.md。目录分批、单卷按需加载，原始PDF/OCR文件不进入网站。已上线20260927T031000（父20260927T030500，source b3cc5589002eb02e37ac1a802961f16ae9aec194），真实提交全部/云端回读/同步后回看与桌面手机宽度验收通过，详见 docs/cet-full-archive-release.md。


## 2026-09-22 外刊与真题切换修复（已上线，视觉待确认）

用户确认图片动效仅在“真题 → 外刊”后失效，要求优先恢复原效果并检查整条切换链路。原因是资源切换重建卡片，但原观察器只依赖分类与文章 ID；原 scale(.90) → 1、520ms 曲线、双帧准备和离开重播均保留。修复重新绑定网格与桥接区观察器；图片在开场结束后有界预备前四张，其余提前 1200px 准备，图片真正加载后才释放缩放起点，移动端两列使用匹配的 sizes。应用专用持久图片缓存避免发布后全库重新处理。切换关闭悬空偏好面板、取消未完成分类切换，真题筛选保留且旧请求中止，返回真题首页恢复进入位置。浏览器连接故障，实际视觉验收仍未完成，不以自动测试替代。近五年扩库已整理为 53 套；缺答案、缺完整题序和共用阅读映射分别记录于 data/cet/coverage.json。

已上线 `20260922T153000`（parent `20260922T133000`，source `4ae326b46bb21ec85b2bdebcf1889bb9af9583b5`）。119 项关键/CET/切换回归、7 项用量报告测试、正式构建和发布契约通过。公共身份与大陆后台一致；签入查词及句译、词典、两段全文翻译均成功且执行模型为 deepseek-flash。账号同步、恢复 Admin、七服务、16 表隔离备份恢复和当前/父回滚镜像通过。图片卷挂载正确，四张既有 768px 图片在应用重建后的八次请求均 HIT，约 0.185–0.362s（仅网络样本，不等于页面可见时间）。仅重建 app/caddy。

## 五年题库发布验收

已发布 `20260923T003000`（parent `20260922T153000`，source `c56e9783e8bcd482ccd670b44099d03b1a9d6d16`）。104 项核心/CET/切换/用量测试与 15 项路由/回退测试通过，正式构建和发布契约通过。公共身份确认为 mainland_internal；登录后分页完整返回四级 25 套、六级 28 套，53 套正文逐一通过四部分、30 题及答案解析校验；游客每级六条且旧卷匿名访问 401。protocol-2 同步写入回读一致。真实查词含原句译文、独立词典、两段全文翻译成功，三项均为 deepseek-flash 且各一次 quota_units。七项服务、恢复 Admin、16 表隔离备份恢复、当前及父版本镜像检查通过，仅重建 app/caddy。图片缓存卷保留，四张 768px 图片均 HIT（0.262–0.464s 网络样本，不等于页面可见时间）。临时 QA 账号按 id/昵称/创建时间删除，用户和云端对象均归零。浏览器连接超时，正式站动效视觉复验仍未完成。

2026-09-23 用户截图证实精选外刊列表快滑时有封面的卡片仍出现灰框；远距离预加载和较小预览均未达到目标。现有 256×192 同图预览、普通卡片免高清请求、目录缓存及返回卡片定位已发布。地址 200、预览字段覆盖率与 304 均不能证明真实登录冷缓存、手机滚动与 Reader 正文图片的主观体验；首次并发目录的 17.68/20.44 秒仍不达用户零等待要求。详情见 [featured-image-scroll-open-issue.md](featured-image-scroll-open-issue.md)。


CET 暂停划记/题目翻译已生产（20261002T225700，parent 20261002T202624，source ae4ece526668fa14bc1636445821f98291e500ae）：暂停仍能新增、改色、删除本次自测划记，已提交只读；长句越界松手与句尾标记渲染已修正。全文翻译覆盖当前篇正文、题干、选项和词库，历史使用冻结题目。下划线2.5px/.24em间距。发布身份和实测边界见 `docs/cet-mark-translation-release.md`。

## 真题历史与文章查词显示（2026-10-03）

历史显示日期时间、答对题数和已提交/未提交筛选；题库版本/快照内部说明不再进入用户结果区。文章查词以独立显示队列平滑批量到达及结构化备用结果，缓存立即回放；取消、低动态与可见文字权威保持。已补服务端分阶段耗时记录。两次修复前公网采样均正常流式（首段 930/411ms），不能据此认定用户那次故障来自网络或模型；实际首字等待仍受上游影响。发布状态见 [本轮记录](cet-history-stream-release.md)。


## 2026-10-05 自动精选供给与成本

已接受20261005T131000，parent 20261005T124000，source 570bdbb13dd4d7876ed0ac231bee42fa99af9a74；公网mainland_internal身份一致。今日58补齐61篇（时事16/科学17/文化15/商业13），新增3次审核¥0.006604，全日103次/¥0.470085，无未知预留。SMTP接受完成邮件，count61，timestamp1791176972485；不等于收件箱送达证明。明日6日06:00运行，实际结果仍待观察。152回归、本地/服务器构建、九契约、出口审计、真实登录核心Flash/协议2/Admin边界/三文章回放及图片200、健康/23表备份隔离恢复/父镜像通过；仅app/caddy重建，后台服务启动时间未变。QA身份及账单按精确条件清理。重复cron和定时器未增加费用或重发邮件。 修复20秒图片核验被25秒直连耗尽的问题，The Conversation恢复、Guardian扩展五商业分栏；ICN/Nieman确定页面募捐导航模块清理保留完整正文/图片/401词/v3门槛。同内容通过缓存不足48小时，held七天，过期缓存新闻先拦截；只在来源耗尽且有剩余预算/次数/处理时间时上午再补位一次。日常/补齐/历史候选分别计费，仍共享预算。 4日¥0.555424含按用户要求批处理历史候选¥0.308713。详见 [当前证据](editorial-efficiency-20261005.md)。

## 单独查词发音当前边界（2026-10-08，已生产）

用户明确普通词应与划词翻译共用原路径，最初只要求区分词性异读。现按每个口音判断：读音一致则发送 Reader 的 text/accent 请求；只有同口音多读音才提交当前行 IPA。此前全体 US 强制 IPA 已被纠正，全 CMU 词库候选未发布并已撤下。音色与0.9语速不变，预加载、点击和免费历史回放保留。共享服务端保留已核对默认值，lever C、peg D、humiliate B 的普通请求精确复用用户接受录音，显式变体仍优先；不是全词库自然度保证。

当前累计版已生产接受 `20261010T105000`，parent `20261010T101400`，source `5f12251e9752fb1ecf55db613e247bc702dffa4b`。公网 `/api/connectivity` 精确返回该身份及 `mainland_internal`。原普通词播放边界继续生效，当前验证见 [发音边界与证据](pronunciation-consistency-20261008.md)。


## bass 义项异读修复（2026-10-10，已发布）

用户已确认四段 US/UK 音乐 /beɪs/、鱼类 /bæs/ 样本能清楚区分。按读音与含义分组，音乐名词与形容词合并；旧历史中的错误贝斯音标按释义修正，无需新查询。移除多词头说明，统一跨行停止播放与旧请求失效。普通词仍走 Reader 路径，0.9 语速及之前接受的 lever/peg/humiliate 录音不变。详见 [当前发音边界](pronunciation-consistency-20261008.md)。

已生产接受 `20261010T101400`，parent `20261008T220600`，source `9935dd782623c0305cc7caa57c7b1ab8666beeae`。公网 `/api/connectivity` 精确返回该身份及 `mainland_internal`。 四段 bass 原录音 SHA256 精确一致；43专项/90核心/九契约/单次计费回退、本地与服务器构建、真实浏览器、核心 Flash/账户/免费历史/协议2、Admin与备份恢复通过。

## faction 美音诊断（2026-10-10，已发布）

旧原始文本请求在供应商端可独立复现缺失 /f/ 和额外声音，正确 CMU 配原拼写也未消除；换中性文本后用户确认 B 完整、正确且自然。共享服务保持 Amanda/0.9，正式普通/显式请求均精确复用 B 原字节，英音与其他接受录音不变。供应商内部分词/发音/声学模块不可见，不伪称已确定具体模块。详见 [诊断](faction-pronunciation-20261010.md)。

已生产接受 `20261010T105000`，parent `20261010T101400`，source `5f12251e9752fb1ecf55db613e247bc702dffa4b`。公网 `/api/connectivity` 精确返回该身份及 `mainland_internal`。44专项/90核心/九契约/一次扣费回退与构建、真实浏览器和签入核心Flash/会话/同步/Admin/健康/备份/父镜像通过。其他接受录音与英音保持，diffuse仍不宣称通过听感验收。

## 站内单词 UI 接入（2026-10-10，已发布）

站内单词 UI 已接入：Design Lab 单卡/侧栏/底栏与统一弹窗；复习按每日预算选择旧词（默认 40），新词无目标，先完成安排的复习再学新词。5/10分钟是可改的短期 Again/Hard 步骤，长期 FSRS 保留。奖励先存待领取，再点击入账；连续日为完成安排复习+至少5首次完成新词。galio 已迁移965个历史词（908已学、57未学）和6345条作答，合并原站内201词后共1166词可用；原7条作答保留，复习上限100、奖励和连续天数不补发。退休用户入口，保留历史数据。


已生产接受 `20261010T153500`，parent `20261010T151700`，source `e4000f13a5438eeb714176cfb3b53bd615fe4feb`。首轮接入为 `20261010T151700`，parent `20261010T142500`，source `329d0650c6f655fbc5771452e9b495a4e4535e21`。39文件累计接入+2文件快速确认修正均经稳定发布入口；公网返回精确身份及 `mainland_internal`。真实答题/领取、日夜界面、Flash核心/单次扣点、Admin/同步、35表恢复与父镜像通过；快速确认自动等待后重试。详见 [学习UI证据](study-ui-20261010.md)。

套餐页采用主站浅灰蓝和品牌胶囊，Basic/Plus/Max 三栏、免费独立一行，月年控件与费用/订单仍共用 BillingPage。年付节省额读取真实配置计算，支付 readiness 仍由服务端控制。已生产接受 `20261012T201305`，parent `20261012T161101`，source `491f29761540d42314e6cc435b28788b3c04c0b5`，公网身份和真实浏览器/核心/账户/运维通过。当前实现与验收见 [套餐页设计](pricing-design-20261012.md)，用户最终视觉确认待进行。

正在背队列及 gggg 的 1,724 词/3,622 次评分导入已于 `20261012T213932` 上线，证据见 [专门记录](cet6-learning-20261012.md)。短期步骤优先，等待时可继续复习/新词；首次毕业才计当天新学。词典完整结果只读回放，生成由授权 Codex 子代理完成，无网站供应商请求。

## UI 工作台点选修复（2026-10-13，已生产）

正常操作与选择组件独立；选择不触发业务，清单自动打开对应状态，并在画布可见后清除无关遮挡弹窗。胶囊原版已加入 Galio（运行时 7cd7c1c，偏好文档 cb00895），替换效果独占动效、恢复原样完整；编辑器默认跳过开场，只在重播时显示。正式身份、覆盖和剩余验证边界见 [设计工作台](ui-design-studio.md)。用户最终观感仍待确认。


## Study calendar-day inventory (2026-10-17)

Daily review budget defaults to 40 distinct scheduled old-word reviews (1–300 configurable). Unfinished Learning and Relearning carry over at their existing due times. New words and resumed short steps use no new old-word slot. A word admitted as an old review today keeps its slot through all retries and undo. The same Shanghai-day plan is retained across refresh; answered/undone words reserve their slots and lowering the limit never deletes history. One fifth of available slots is reserved for oldest due dates; remaining slots use ascending FSRS retrievability, then due/id. This is a workload heuristic, not a modified or clinically validated memory algorithm. Unselected cards retain their true due and memory. New-word ordering/mixed thresholds are unchanged. Completion hides backlog behind details; explicit extra adds ten slots for this day only. Raw due forecast remains uncapped inventory. `study_start_day_budget_v6` reconciles plan membership under the existing account advisory lock, preserving old RPCs and reward classification for rollback. Offline answers remain receipt-first and are never discarded to force a numerical cap; independently changed plans on disconnected devices can exceed the budget on reconciliation. See [budget implementation and acceptance](study-budget-20261028.md).

## 2026-10-22 document import increment

Text PDF / Word `.docx` import is implemented on the real HomeRedesign → HomeClient → Reader path. PDF.js preserves original pages with text-layer selection; docx-preview preserves Word layout with browser-pagination limitations. Private account-owned files, stable page/block IDs, My Articles sync, existing lookup, explicit adjacent translation. 20 MB / 150 PDF pages / 300k extracted characters; scans and legacy `.doc` unsupported. Current release/evidence: `docs/document-import-20261022.md`.

Accepted `20261022T180600`, parent `20261022T175300`, source `f6b074db224531f15eda49646e7a1f4b2048db68`. The supplied 11-page SCMs paper is in gggg's My Articles with all 184 translations. Fresh-browser replay, refresh, source integrity and account isolation passed; replay made no new translation request. Late cloud caches now refresh an already-open Reader without changing active jobs or account isolation.


### PDF fidelity and translation scope (2026-10-22 correction)

User requires the complete original PDF, including images, figure labels, annotations, font sizes and page layout. The correction renders source pages with selectable text, retries original loading without substituting plain text, and separates fit width from actual 100%. Translation selects academic body content; captions are optional, with Chinese-first reading, source comparison and page navigation. Saved source blocks and historical caches remain unchanged. The supplied paper has 51 body blocks and 6 captions; 127 metadata/reference blocks are excluded from translation, never from original display. Current production is `20261023T185600` (parent `20261022T223000`, source `7442855c98f63070ee083f675cb7c0151d1d1ff9`). The existing gggg article was repaired after actual cloud metadata loss was reproduced. Server sync now protects its original source from older serializers; real-account 11-page rendering, lookup, 51/6 cached translation replay, refresh and mobile-width checks passed. Current evidence: `docs/document-import-20261022.md` (relative to repository root).




PDF/DOCX only: single-click is inert; double-click and dragging select complete words. Up to five lexical words use normal explanations; longer selections translate only, with optional source comparison. Punctuation-only selection is ignored. PDF glyph-aligned highlights and submitted text share a range. Exact whole-block translations reuse existing caches, partial selections translate independently. Originals load in parallel with the PDF runtime/worker and use a bounded, account-scoped 40 MB local cache. Ordinary articles are unchanged. Public gggg validation passed; one sample was 2.7 s for a new selected passage and 5.5 s for a cached full reload with no original re-download. The earlier 22.9 s measure included article-list waiting. A separate repeat measured 14.0 s from file click to first page and 2.2 s cached reopening, but also captured intermittent React #185 in the homepage daily-notice callback; no clean-run or universal fast-first-open claim is made. Current source `7442855c98f63070ee083f675cb7c0151d1d1ff9`, parent `20261022T223000`. The Safari Word mouse-selection repair is accepted as `20261023T185600`; real-account WebKit double-click, repeated dragging and cross-line translation now pass while the original script-disabled sandbox is retained. See [document reading evidence](document-import-20261022.md).

2026-10-28 document fixes are production accepted as 20261028T223400 (parent 20261028T074000, source cf4bec029aafe69c0d8dd8fbb58fb591a2c26dea): 83 body blocks in the actual Wiley paper versus 307 before, 4,000-character translation background, target-only output, finite loading waits, blank-margin selection and compact PDF container. Three-sample cost projection is about CNY 0.30 for 83 calls, not a measured full bill. Public Edge selection/compact width/no auto-generation, three real Flash routes, account/Admin boundaries, health and 40-table restore pass. Full-paper cost remains extrapolated. See docs/document-translation-cost-20261028.md.

PDF 全文翻译：同页未完句的提取碎片仅在翻译目标层合并，不改原文、划词定位和保存段落。文档与普通文章共用每批最多 10 段 / 5,000 字符，仍逐目标流式保存并仅重试缺失部分；文档背景最多 4,000 字符 / 24 段。旧逐行缓存保留，合并目标使用独立缓存身份。用户要求任务结束主动更新修改记录、当前状态、验证边界与长期记忆。生产 20261114T000312（parent 20261112T121900，source 9ce4be095085b83915ca67a578fb3bd31c44ec1a）已完成该修复；galioo 实际论文 178 目标已重翻并云端回读确认。完整验证边界见 docs/pdf-translation-batching-20261113.md。

2026-11-14 PDF 句译完整性已接受生产 20261114T110530（parent 20261114T104730，source 6b59d910fa35785ea4cb8f876eeee0da82efc4eb）。原生 PDF text-item 几何稳定双倍行距和正常/斜体混排上下文；保留偏移的句界处理缺空格及科学属名，两路共用完整目标句，避免 500 字符裁掉所选词。新解释带 sentenceContextVersion=2，旧长句残缺缓存保留但不复用或 Admin 预载，长键同步沿用现有 SHA-256 封装。galioo 原始 PDF 的 kinetics/efficacy 在最终生产首次选词和刷新重开均对应完整 332/514 字符句，完整中文缓存回放零新增模型请求、零页面错误。50 项相关/90 项核心及构建通过；仅 app/caddy 重建、五个后端不动、41 表备份隔离恢复及健康通过。全文翻译和原文件不改；物理手机/所有 PDF 布局与用户最终视觉确认仍有验证边界。见 [完整记录](pdf-sentence-completeness-20261114.md)。


## PDF / Word 画笔

PDF/Word 原文工具栏增加画笔开关和撤销划线。开启画笔时复用现有鼠标/触摸/键盘选区通道，但拦截查词回调，在选中文字下画红色下划线；关闭后恢复查词。标记按账号/文档保存在本机学习数据库，以页内归一化坐标覆盖呈现，缩放和重渲染后重画，不修改原件或文章块。此版不进行标记云同步，也不把标记写入下载原件。 验证和发布状态见 [画笔记录](document-pen-20261114.md)。


文档 AI 问答连续性：移除客户端、接口和服务端归一化的最近 4 轮限制。传入本篇历史（最多 512 轮），通常历史全文保留；超过 40,000 字符预算时，较早回答用明确标记的首尾节选，优先保留最近 8 轮，原始历史不改写。系统提示要求理解代词、承接既有解释并纠正旧回答错误，最后一条用户消息仍是当前问题。此为有界上下文，不是无限记忆或跨文档聊天；不新增付费总结调用。回归涵盖超过四轮的实际模型消息和长记录预算。


## PDF / Word 划线与缩放定位

PDF 新划线只测量实际选中的叶子文本范围，以原生 PDF run 基线确定高度，避免嵌套元素框重复和混合字体的文字框底边偏差。已有 PDF 标记在显示时按原生基线校正；PDF/Word 重叠笔画在显示层取并集，同一行有实际间隔的独立选区不连线，跨页、跨行和跨栏不连线。逐笔原始记录保持不变，撤销仍按原笔画操作。缩放定位沿用原先的阅读点保护和主动导航取消机制。 当前验证与发布状态见 [修复记录](document-pen-zoom-20261114.md)。


下划线复发修复已发布：生产已接受 20261114T214500，parent 20261114T180530，source aa73df4272528d5d20b3edfb31862da08182dbc3。上一版仅处理单笔片段，用户仍反馈重复红线；本版用 PDF 叶子文本范围和原生基线定位，旧标记显示对齐、多笔重叠取显示并集，原记录/逐笔撤销及阅读点缩放保护保留。21+90 回归、本地/服务器构建、发布契约和 6 项公网核验通过；本轮浏览器入口不可用，实际论文/手机视觉待用户验收。

## DOCX 图文排版与页目录

DOCX 裁剪图使用固定尺寸且 overflow:hidden 的渲染容器，图片按 srcRect 的保留比例定位于容器内，避免 docx-preview 的中心缩放把图像画到正文上；源文件、文章文字与原有分段不改写。页工具栏增加当前页/总页数、输入页码跳转及可点击页目录。PDF 按原页；Word 长流式区段按网页纸张高度划分阅读页，目录明确提示其页码由网页排版计算，不承诺与 Word 软件的自动分页相同。页面跳转解除旧缩放锚点并在新位置建立短期定位保护。 验证及发布状态见 [图文与页导航记录](docx-image-pages-20261114.md)。


生产已接受 20261114T223628，parent 20261114T214500，source c4209dd8a5acb311598295451fb25ca7ead27111。 26+90+8 回归、构建与公网检查通过，真实 Word/PDF 图片和页跳转视觉待用户验收。PDF 原页，Word 网页排版页码；原件及问答/翻译缓存不改写。详见 [状态与证据](docx-image-pages-20261114.md)。


## 正常阅读的请求频繁误报

正常阅读与中间件 HTTP 计数已分离，保留账号/用量账本和 AI 并发保护。生产日志发现学习后台 local_revision/local_refresh 请求占满共享 120/minute，使正常查词/发音遭到 429；不应解释成站主手动请求太多。Study 另桶，焦点刷新合并、失败遵守 Retry-After、关闭不再轮询，耐久答案仍后台发送。旧双路 20/minute 和共享 500/day 阅读限制不再适用。发布和实际验证见 [状态](personal-reading-rate-20261115.md)。

生产已接受 20261115T103832，parent 20261114T223628，source 4caf9a1c17691cda8053804659d4215c43a1d9ca。 新版后台焦点刷新合并并尊重 Retry-After；178 项架构（含核心90）通过，公网520次无模型突发及 Study/普通计数耗尽隔离检查通过。实际三项 AI 功能、健康、备份与持久容器检查通过；真实浏览器刷新后的连续使用待观察，另两项旧额度诊断测试失败独立记录。


## PDF / Word 三色画笔

已新增红、蓝、黄三个颜色按钮；选色即开启画笔，新笔画保存当时颜色。旧记录默认红色，已画内容不因切色而改变；撤销、账号/文档隔离及原生基线/缩放保持。绘制按原顺序，同色相邻笔画合并，异色保持边界。记录/验证与发布状态见 [三色画笔](document-pen-colors-20261115.md)。

生产已接受 20261115T130457，parent 20261115T103832，source 4784f095432205ec35d01786f432f6ae8a40aef5。 24+178（含核心90）+8 回归、构建及7项公网检查通过；每笔颜色本机保存，旧 v1 缺省红色。实际桌面/手机外观仍待确认，原件和问答/翻译/发布数据保持原协议。

扩展联网问答 1.2.0 已获用户授权使用 DeepSeek 付费搜索（2026-11-15），复用现有密钥，支持人物/事件、来源链接和连续追问；语法问题可跳过搜索。已发布为 20261115T195040，真实人物、事件、近期新闻、连续追问与语法免搜索通过；不使用智谱搜索。Chrome/Mac 实际视觉未验，继承的学习同步 CI 用例失败单独记录。

健康区通过现有 Intervals.icu 连接同步每日健康与运动，保存上游原始 JSON、可下载的运动文件及站主导出的华为原件。数据范围、回查周期和独立 Dot 授权见 docs/personal-workspace.md。


站主登录后直接打开 /experiment，进入或刷新时定位到日志末尾。实验日志以单份文档保存并沿用 Word 修订交付协议。Dots 的 experiment 分组按顺序分页返回全文。Windows 独立计划任务每五分钟同步一次，ClawBot 本机插件负责 %%% 的两分钟照片归档。
