# 在另一台电脑继续开发

Context Reader 的主站是 https://context-reader.com。GitHub 保存已提交的代码、验证记录和项目决定。线上数据库保存站主数据。新的 Codex 对话从仓库内的 AGENTS.md、本文、docs/product-journey.md 和 docs/gpt-brief.md 接手。对话原文、未提交的编辑、登录会话和私钥由各设备或对应账号单独管理。

## 首次设置 Mac

1. 安装 Git、Node.js 22、Python 3.9 或以上及 Codex。用自己的 GitHub 账号登录 Git 客户端并取得推送权限。如使用 GitHub CLI，执行 `gh auth login` 和 `gh auth setup-git`。
2. 克隆 `git clone https://github.com/galio111/context-reader.git`，进入 `cd context-reader`，运行 `npm ci`。在 Codex 选择这个文件夹。要参考完整设计库，使用同一账号克隆私有仓库 `gh repo clone galio111/galio-design-library ../galio-design-library`，阅读其中的 agent/PREFERENCES.md、agent/USER-BRIEF.md、content/feedback.json。
3. 站主这台 Mac 的部署公钥已登记，可直接继续第 4 步，保留现有私钥。仅在为新设备首次配置时，在新设备生成专用 SSH 密钥 `ssh-keygen -t ed25519 -f ~/.ssh/context-reader-deploy -C context-reader-mac`，设置口令并用 `ssh-add ~/.ssh/context-reader-deploy` 解锁。只将 .pub 公钥交给已有服务器管理权限的设备，添加到部署用户的 authorized_keys。复制 `cat ~/.ssh/context-reader-deploy.pub` 的整行输出，交给已授权的 Windows Codex 并指定“把这条 Mac 公钥加入我网站服务器的部署账号”。只做一次。公钥加入前，可以在 Mac 修改、构建和推送代码。
4. 在 Mac 的 ~/.ssh/config 添加以下条目，部署服务器可使用主站域名。服务器 Ed25519 公钥指纹为 `SHA256:f96wZRVePoLAjh6gy4S1VoFTgksRZt0xSlydSgpoYww`。核对指纹后执行 `ssh context-reader-prod true` 检查连接。

```sshconfig
Host context-reader-prod
    HostName context-reader.com
    User ubuntu
    IdentityFile ~/.ssh/context-reader-deploy
    IdentitiesOnly yes
```

5. 从仓库执行 `python3 scripts/personal-release.py`。它核对正式域名、SSH、线上父版本与本地 Git 历史，打印待发布文件。运行此命令不会发布。应用运行密钥继续由服务器从上一正式版本注入。

## 每次开发与发布

开始时 fetch，再从最新 origin/main 开独立的 codex/ 分支。跨设备接力前先提交并推送。下一台机器 fetch 后切到同一分支。明确记录已验证、待验证与生产版本。不要复制整台电脑的 Codex 配置或生产环境文件。

执行 `npm run test:architecture`、`npm run test:critical`、`npm run verify:release-contracts`、`npm run build` 和本次相关回归。Node 版本与 ops/mainland/Dockerfile 保持一致。生产账号的数据使用既有私有验证流程。本地无后端凭据时可以构建和测试登录边界，数据页面需要本人授权的环境。

完成提交后先运行检查命令。审核列出的差异，再运行 `python3 scripts/personal-release.py --deploy 完整候选SHA --expect-parent 线上父版本号`。脚本使用两个干净的临时 Git 工作树打包，检查 SHA-256，再走服务器既有稳定发布入口及全局锁。确认主域名 /api/connectivity 返回新版本并验证受影响业务，再合并推送 main。若生产父版本先变化，先整合并重新审核。

## 背词同步

同一账号的复习安排、出词顺序与切词动效在设备间同步。打开背词页先显示本机进度，同时核对账号记录；有未上传的离线答案时先确认送达，再更新计划。词条内容相同的设备只需接收变化后的学习状态。旧版单机保存的顺序和动效作为当前设备的初始值，重新点选后即写入账号。

## 个人站边界

站主沿用数据库中待办工作区绑定的唯一账号。私人首页、英语、学习、论文、待办和健康共用同一权限。Chrome 扩展继续使用原安装包、连接及收藏协议。站主登录和退出保留，注册、其他账号访问及切换已停用。原账号数据保留在数据库里。站主在已联网设备登录后可继续使用原有本地学习存储。

站主在 /connections 签发、替换或撤销 90 天只读连接码。在主账号的 Dot 中要求定期访问 /dots，首次通过其私密登录窗口输入连接码。只读页每次请求都读取已同步的服务器数据，顶部标注读取时刻与上海日期。首页列出当天实际复习的词与次数。各资料组提供可翻页的完整记录。待办含计划日期、截止、必做或选做习惯与实际完成时间。心愿和灵感分别分页。每日任务单独计算当期状态与待补日期。历史完成时刻缺失时留空；新记录保留完成时的规则快照。复习记录关联当次回答、FSRS 等级、原句、释义、调度前后状态及当时的下次到期时间。阅读器从这一版本起记录每次实际显示的查词结果；独立词典逐次保留可见查询。旧的阅读日证据及同步解释缓存分别标明来源。文章、笔记、文档问答、论文正文、批注和按天日记均可展开。论文 DOI 来自确切元数据或文首标记，未能确认留空。/dots?archive=journal 可按日期找全文。睡眠需额外勾选。新专区须在 lib/personalSections.ts 声明对应只读数据组，并给 /dots 实现数据查询。站主要求日记默认纳入；附件原件仅站主可下载。网站采用按请求读取；服务器写入完成后下次访问可见，离线学习要等账号同步。Dot 的定时访问由主账号的 Dot 保存任务，授权码本身不创建巡检计划。

## 普通 ChatGPT 只读 MCP

在 ChatGPT 网页的 Plugins 中添加 HTTPS 服务器 `https://context-reader.com/mcp`，认证选 OAuth。ChatGPT 通过公开元数据发现注册、授权和令牌端点。首次连接在站主登录页选择允许的健康、待办、学习和日记类别。站主可在「数据连接」单独撤销普通 ChatGPT。Dot 沿用自己的授权。

工具按提问读取当前服务器记录，返回读取时间、上海日期和来源链接。支持每日健康和运动、7/30 天健康趋势、待办及完成、日程、每日复习和按日分页的日记文本。身体数据另带上游最近检查时间。MCP 工具只有读取能力。部署时先应用 ops/mainland/chat-mcp.sql；OAuth 使用绑定回调的客户端注册、S256 PKCE、单次授权码及轮换的刷新令牌，最长授权 90 天。

普通 Chat 可使用 Chrome 读取已登录的个人站页面。在 ChatGPT 的「个性化 → ChatGPT 自定义指令」中，可限定普通 Chat 在收到私人资料提问时只读对应浏览器页面，使用醒来日期和实测值。保留所问专区的已登录标签页，网页未打开或未解锁时，回答应说明读取范围。在新的普通 Chat 直接提问和在同一对话换日期追问均已验证。Chrome 读取取决于浏览器页面的登录和解锁状态，独立于 MCP 授权。Work 可直接使用只读 MCP，普通 Chat 单独调用 MCP 在实测中仍会中断。每日健康的 MCP 文本含测量值和单位，区分零值与缺测。

## 日记与本机同步

首次进入日记需独立数字密码。切后台遮住正文。同一标签页离开未满五分钟返回或刷新，服务端核验站主和访问凭证后免重输。过期或服务重启后需重新输入。左上角按全部日期统计正文中的字母、数字和汉字等字符及图片出现次数，忽略空白与标点，实时计入当前草稿。删除图片按段落和出现位置更新 Word 与网页，保留旧版本文件。大尺寸 JPEG 上传前可能缩小到长边 2560。服务端配置 JOURNAL_PASSWORD_VERIFIER（随机 16 字节盐和 scrypt 32 字节摘要的十六进制，用冒号分隔）。页面、目录、写入、附件和 Word 原件受保护。已授权 Dot 和配对的 Windows 日记任务各自使用独立授权。

/journal 按月收纳每日文档。目录、日期选择器和「写今天的日记」都在当前纸面切换日期。日记与实验日志只固定一行搜索栏。更多菜单可返回首页、插入图片或导出 Word，手机日记的日期目录也在这里。输入关键词可跨日期检索已保存的正文，结果按日期倒序并显示命中片段。点选日期跳到正文命中处，或用上一个、下一个浏览当天其他命中。停笔约 0.75 秒自动保存并加入 Word 回写队列。切换日期或从菜单返回首页时会先保存，保存失败保留当前草稿。两处正文均可直接粘贴剪贴板图片。续写区按光标位置分开图前、图后文字，既有 Word 段落的图片插在该段之后。单图可传 32 MiB。过大的解码图像会自动缩放，图片嵌入 Word 原件，获授权的 Dot 可从相应文档的图片目录分页读取。「导出 Word」仍可下载当前草稿。

Windows 后台任务 ContextReader-PrivateJournal 每五分钟核对一次。在 Windows 登录、联网且当天 Word 已关闭时，任务会在原日记根目录的 年/月/YYYY-MM-DD.docx 创建或更新当天文档。它沿用原件里的照片、视频链接和嵌入对象。直接修改并保存 Word，或由 ClawBot 更新该文件后，下一轮会上传到网站。睡眠和离线期间的网页修改由服务器保留；本地修改保存在 Word。接收回执只更新同步进度，网页打开的同一天可继续编辑。月度和年度汇总由 ClawBot 管理。

初次配置先应用 ops/mainland/personal-journal.sql，再应用 ops/mainland/personal-journal-word-sync.sql，安装实验日志表后应用 ops/mainland/journal-picture.sql。把 ops/mainland/receive-journal.py 安装为 root 所有的 /usr/local/bin/context-reader-journal-receive，同目录安装只读的 journal-word-template.docx 和 journal-word-template.LICENSE。网页先写的每日 Word 使用带内置标题样式、页面尺寸和图片关系的空白模板，供 ClawBot 继续追加。配对的 Windows 公钥沿用 restrict 和这个固定命令，可上传每日快照、读取待回写的日记并确认送达。Windows 需要 Python 3.9 或以上和 OpenSSH。首次安装运行 scripts/install-journal-sync.ps1 -DiaryRoot 本机日记根目录。升级已安装的任务时，在 Windows 执行 scripts/install-journal-sync.ps1 即可沿用原目录、密钥和五分钟计划，并立即触发一轮同步。旧任务升级前仍然只上传。

同步状态保存在 LOCALAPPDATA 下的 ContextReaderJournal。普通日记和实验日志都支持合并可核实的并行追加。网页续写期间若 ClawBot 在原 Word 末尾添加文字、照片或日记视频，客户端会重新拉取最新修订，按上次确认的文件摘要还原共同版本并核对已有内容。服务端在写入前再次核对修订号和共同版本。合并后的 Word 安装成功才会确认送达。旧回执和网络中断可在下一轮重试。升级时先更新 ops/mainland/personal-journal-word-sync.sql 中的 sync_personal_journal_word，再更新配对设备的普通日记脚本。若两端改动无法确认为追加，任务会保留本机原件，并在旁边写出带「网站修订」和摘要的 .docx 供核对。需要合并时先另存本地原件，把网站修订副本复制为当天文件，待下一轮确认后再在当天 Word 中合入所需本地内容。Word 正在编辑或文件锁定时，任务等待下一轮。

## 华为手表与健康数据

nova 12 Pro（HarmonyOS 4.2）使用华为运动健康云同步和 [Health Sync 中国大陆版](https://healthsync.app/home-cn/)。在手机选择「华为运动健康 → Intervals.icu」，按实际显示的类别授权。日历 → Wellness data → Fields → 放大镜可添加 appyhapps 的 Light Sleep、REM Sleep、Deep Sleep、Active Energy、Resting Energy、TemperatureDeviation、Floors Climbed。新增字段后在手机 Health Sync 菜单使用 Resync。参见[设置步骤](https://healthsync.app/f-a-q/#energyintervalstitle)。

/health 使用服务器已加密保存的 Intervals.icu 个人密钥。每小时回看上海日期近 14 天，并轮流扫描从 2000 年开始的历史（每次另查最多 90 天）。每天一条健康记录，每次运动按来源 ID 更新。保留上游返回的健康和运动 JSON；支持读数、单位、近七天汇总和按日查询。每次最多归档两份运动原件，每份最高 16 MiB。上游没有原文件时尝试可用的运动时间序列。原始下载仅对站主开放。独立睡眠日志保留手工时刻。同步成功但无记录时检查手机是否已传至同一个 Intervals.icu 账号。按小时读取，不同时承担手机的推送。

可在「华为数据副本」分块上传不超过 2 GiB 的官方导出文件（同一内容重复上传只保留一份）。这里保存原件，统计来自自动同步的结构化数据。Dots 的睡眠与其他健康/运动摘要可独立授权；源文件、路线和原始 JSON 仅站主可下载。服务器先应用 ops/mainland/personal-sleep-sync.sql，再应用 ops/mainland/personal-watch-sync.sql。定时入口沿用 context-reader-sleep-sync.service 和 .timer。

健康页首先按醒来日期展示整晚睡眠与当天身体数据。可点选一周中的日期、切换周或选任意过去日期，并从睡眠日志进入对应日期。实睡、睡眠评分及实际收到的分期时长并列，分期齐全时展示时长构成。缺少分期时仍显示各阶段及其缺测状态，并链接到最近有记录的一晚。Intervals.icu 的 Health Sync 字段给出分期累计时长；入睡与醒来时刻来自已有的睡眠日志。静息心率、步数、其他已测指标和运动归到同一天。跨日趋势可以展开，可切换最近 7、14、30 个上海自然日，浏览日均实睡、每日步数、静息心率及已有记录的其他指标。均值使用有观测值的日期，页面显示本期和前一等长时段的覆盖天数。缺测与真实零值分开，睡眠取合并后的实睡记录。每次运动在运动概览按类型汇总，原件与日期明细仍在站主页面。

Dots 的「其他健康数据」可选择不分享、仅近期趋势或趋势加明细。睡眠仍单独勾选。已登录的 Dot 可从 /dots 打开 /dots/health?days=7 或 days=30，读取有单位、覆盖天数和对照时段的 JSON。仅趋势授权无法打开逐日健康或逐次运动目录。单独勾选睡眠的 Dot 可通过 /dots/health?day=YYYY-MM-DD 读取该醒来日的睡眠分期时长和已记录的入睡、醒来时刻。新环境须在 personal-watch-sync.sql 之后执行 ops/mainland/personal-dot-health-summary.sql。迁移默认不扩大现有授权。

## 界面与切换

首页直接展示六个等大色块，整组在屏幕水平和垂直方向居中；桌面三列、手机两列，矮屏自然滚动。几何图形用 CSS 绘制。阅读、背词与论文的顶栏或阅读工具栏显示「返回首页」，首页链接提前加载。站主偏好分块、非写实视觉与直接进入工作区。保留原阅读界面的深青色、胶囊控件、字母光标、夜间主题和减少动效设置。

英语阅读的「我的文章」支持书籍条目。书籍窗口显示可选中的英文正文、章节目录和换章按钮。每章连续展示原文段落，重新打开时恢复到上次的段落和章内位置。旧版页码自动定位到对应段落。划选 1–3 个词使用语境解释，4 个词起翻译所选原文。拖动标题栏移动浮窗，拖右下角调整大小。本浏览器记住浮窗位置及大小，关闭重开、换章与重新打开书籍均沿用。图钉控制点正文时浮窗是否保持打开。书籍正文及进度沿用私人账号同步。

保存书籍后，英语阅读地址保留书籍编号，支持收藏和刷新。新书的本地编号也记录书籍类型，兼容旧版页面写回的文章缓存。

书籍阅读可点击左右页边、使用左右方向键或章节目录换章。触控板滑动始终停留在当前章节，上下滚动可以从章首读到章末。划词浮窗标题栏可调整背景透明度，设置保存在当前浏览器。
书籍划词浮窗支持就单词、整句和多句选段提问。问答使用所选原文、可用的前后句与最近八轮对话。书籍窗口的回答基于阅读上下文，扩展的联网问答由服务端单独授权。
书籍按补齐后的选区统计英文词数。1–4 个词显示查词解释，5 个及以上翻译选中的内容，周边原文用于消歧。选区句译遇到模型原样返回英文时自动重试一次。


## 实验日志

ChatGPT 连接需重新授权并单独勾选「实验日志正文」。使用 `read_personal_context` 的 `section=experiment_log`，不传 day，按 nextOffset 翻页至 null。

已授权的 Dot 可直接 GET `/dots/experiment`。JSON 的 records 按文档顺序返回正文段落（part、parts、revision、text），跟随 next 直到 null，同一修订按顺序拼接 text。若修订变化，从首页重新读取。photos 指向图片目录。匿名请求返回 401。

站主登录后可从首页直接打开实验日志。每次进入或刷新，页面自动定位到同一份连续 Word 日志的末尾。日记专区仍使用独立数字密码。页面顶部只固定关键词搜索栏和更多菜单。输入关键词可高亮所有命中，按 Enter 或 Shift+Enter 切换，选择「编辑此处」修改命中段落。网页停笔后自动保存，正文可粘贴图片。Windows 任务 ContextReader-ExperimentLog 每五分钟检查一次。Word 打开时等待关闭，若两端均追加内容，配对客户端核验共同 Word 的摘要与本地段落、图片后合并。无法确认共同版本的冲突会在原件旁保留网站修订副本。网页回到前台或保持打开时每 30 秒核对服务器版本，编辑、保存或插图期间保留草稿。已授权 Dot 从 `/dots?section=experiment` 按段读取全文；论文目录和划词明细可分别直接打开 `/dots?section=papers`、`/dots?section=lookups`。

本机 ClawBot 使用 %%内容 追加实验文字。单独发送 %%% 会为该会话开启两分钟实验照片归档，再发一次可重新计时。Windows 重新安装同步任务时，在项目中运行 scripts/install-journal-sync.ps1 -ExperimentDocument 并提供本机实验日志的完整路径。

## 图片与背词统计

部署应用前依次执行 ops/mainland/media-accuracy.sql、journal-picture.sql 和 study-context.sql，应用容器内通过标准输入运行 scripts/prepare-journal-thumbnails.cjs 补齐已有日记预览。仅服务端可读取私有图片。灵感和心愿备注支持粘贴、选择、放大、移除图片，保存后同步，移除引用保留私有附件。

背词数据使用上海日期，每卡每天首答，过滤撤销和首次学习，犹豫后答对计入正确。延迟回忆至少间隔 168 小时。固定难度小测首次入池时冻结 FSRS 难度，低于 6、6 到不足 9、9 及以上每天各 2、3、3 题，固定 4 名词、2 动词、2 形容词。抽题前至少 24 小时未复习，每天一组，只用完整八题组比较趋势。词性和难度一致的其他词提供干扰释义，不能保证统计学等难。长句题从独立题库匹配已学词，首次版本 100 句，每句 24–29 词。词元在两类测验之间不复用。旧记录保留，和新统计隔离。部署依次执行 ops/mainland/study-forms.sql 和 study-passages.sql，补充长句时保留已用词。核对 tests/study-forms.sql 时仅运行整份回滚事务。

### 小测后台补题（2026-12-26）

先执行 ops/mainland/study-forms.sql，保留 study-passages.sql 的静态备用题。上线后将 context-reader-study-refill.service 和同名 timer 安装到 /etc/systemd/system，daemon-reload 后 enable --now 定时器。回退时先停 timer。任务路径随 current 切换，依赖本机 Docker、Python 3 和 .env.runtime 中的 DEEPSEEK_API_KEY。无新增公网端点。每十分钟扫描一次，近 48 小时有复习或小测作答时优先用最近复习的英文词元。每个上海自然日最多预扣 12 批，每批最多 5 词，出题与打乱选项盲审各至多一次。只把英文词和新生成题目发给 DeepSeek Flash，使用现有 API 余额。AI 可用题低于 60 时补充，达到后给当天复习留少量更新空间，90 题暂停。监控 systemctl list-timers、journalctl -u context-reader-study-refill 与 study_generation_budget。无答案下发，AI 审核仍可能误判。

取题只读库存后锁定题目。固定卷新词优先，同档不足时选择至少隔 21 天的最久未考词，排除上次干扰项，保留 2/3/3 与 4/2/2 配额。语境题按目标词避开近 30 天的测试，同一句不复用。冷却按上海自然日计算。重复目标词的成绩也纳入统计，解读跨版本趋势时注意题型与难度变化。

### 2026-12-27 学习日与语境自评

日界沿用 docs/study-workload-v7.sql 的 study_learning_day_v7，当前为北京时间 01 时。按顺序执行 media-accuracy.sql、study-forms.sql，再一次性执行 study-day-alignment.sql 处理切换当晚错位的卷次。补题预算仍按自然日。定时器仍使用 current 下的 study-refill.py，新题从 study_readings 取，旧选择式题不混入自评。划词复用 LearningLookup，翻开前使用单独计数。后台只生成题目、参考答案、翻译和解析，开放题无需提交个人回答。自评 1 到 4，独立档 3 和 4 计入达标率。目标 B2+ 至 C1 由模型审题估计，非标准化定级。答错固定题或主动勾选忘词才进入 study_rechecks。隔一个学习日且至少 12 小时，7 天内可选复核，每天最多 3 个，排除当天已到期和后续已复习的词。不触碰 FSRS、同步版本或任务量。以上仅学习测评的派生信息，不包含新的个人正文。
