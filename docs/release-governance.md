# Production Release Governance

## Current production release

版本 20261227T093803，父版 20261227T001748，应用源码 7f0e73e8716857cc41ff72fc44ab0200f34ac299。父版应用 1e3985885b3ac908f99f1643a3c725a73a80a7d7，承接 20261226T234809，已执行学习日和开放题 SQL。公网、目录、mainland_internal 核对成功。匿名账户、同步、管理、学习统计为 401。保留两版镜像，补题、健康、恢复验证、备份和清理最近状态成功。磁盘 72%。

架构 187、关键 90、专项 13、发布契约 11 通过。此次工作中登录查词、句译、全文翻译均走 deepseek-flash，登录学习页确认八题全对。最终版四图、日期宽度、辅助自评与弹窗在本地隔离的手机和桌面视口检查，未在正式账号代答。未实测 Windows。

## Previous quiz reserve release

版本 20261226T234809，父版 20261226T231723，应用源码 2dd5d7c14c03fdf5988d711f8337ccb775f71acf。数据库单独执行了 5d8f9d799dbdea9cbb9a9adb1a4872b7d39221ac 中优化后的 study-forms.sql。恢复时以此提交为准。启用 context-reader-study-refill.timer，回退应用时先停补题定时器。公网、目录和 mainland_internal 已核实，匿名会话、同步、管理、学习数据均 401。两版镜像保留，健康、备份、恢复、清理均成功。

架构 187、核心 90、专项 11、契约 11 通过。发布期间验证登录阅读三项 deepseek-flash，发布后核对 104 道待抽取题中有 11 道 AI 长句。65 天 520 题回滚演练通过。未写入真实作答。未实测 Windows。

## Previous fixed forms release

版本 20261226T231723，父版 20261226T202948，应用源码 68f226601fbf96e802e76ab2b6ed00346608c40a。公网及目录核对通过，mainland_internal。已执行 study-forms.sql 和 study-passages.sql。保留本版和父版镜像，磁盘占用 69%，健康、备份、恢复验证最近结果成功。匿名会话、同步、管理、学习数据均 401。

架构 187、核心 90、发布契约 11、专项 11 通过。切换前登录阅读、查词、全文翻译核实 deepseek-flash。切换后已验证登录学习数据、出题说明及旧版 3 条记录分离。未开启正式小测，判分与换卷用回滚事务验证。未实测 Windows。

## Previous personal media release

版本 20261226T202948，父版 20261226T201959，源码 5f17a66a537b47aeae2bab1db8e140f587bbd61b。父版来自 04cbf596d702e1420cb35342f92d2dca9d96b2ae，承接 20261222T173254。公网、当前目录和内网后端核对通过。当前及父版镜像保留，健康、最近备份与隔离恢复检查成功。已执行媒体、日记图片和语境题 SQL，旧日记预览已生成。

架构 187、核心 90、专项 63、发布契约 11 通过。登录阅读三项核对 deepseek-flash，线上检查灵感和心愿备注入口、日记密码门、学习指标与两类出题，切换日期与数据库结果一致。匿名账户、同步、管理、日记索引、待办图片和学习统计均返回 401。图文编辑及判分在隔离环境验证，未向线上个人记录提交测试作答或编辑。配对 Windows 未实机回放。

## Previous dictionary batch release

版本 20261222T173254，父版 20261222T143818，应用源码 68153e60eddd3eefc850e02dd916416e779dc716。公网已核实 mainland_internal。 登录 Chrome 打开背单词设置，查询到 1725 个词，未启动更新。登录验收使用词库外的新词，两个义项各有三组例句、搭配和语义解释。单独查词、语境释义含句译、两段全文翻译均核实 deepseek-flash。匿名会话、同步与管理返回 401。仅切换应用与代理，五个后端容器未变。备份、最近的隔离恢复与健康检查成功。保留当前及父版镜像，根盘占用 84%。

架构 187、核心 90、专项 36、发布回归 24、契约 11 及本地和服务器构建通过。发音测试在原版与本版均需提供浏览器 Audio 模拟对象。使用模拟任务验证设置页启动、重复提交、进度、重开、暂停与继续。未在生产词库执行批量写入。

站主在背单词设置中发起全量任务。GET /api/study?dictionaryBatch=1 只读，POST 使用 dictionaryBatch 操作和 start、pause、resume 动作。单实例应用在私有 dictionary-jobs 卷保存进度和每批 before.json。暂停会等在途请求结束。同一版本可以继续，已完成的词按检查点跳过。切换版本会中断任务，新版重新开始。不要同时使用旧的主机命令和网页入口。

## Previous dictionary examples release

版本 `20261222T143818`，父版 `20261222T091850`，应用源码 `fe80555953ec2c43cd0fea04162257cae4615cdc`。公网与发布清单一致，后端为 `mainland_internal`。双向词典新生成结果每义项提供 2–3 组例句。首句始终显示，附加例句可单独展开。「更多用法与辨析」直接展示。背词提示仅使用各义项的首条英文例句。历史词条刷新即应用布局，按站主选择仅在点「重新生成」时补齐例句，不自动调用模型。

登录 Chrome 回放旧词 culvert，两个义项的旧首句直接显示。手动重生成走 DeepSeek Flash，两个义项分别生成三组例句，打开一个义项的附加例句不影响另一个。语境释义、句译和全文翻译在切换前登录实测通过，切换后的额外阅读页复测因浏览器连接超时未完成。背词提示通过专项测试，未对生产复习卡评分。

187 项架构、27 项词典与提供方专项、24 项发布回归、11 项发布契约和本地、服务器生产构建通过。匿名账户、同步和管理请求返回 401。仅应用和代理切换，五个后端容器 ID 未变。最近备份、隔离恢复和整机健康检查通过。按既有策略清理镜像后根盘 84%，保留当前和父版镜像。

## Previous dictionary teaching release

版本 `20261222T091850`，父版 `20261219T132926`，应用源码 `a3e8d8a1198908667a08e7cf072f1e9b93d6e31f`。公网与发布清单一致，后端为 `mainland_internal`。独立词典在义项前提供核心理解，在每个义项下解释典型搭配。背词卡保留英文用法提示。Windows 普通日记同步更新包随应用分发，在生产容器核对了 SHA-256。配对 Windows 设备本轮未重跑。

已登录 Chrome 强制生成 hinge，核对四个义项的搭配提示。语境释义、当前句子翻译与全文翻译通过，三个接口均使用 DeepSeek Flash。187 项架构测试、114 项核心及专项测试、11 项发布契约、本地与服务器构建、16 项静态保留、8 项日记同步及 24 项发布回归通过。匿名账户、同步、管理、日记和待办接口返回 401。

仅切换应用和反向代理，五个后端容器 ID 未变。最近备份和隔离恢复检查成功，当前与父版镜像保留。构建期间压缩归档了 65 份七天前的轮转日志，逐份比对解压内容，归档位于服务器的 `/var/log/context-reader-journal-archive`。运行既有镜像清理后，根盘占用为 84%，整机健康检查通过。

## Previous vocabulary goal release

版本 20261219T132926，父版 20261218T151844，源码 e0536fc566b0d6c1ee9b4746f5053ce08bcf7ec2。公网核实 mainland_internal。单词习惯按每日复习目标自动完成。登录 Chrome 确认已达标，已有手动记录未重复。定时检查成功，新增自动记录和撤销使用测试数据验证。核心 90、架构 187、专项 55、发布安全 24、11 项契约、构建、桌面和手机检查通过。登录释义、句译、全文及查词验证 deepseek-flash，匿名待办、同步和管理接口返回 401。根盘 87% 告警。

## Previous compact todo release

版本 `20261218T151844`，父版 `20261218T150721`，源码 `76c767279b4fecb80a4a192264f4da01874fd649`。公网和发布清单一致，后端 mainland_internal。已登录 Chrome 核对常驻输入框、短期每天起止日期、分类筛选和右侧月历。隔离测试验证连续两天独立勾选、到期退出和滚动定位。

核心 90、架构 187、专项 54、发布安全 24、11 项契约及生产构建通过。登录查词、句译与全文翻译均验证 deepseek-flash，另有一次智谱回退成功。匿名待办、同步和管理接口返回 401。保留当前及父版镜像。根盘 86% 仍告警，全仓类型检查仍有其他测试报错。

## Previous todo calendar release

版本 `20261218T150721`，父版 `20261218T113827`，源码 `83e3c36c616a4086a332b180c37ad43ad7f34db7`。已登录验证分类预选、习惯删除入口和右侧月历，勾选与删除用隔离数据验证。

## Previous daily list release

正式版本 `20261218T113827`，父版本 `20261218T112607`，源码 `6832c47c844e2a5114a0273e7a0d3d2702d22261`。公网 `/api/connectivity` 和服务器清单一致，后端 mainland_internal。

已登录 Chrome 核对剩余数、逾期标记和必做分组，在今天已完成中确认日记和实验日志自动完成。使用明天的搜索筛选旧待办后取消，再访问月历、心愿、灵感和习惯。未在真实清单录入测试数据。

生产构建、187 项架构、90 项核心和 54 项专项检查通过。桌面及手机视口使用隔离数据验证批量计划、跨日、重复记录、撤销与保存重试。发布前语境句译、词典与全文翻译均走 deepseek-flash。全仓 tsc 仍有待办之外的测试类型错误。

待办、信号、日志、同步和提醒接口匿名访问均返回 401。提醒计时器正常，隔离备份恢复验证通过。按保留策略清理镜像后，根盘使用率仍为 86%，超过 85% 的健康检查阈值。

## Previous lookup release

正式版本 `20261218T112607`，父版本 `20261215T093803`，源码 `b72fc745fc93f1a3ffabba6d7d9ead32d5669b0c`。公网与服务器清单一致，后端 mainland_internal。

文章、PDF、论文和扩展的语境划词在词头下显示加入生词本，解释先显示用法说明，旧缓存同序。论文生词先写入阅读区，再保留论文收藏。同词同句已有记录不覆盖，好句不混入。历史补录 86 条，逐条比对原句和用法一致，重复预演为零。

核心 90、架构 187、扩展 40、专项 12 项及生产构建通过。发布前登录 Chrome 验证 coating 句译、resilient 词典与短文翻译，均走 deepseek-flash。发布后确认公网脚本排序、论文接口匿名拒绝和容器扩展包哈希。Chrome 连接中断，未在新版浏览器逐入口复测或实际新增论文收藏。

## Previous cloze release

正式版本 `20261215T093803`，父版本 `20261214T221542`，源码 `c4c89f301efe3d143b5b679455c13dd512b1344d`。公网与服务器清单一致，后端 mainland_internal。

已登录 Chrome 强制重新生成 abort，语境含义为“中止”，整句译文和用法说明独立显示。词典与全文重译通过，三条执行记录均为 deepseek-flash。核心 90 项、架构 187 项、专项 36 项及生产构建通过。离开测试文章时 Chrome 超时，旧卡与预览通过自动化测试，未在真实复习卡上评分或复测。

## Previous TIME image release

正式版本 `20261214T221542`，父版本 `20261214T213834`，源码 `03498a8b8b8cf932acb7594986ddc7e9021fb350`。公网与服务器清单一致，后端 mainland_internal。

2026-12-15 已登录 Chrome 重新导入 TIME 年度人物原链接，正文约 9.1 秒，图片请求 130,184 字节，约 6.2 秒返回 200。滚动到文末确认 10 个独立站内图片地址均加载并解码成功。发布前语境句译、词典与全文翻译均走 deepseek-flash，187 项架构、90 项核心和 7 项专项测试通过。

## Previous popup release

正式版本 `20261214T213834`，父版本 `20261214T183934`，源码 `6f8d257742691846d698fd412700162e124ef181`。公网与服务器清单一致，后端 mainland_internal。书籍与学习区的划词结果在样式就绪后显示。标题栏可调背景透明度 0%–80%，两个区域分别保存。复习正面和提示例句仍禁用划词。

已登录 Chrome 核对语境解释、句译、全文重译、词典和词典例句弹窗，执行记录为 deepseek-flash。透明度从 4% 调至 38%，重开保留，验后恢复原值。本地 Chrome 对书籍和学习区模拟样式延迟 900 毫秒，桌面和 390×844 日夜模式通过。187 项架构、90 项核心、智谱单次计费回退及生产构建通过。全仓 tsc 仍有与父版一致的报错。

## Previous December 11 release

当前生产版本 `20261211T222309`，父版本 `20261211T221402`，源码 `b102695623b826c4b87fc68393e7753224c0213f`。公网与服务器当前版本一致，使用 mainland_internal。上一个版本于本次修复先发布实验日志自动检查和普通图片上传，源码 `fe2d512550d11682197a2d5104a842d45350515c`，父版本 `20261211T210129`。

此前入口的 64 KiB 文本限制拦截了一张 473,895 字节的图片。现在日志图片上限为 32 MiB，图片接口直接校验来源、站主身份、日记访问与修订，并读取原始上传流。隔离浏览器分别覆盖剪贴板 PNG、选择 JPEG、1200 万像素约 10 MB 的相机样图、重新打开、Word 内嵌导出和 Dot 授权读取。正式站以匿名请求检查两种体积能进入权限校验，线上实验日志仅作图片展示核验。

Windows 与网页各自追加后，旧客户端无法处理待确认的上一版回执。已备份并合并两份实际记录，核对全部 41 个内容块与图片。Windows 已升级配对脚本，后台任务成功，服务器回执的 Word 摘要和电脑文件一致。临时恢复材料已在核对备份后清理。新版实验日志回前台及前台每 30 秒核对修订，有编辑或保存进行时保护草稿。

架构 186 项、核心 90 项、日志同步 7 项、提供方回退、发布契约、安全检查和正式构建通过。已登录正式站的独立查词、语境解释含句译及全文翻译都有 deepseek-flash 成功记录。仅应用与代理切换，备份与恢复校验最近成功，当前和父版本镜像保留。

## Previous journal autosave release

日记与实验日志的单行搜索栏、自动保存和图片粘贴已随 `20261211T210129` 发布。父版本 `20261210T234900`，发布源码 `511117195db6d43e7bd370c073b53ccc786e9e0d`。公网返回匹配的版本、父版本和 mainland_internal。登录后的正式 Chrome 显示 51.5px 固定顶栏，更多菜单提供返回、插图和导出。生产数据仅做只读页面检查，写入验证使用隔离浏览器和回滚事务。

1280px 和 390px Chrome 测试覆盖停笔、保存中继续输入、切日、失败后重试、原生剪贴板、图片选择、Word 导出和 Dot 受授权读取原图。Windows 配对脚本在样本上回读了图前文字、图片和图后文字。数据库验证包括两种日志的版本检查、初次 Word 回执与图片插入交错和服务角色权限。架构 186 项、核心 90 项、故障转移、发布契约、发布安全检查及正式构建通过。正式账号的独立词典、语境解释含句译及全文翻译分别执行 deepseek-flash 成功。

首轮构建在切换前中断，同一校验包经稳定发布入口重试成功。已核验并清理有对应发布目录的 31 个旧上传临时包，保留当前和父版回滚镜像。公开匿名写入与私有图片接口返回 401。五个后台容器 ID 保持一致，整机健康检查、最近备份与恢复校验成功。

## Previous journal search and sleep release

日志固定工具栏、日记跨日检索、Dots 独立档案入口与睡眠分期已发布为 `20261210T234900`，父版本 `20261209T234347`，源码 `8ab1d3eecd6034e515ce4509730a7a509f37925a`。公网报告相同版本、父版本及 `mainland_internal`。已登录的正式 Chrome 从首页进入实验日志，文末处仍能操作固定搜索框。健康页缺测提示链接到 12 月 6 日，已核实该日三项分期均显示实测时长。手动重跑同步成功，12 月 7–10 日的 Intervals.icu 原数据仍缺少三项分期字段。

桌面 1280 与手机 390 像素浏览器回归覆盖两个日志的固定工具栏、手机日期目录、日记解锁与跨日命中、实验日志文末及导出。隔离授权会话读取论文、划词明细、实验日志和单日睡眠分期。公网匿名访问前三组显示连接码入口，日记检索、睡眠明细、同步与 Admin 的匿名 API 返回 401。真实 Dot 客户端本轮未复测，生产授权与上游数据按只读方式核对。架构、核心、提供方回退、发布契约、安全检查及本地与服务器构建通过，正式站三个阅读路径均有 deepseek-flash 成功记录。仅切换应用和代理，五个后端容器均保持运行。备份与恢复验证最近成功，当前与父版本镜像可用。主站连通，应用容器健康，整机健康脚本报告根盘占用达到 85% 阈值。

## Previous experiment opening release

实验日志免独立密码及打开时定位文末已发布为 `20261209T223854`，父版本 `20261209T180836`，源码 `fda19e511e98bc235e698082bf0f5c8547552e4f`。公网和服务端记录一致，后端为 `mainland_internal`。在已登录 Chrome 中从首页进入和刷新，实验日志都直接显示文末的续写区域。普通日记仍显示密码键盘。访客访问实验日志跳转到登录，实验日志、同步及 Admin 的匿名 API 请求均返回 401。

桌面 1280 和手机 390 像素的 Chrome 测试覆盖延迟图片、搜索、保存、导出和附件权限。186 项架构测试含 90 项核心测试，提供方回退、发布契约、安全检查以及本地和服务端构建通过。发布前站主会话的语境查词及句译、独立词典、全文翻译均成功，执行记录为 deepseek-flash。仅应用和代理容器切换，健康检查通过，备份和恢复验证最近均成功，当前和父版本镜像保留。保存与导出使用隔离样本，正式站实验日志仅做只读核对。

## Previous paper zoom release

正式版本 `20261208T164042`，父版本 `20261208T000335`，源码 `711eabb1e288d22b282b648a8065994a361a84ce`。主域名部署身份与服务端清单匹配，后端为 mainland_internal。已登录的 Chrome 打开论文库中的 11 页 PDF，在第 4 页由 100% 放大到 110% 并缩回，页码保持为 4，随后恢复第 1 页。

同一篇 11 页论文的本地原件与论文库文件摘要匹配。在 Chrome 的真实 PDF 排版中，旧版第 4 页缩放时定位点最大纵向偏移约 1500 CSS 像素。修复后，第 4 页和重开后的第 7 页各连续缩放 10 次，纵向偏移均小于 0.5 CSS 像素，普通滚动与文字选区可用。浏览器原生捏合模拟从 100% 到 150% 再返回，逐帧测得纵向偏移小于 0.5 CSS 像素。390 像素宽的适宽视口和多页 Word 样本也通过。物理触控板手感与 Safari 真机仍待确认。

186 项架构测试（含 90 项核心）、26 项缩放、论文与提供方回退测试、发布合同、安全检查及生产构建通过。切换前，已登录站主会话的上下文查词及句译、独立词典和全文翻译均成功使用 deepseek-flash。上线后，论文、同步及 Admin 匿名访问均返回 401，主机健康检查通过，备份和恢复验证定时器启用，当前与父版本镜像可用。

## Previous book selection release

书籍查词分流与选区句译修复为正式版本 `20261208T000335`，父版本 `20261207T200225`，源码 `812fcad968396f29751e8885cb38b103482b0e6e`。主域名与服务端清单匹配，后端为 mainland_internal。正式站选中《火星救援》中的 “Suffice it to say” 后，结构化释义与流式释义均有 deepseek-flash 成功记录。Chrome 会话随后中断，正式站浮窗最终内容、五词句译、独立词典和全文翻译的浏览器复核待补。

186 项架构测试（含 90 项核心测试）、40 项扩展测试、8 项提供方回退测试、发布合同、发布安全检查及生产构建通过。回归覆盖书籍四词查词、五词翻译、选区原文回显后的单次重试、二次回显后的报错和退回用量。匿名书籍好句、Admin 和同步接口返回 401。主机健康检查通过，当前和父版本镜像均保留，自动备份与恢复验证定时器启用，最近记录均成功。[候选验证](https://github.com/galio111/context-reader/actions/runs/47861297441)

## Previous task capture release

待办房间号修复已上线。版本 `20261207T200225`，父版本 `20261207T095839`，源码 `fd9466d6d125bfa391fe40ce48147b18d675fda8`。公网返回新版本与 mainland_internal。正式站分类加号录入后，自动核对完成仍显示完整房间号和待选日期。加入「明天」后正确显示次日。桌面和手机尺寸的隔离测试还覆盖保存与刷新。32 项待办测试、185 项架构测试、90 项核心测试、提供方回退、发布合同、安全测试及生产构建通过。

## Previous journal sync release

日记双向同步已发布为 `20261207T095839`，父版本 `20261206T231754`，应用源码 `0d2fdb53d380a2840c9c24d31110501c0ce46a81`。主域名、服务端发布记录和 mainland_internal 一致。已应用 Word 回写迁移，替换固定 SSH 接收程序，并核对线上 Windows 升级包的 SHA-256。

在隔离 PostgreSQL 库和临时日记目录中，正式接收程序与同步程序完成网页新建、Word 修改回传、再次网页续写和重复运行。也验证了老版本导入、历史网页修订、回执丢失和同步期间再次保存。桌面 1280 和手机 390 像素的 Chrome 用测试日记验证了快速点选、前进后退、补写、取消离开草稿、失败重试和刷新上锁。正式站用站主会话核对了日记密码页，真实 Windows 上升级任务后的首轮同步仍需该设备确认。

架构、核心、提供方回退、发布合同与安全检查及生产构建通过。正式站语境查词及句译、独立词典和全文翻译均有 deepseek-flash 成功记录。主机健康检查通过，备份和恢复验证最近执行成功，当前与父版本镜像均保留。[候选验证](https://github.com/galio111/context-reader/actions/runs/47732292585)

## Previous passage questions release

书籍整段问答正式版本为 `20261206T231754`，父版本 `20261206T230556`，源码 `7943e87e5757ee7690f5d953b6c02995955e4371`，主域名报告 mainland_internal。此前在已登录 Chrome 选中《火星救援》第一章的同一段阿瑞斯任务原文，句译成功，提问却提示缺少内容。发布后，保持选区直接提问，得到了有原文依据的回答。继续追问得到了对应英文词，关闭浮窗后章内阅读位置与之前一致。两次问答均有成功执行记录。

185 项架构测试、90 项核心测试、提供方回退、发布合同、发布安全检查和构建通过。正式站上下文查词及句译、独立词典和全文重新翻译均成功使用 deepseek-flash。匿名访问书籍好句、同步和 Admin 接口均返回 401。主机健康检查通过，自动备份及恢复验证最近一次均成功，当前与父版本镜像保留。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47665747886)

## Previous book navigation release

书籍关闭触控板换章的正式版本为 `20261206T230556`，父版本 `20261206T221039`，源码 `bf46e5843117457a371987fe8bef32704cc47eb4`。主域名返回对应版本与 mainland_internal。在已登录的 Chrome 重开《火星救援》第一章，正文恢复到相同的段落与像素偏移，向左和向右滑动后位置一致。桌面 1280 与移动 390 像素宽度浏览器验证了正文和页边的横滑、斜滑、章末纵滚、点击两侧换章及书中划词。

184 项架构测试、90 项核心测试、提供方回退、发布合同与构建通过。正式站上下文查词及句译、独立词典和全文翻译均取得 deepseek-flash 成功执行记录。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47664732461)

## Previous book popup layout release

书籍划词浮窗正式版本 `20261206T171905`，父版本 `20261206T134310`，源码 `71a4f90abc8f1b553ba6ef3090867c85d5590208`。正式站登录 Chrome 中，把《火星救援》的浮窗从 420 × 520 调到 376 × 448 并移动。关闭改查另一个词和刷新书页后，坐标与宽高均与调整值一致。验收后已恢复原尺寸和位置。

桌面与 390 像素宽度的浏览器验证关闭按钮、Esc、外部点击、图钉、换章及新标签页。缩窄窗口时浮窗保持可见，恢复原窗口后取回原布局。184 项架构回归、90 项核心回归、提供方降级、发布合同及构建通过。正式站语境解释与句译、独立词典和全文翻译均成功使用 deepseek-flash。主域名版本和内网后端模式、访客权限、主机健康、备份恢复记录及父版镜像均已核对。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47632402910)

## Previous chapter reading release

书籍章节阅读正式版本 `20261206T134310`，父版本 `20261206T131342`，源码 `fc57d1484c1ea314481ea435e3c90060d2f86908`。在已登录的正式站 Chrome 中打开《火星救援》，纵滚第一章后刷新并从阅读工作台重开，停稳后两次都恢复到同一段落及其原有偏移。已验证横滚、点击页边换章和书中划词。书架及原有书籍链接继续使用。

桌面和 390 像素宽度的浏览器测试覆盖章末纵滚、横滚惯性、划句、浮窗和跨宽度恢复。关闭标签页立即重开、直接刷新和返回书架也已验证。逐一核对了原书 773 个旧页码到原文段落的映射。183 项架构回归、90 项核心回归、独立提供方降级、发布检查及构建通过。正式账户的语境解释与句译、全文翻译和独立词典均有成功的 deepseek-flash 执行记录。主域名报告 mainland_internal，访客权限、主机健康、备份与隔离恢复记录及当前和父版本镜像已核对。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47614374832)

## Previous book gestures release

书籍阅读正式版本 `20261206T131342`，父版本 `20261206T130541`，生产源码 `4be11508326479ef5ad633237aafa8203aa253e2`。已登录的正式站 Chrome 在《火星救援》上分别通过点击左右页边、双向横滚完成往返。划词浮窗背景从 0% 调到 5% 后，浏览器显示 0.95 的背景不透明度。验证后已还原原页码及设置。

桌面与 390 像素宽度的浏览器测试覆盖横滚惯性、纵滚、拖选、固定浮窗、透明度保存与首末页。未手动操作实体触控板。182 项架构回归、90 项核心回归、独立提供方降级、发布检查及构建通过。正式站的语境解释与句译、独立词典及全文翻译均取得结果，三条执行记录均为 deepseek-flash。主域名报告 mainland_internal，访客权限、主机健康、备份与隔离恢复记录及当前和父版本回滚镜像均已核对。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47611671081)

## Previous daily measurements release

普通 Chat 查询验收与健康工具更新。正式版本 `20261206T130541`，父版本 `20261206T120941`，源码 `e1f523b0fa749899baee7502cfd8a70b050cc4e8`。普通 Chat 的自然语言查询通过已登录的 Chrome 页面取得分期和评分，三个醒来日期逐项对齐。全新 Chat 的测试未指定工具或附加网页。个人站 MCP 现向模型明确列出每日测量摘要，匿名查询继续返回 401。单独走 MCP 的普通 Chat 仍未稳定显示结果。181 项架构、90 项核心、MCP 与提供方回归、发布合同及生产构建通过。上线后三条阅读推理路由均成功使用 deepseek-flash。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47611318714)

## Previous inline result release

个人站只读 MCP 正式版本 `20261206T120941`，父版本 `20261206T120020`，生产源码 `eb4a9b7bd1221901fc239be7eab99f3bcd2cda1e`。此前的协议更新 `20261206T115135` 从 `20261206T114041` 发布，生产源码 `ab3de1babb2d6a3e5c9214e5ac4e3ca764470c68`。两次更新均沿用已有只读授权。

在已连接的 ChatGPT Plus 网页实测，Work 能查询学习和睡眠，新版上线后再次查询学习，返回新的读取时间并打开结果卡片。普通 Chat 已成功发现工具、读取卡片模板并调用查询，测试中仍未显示最终答复。独立 MCP 客户端通过协议与模板检查。匿名查询和超出授权范围的日记查询均被拒绝。读者页面的语境释义、全文翻译和独立词典三条生产路由均成功调用 deepseek-flash。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47606596272)

## Previous book reading release

书籍阅读正式版本 `20261206T120020`，父版本 `20261206T115135`，生产源码 `458bbfc221a9b43dfaf16059c9ab9e5ffeba2ab5`。主域名与服务器发布清单一致，后端为 mainland_internal。站主书架的《火星救援》只有一份，含 26 章、版权说明和与导入文本一致的 4,401 个正文块。所用 PDF 对部分粗口作了替换。

真实登录 Chrome 验证书内语境释义、整句翻译、图钉固定、翻页与重新打开。最终版本在第 3 页刷新后页码及书籍链接均保留。受控浏览器覆盖旧缓存、从书架续读、桌面及 390 像素布局和日夜主题。三条核心推理路由再次成功使用 deepseek-flash。181 项架构、90 项核心、扩展测试、独立提供方降级与单次计费、发布合同和生产构建通过。主机健康、最近隔离备份恢复记录、当前及父版本镜像与访客权限均已核验。[自动化验证](https://github.com/galio111/context-reader/actions/runs/47605970168)

## Previous ChatGPT connection release

正式版本 `20261206T105958`，父版本 `20261206T101752`，应用源码 `1bb3909bf7ed3ab7904080494cbee4d552542a88`。已核对公网版本和 mainland_internal。远程 MCP 的 OAuth 发现、初始化和只读工具列表均通过，匿名读取健康记录返回 401。ChatGPT 客户端已完成动态注册与授权码交换。个人站的授权按资料类别限制，站主可在数据连接页撤销。

生产阅读器的句内解释、句译、全文翻译和独立词典均通过已登录浏览器验收，服务端三条推理路由均成功使用 deepseek-flash。候选版本通过合成数据 OAuth 流程、越权拒绝、手机及桌面授权页、生产构建和架构回归。[架构 CI](https://github.com/galio111/context-reader/actions/runs/47600541311)

## Previous daily health release

正式版本 `20261206T101752`，父版本 `20261206T092954`，应用源码 `78a96ac2501cf37b2603d0cd67eb931b02be479f`。主域名核对了版本和 mainland_internal。已登录浏览器从健康首页切换醒来日期，确认当晚评分、各分期、静息心率及步数随日期显示。访客日期页返回登录跳转，未登录的 Dot 摘要请求返回 401。正式站阅读器语境解释与句译、独立词典及全文翻译均成功使用 deepseek-flash。

桌面与 390 像素手机宽度验证日夜两套界面、零值、缺测、历史日期、返回、睡眠日志入口、次级趋势与 Dot 权限。架构与关键回归、提供方降级单次计费、发布合同及生产构建均通过。[候选 CI](https://github.com/galio111/context-reader/actions/runs/47597473649)

## Previous health trends release

正式版本 `20261206T092954`，父版本 `20261206T001942`，应用源码 `39aaee435c6e677e1821dc9292611bded24469e9`。正式域名的版本及 mainland_internal 后端已核实。已登录浏览器核对了健康趋势、30 天切换、数据覆盖和连接设置。访客打开健康页会进入登录页，两个 Dot 趋势 JSON 入口对未登录请求返回 401 和 private, no-store。

桌面、390 像素手机版和日夜主题均经浏览器验证，覆盖缺测与真实零值、键盘选日、逐日表、空状态和原有明细。隔离环境验证了 Dot 的完整、仅摘要、仅睡眠、未授权与撤销状态。正式站使用合成文章验证语境释义与句译、独立词典和全文翻译，执行记录显示三条路径均使用 deepseek-flash。自动回归覆盖可重试错误转到智谱且仅计费一次。应用容器、监控及同步定时器、父版本镜像均已核验。[候选 CI](https://github.com/galio111/context-reader/actions/runs/47593367222) · [健康页与 Dot 范围](personal-workspace.md)

## Previous wearable integration release

正式版本 `20261206T001942`，父版本 `20261205T204947`，应用源码 `f1cee2757d471d77fd2b63d817dcc8aa0f109e09`。主域名报告 mainland_internal。站主原有的 Intervals.icu 连接通过正式同步，小时定时器、访客拒绝、原件下载保护、镜像保留与主机健康检查已核验。手机首次上传及各指标的设备实测仍待确认。

隔离浏览器验证站主健康页、手机宽度、跨块原件上传及逐字节下载。数据库回滚测试验证重复同步、替换授权、旧请求、原件和统计。架构、关键阅读回归、提供方故障转移、发布安全及生产构建通过。当前浏览器处于主站登录页，本次未重跑正式账号的三项阅读生成。[候选 CI](https://github.com/galio111/context-reader/actions/runs/47541347308) · [健康接入](personal-workspace.md)

## Previous Dot data release

正式版本 `20261205T182110`，父版本 `20261205T172546`，应用源码 `4167cd907b0347005d3618346604b1967d3f1160`。Dot 的按日复习、完整待办、查词证据、带 DOI 的文献目录及各组分页均走已有只读授权。主域名、内网后端模式、镜像保留及服务器健康检查均已核验。

使用合成授权在真实 Next 页面验证访客、授权、睡眠开关及撤销。正式服务器执行相同的只读查询并核对匿名入口，未替换站主授权。验证覆盖关联词条、上海日期、按日过滤、日记和文章正文；访问日志及个人记录未提交。实际主账号 Dot 调度及手机首晚回传由其各自客户端完成。阅读核心架构、关键回归及提供方故障转移通过；本站主窗口最小化，本轮未重跑正式浏览器中的三项 AI 生成操作。额外的全仓独立 tsc 报出六个旧文档测试文件的类型问题，应用构建及 GitHub 候选检查通过。[候选 CI](https://github.com/galio111/context-reader/actions/runs/47508860097) · [连接与字段](personal-workspace.md)

## Previous research selection release

Accepted 20261203T203153, parent 20261203T202504, source d3cd473787b3afad1ba854a7b634787c98a46b2d. The parent introduced the new markup and selection behavior. This revision refines wrapped line ends near subscripts. Paper comments underline the passage and occupy free space beside it. Selection can extend through page whitespace. [Evidence](evidence/research-drag-20261203.json)

## Previous selectable research pages release

Accepted 20261203T180430, parent 20261203T175709, source 57d2b6e4fe051143743472fd1ed2f08e218d3754. Cold research PDFs open as individually selectable pages. Underlining and text comments have separate tools, colors and deletion. The parent introduced the new reading path, and this revision also covers fractional mouse coordinates on PDF text edges. [Evidence](evidence/research-pages-20261203.json)

## Previous multi-paper research release

Accepted 20261203T171623, parent 20261203T170156, source dcb5cfa7019db0b59f08e06ef577ae21630a44ce. The private paper reader keeps multiple documents open, displays margin notes, supports movable lookup windows and streams protected originals with first-page previews. [Evidence](evidence/research-tabs-20261203.json)

## Previous Today category grouping release

Accepted 20261203T170156, parent 20261203T164733, source 51e37aedfa43a75c3ea9961e81a46b33ac6e2daa. Unscheduled tasks in Today use the same categories and saved ordering as All Tasks. [Evidence](evidence/todo-undated-categories-20261203.json)

## Previous unscheduled list release

Accepted 20261203T164733, parent 20261202T122228, source 2a5c094944b1ee77728271f49a4c66d6d0cedb79. Today lists pending unscheduled tasks below its completed section. [Evidence](evidence/todo-undated-20261203.json)

## Previous research workbench release

Accepted 20261202T122228, parent 20261202T120601, source f24e608c5b6ef486d47f2a9a070c74075006eb64. The private research reader uses an office ribbon and floating paper tools. [Evidence](evidence/research-workbench-20261202.json)

## Previous study release

Accepted 20261202T120601, parent 20261130T173551, source 19b17bfdc80859ae5a82d62b87eb5eec61e99dba. Easy recall and notebook-only sentence saves are included.

## Previous private research library release

Accepted 20261130T173551, parent 20261128T204357, source 2170f24a00c5a5345c084f2a57e2fdd6688f0b19. The owner-only research library is live. The new tables and private original-file namespace survive an app rollback. [Evidence](evidence/research-library-20261130.json)

## Previous planner release

Accepted 20261128T204357, parent 20261128T201059, source 3ea197ef930449f201bc9a453aebe98db0075d6b. Calendar events appear as ordinary schedule entries throughout the planner. [Evidence](evidence/todo-schedule-only-20261128.json)

## Previous journal release

Accepted 20261128T201059, parent 20261128T122942, source fce0d75cb66aa47279e5934cc847a930f4bd975d. Private journals use versioned daily plans, dated completion corrections, and CSV export. [Evidence](evidence/todo-journal-20261128.json)

## Previous past-day release

Accepted 20261128T122942, parent 20261125T215658, source 1f2c4c7333207671117495042b3955af38e626dd. The Today heading supports historical date navigation. [Evidence](evidence/todo-day-review-20261128.json)

## Previous rolling agenda release

Accepted 20261125T215658, parent 20261125T200910, source 079344679585945a8c369640d2b151755751d8fa. The rolling 24-hour agenda includes calendar occurrences and due tasks in time order. [Evidence](evidence/todo-upcoming-events-20261125.json)

## Previous category label release

Accepted 20261125T200910, parent 20261125T172953, source 0128f085c2ff1abc2f0629cbdd947ffb41f7af88. Category headings identify grouped tasks. Mixed lists show each task’s category. [Evidence](evidence/todo-category-label-20261125.json)

## Previous lunar calendar release

Accepted 20261125T172953, parent 20261125T171957, source 2e04c10034c1d6ee3dcea61b55e592044a4c0e68. The calendar labels Spring Festival and supports private yearly lunar events. [Evidence](evidence/todo-lunar-calendar-20261125.json)

## Previous month layout release

Accepted 20261125T171957, parent 20261125T171335, source aae606aecae7056b5bd4adee03122af465448f6b. Month cells list every scheduled item with relative dates alongside the day number. [Evidence](evidence/todo-calendar-clarity-20261125.json)

## Previous category ordering release

Accepted 20261125T171335, parent 20261124T223132, source a39e2436252bb8d1c0981245e2395e2df9f527f0. The private planner supports persistent per-category ordering. [Evidence](evidence/todo-order-20261125.json)

## Previous calendar release

Accepted 20261124T223132, parent 20261124T220835, source 14f7673ebc67e70fd49cb2a4acbe1655285fd9a8. The calendar displays pending tasks and one-time, week-unscheduled, weekly or monthly events. [Evidence](evidence/todo-recurring-calendar-20261124.json)

## Previous planner category release

Accepted 20261124T220835, parent 20261124T213933, source c26666ed3f57d3599a0caf0d65f9df6247cc3ca3. The private planner supports date-scoped capture and category management. [Evidence](evidence/todo-day-categories-20261124.json)

## Previous planner grouping release

Accepted 20261124T213933, parent 20261124T205937, source 8a47f1056a25d4fa8c71312f3ac86c7bcef47b31. Private planner grouping, daily exclusions and color preferences passed the release checks. [Evidence](evidence/todo-colors-20261124.json)

## Previous private planner release

Accepted `20261124T205937`, parent `20261122T212344`, source `a5c0ffb29d0fc13ae4ac2357a1e409084628612b`. The owner-only planner is available at `/todo`. Public identity, private cache controls, anonymous denial and the normal login entry were verified. [Release evidence](evidence/private-todo-20261124.json)

## Previous accepted extension lookup release

Accepted `20261122T212344`, parent `20261122T112204`, source `de7adfd8f0e85744e30e1f13fe42365d2afed6c6`. Chrome extension 1.3.1 preserves punctuation in English terms such as `forward P/E`. The public ZIP, live contextual lookup and dictionary, saved words, reading core, Admin, backup and rollback images passed verification. See the [acceptance record](evidence/extension-symbols-20261122.json).

## Previous accepted mobile calendar and study rewards release

Accepted `20261122T112204`, parent `20261122T110734`, source `2a8a7c66e2f1dcbd2226079e5e6aa653ef5af0f5`. Two hidden sentences were restored, and all four saved sentences entered study. Recent-study word ordering, the mobile monthly calendar and personal vouchers for review streaks passed verification. See the [production acceptance](evidence/study-vouchers-20261122.json).

The first functional cutover was `20261122T110734`, built from `5d2cf659bafd008008f78ef67c6556c586c30c44` with parent `20261121T112807`. The follow-up enlarged the date and month controls to 44 px or more on narrow touch screens.

## Previous accepted sentence collection release

Accepted `20261121T112807`, parent `20261115T195040`, source `e015971061c56cf738b9892dedb5b51719761b38`. The public download serves Chrome extension 1.3.0. Signed-in reading, sentence collection and review, Admin, health, gateway configuration, database restore and the current and parent images were verified. See the [acceptance record](evidence/lookup-and-sentences-20261121.json).

## Previous accepted extension web search release

Accepted `20261115T195040`, source `6a8d91fe02fff5fb1a5c272ff0135ad38cc43ea3`. See the [production search acceptance](evidence/extension-web-search-20261115.json).

## Previous accepted document pen release

Accepted `20261115T130457`, parent `20261115T103832`, source `4784f095432205ec35d01786f432f6ae8a40aef5`. Shared PDF/Word toolbar adds labeled red/blue/yellow pen choices, with per-stroke local persistence and legacy-v1 red compatibility. Color changes preserve old marks; paint order and per-stroke undo survive, with overlap union confined to consecutive same-color groups. 24 targeted, 178 architecture including 90 core, eight independent provider/billing regressions, 11 contracts and local/server builds pass. Seven public identity/asset/CSS/boundary checks and signed-in three-function deepseek-flash smoke pass; synthetic account removed. Five persistent services unchanged; health, SHA-verified 41-table isolated restore and current/parent images pass. Real browser/phone visual acceptance and actual rollback remain unverified. See [release details](document-pen-colors-20261115.md). Documentation-only integration does not change deployed source.

## Previous accepted personal reading request release

Accepted `20261115T103832`, parent `20261114T223628`, source `4caf9a1c17691cda8053804659d4215c43a1d9ca`. Personal reading no longer spends IP/minute/day middleware counters. Study reconciliation is separately bounded; focus/visibility refreshes coalesce, honor Retry-After and stop polling when hidden without stopping durable answers. 178 architecture tests including 90 core, five new regressions, 11 contracts and local/server builds pass. Extended checks passed 51/53; two unchanged legacy quota diagnostics failures are documented. Public 520 invalid-input stream/JSON requests, exhausted Study/ordinary bucket isolation, security bounds and exact new client asset pass with no model work from the burst. Signed-in three-function deepseek-flash smoke, cleanup, unchanged five persistent services, health, 41-table isolated restore and current/parent images pass. Real owner browser continuity and actual rollback remain unverified. See [evidence](personal-reading-rate-20261115.md). Later documentation-only integration does not change the deployed source.
## Previous accepted document image and navigation release

Accepted `20261114T223628`, parent `20261114T214500`, source `c4209dd8a5acb311598295451fb25ca7ead27111`. DOCX image crops are bounded by their reserved viewport; PDF/Word toolbar adds current/total page, typed page jump and a page directory. PDF retains original pages; Word uses web-layout reading pages. 26 targeted, 90 critical and eight independent provider/fallback billing tests pass, with local/server builds and protected contracts. Six public checks and signed-in three-route deepseek-flash smoke passed; synthetic account removed. Five persistent backends unchanged; health, SHA-verified 41-table isolated restore and current/parent images pass. Real browser/phone visual acceptance and actual rollback remain open. An unchanged editorial-distribution assertion failed during additional model-routing exploration and is recorded separately. See [details](docx-image-pages-20261114.md). Documentation-only integration does not alter deployed source.
## Previous accepted underline release

Accepted `20261114T214500`, parent `20261114T180530`, source `aa73df4272528d5d20b3edfb31862da08182dbc3`. PDF underline recurrence fix measures selected leaf text and native PDF baselines, aligns legacy marks at paint time and unions overlapping strokes without changing durable records or undo. 21 focused and 90 critical regressions, protected contracts, local/server builds and six public identity/asset/boundary checks passed. Only app/caddy recreated; five persistent services unchanged. Health, SHA-verified 41-table isolated backup restore and current/parent rollback-image retention passed. Actual PDF/phone visual acceptance and actual rollback remain unverified. See [release details](document-pen-zoom-20261114.md). Later documentation-only integration does not alter the deployed source.
## Previous accepted document questions release

Accepted `20261106T125200`, parent `20261106T123100`, source `b1c2ae0e5e6935f66ac7fd8a8094581e228ab701`. PDF questions now answer independent knowledge first, automatically retrieve public references, and retain separate browser-local histories for each account/document. Production builds and protected contracts passed. 170 architecture checks and four focused history/panel/conversation checks passed. Final public API tests on the existing chitin paper answered the tannic-acid definition/color question with an actual PubChem Color/Form citation, then gave a distinct mechanism answer to the follow-up (22.1s / 22.6s). Both returned four distinct source links. Seven-service health, anonymous Admin/sync/question boundaries, unchanged five persistent backends, retained current/parent images and a SHA-verified isolated 40-table backup restore passed. Image retention reclaimed 1.337 GB after build growth crossed the health threshold; health passed afterward. Actual rollback was not executed. Browser interaction/visual verification remains incomplete: browser access host unavailable and native Edge binding failed on its minimized window. History checks used React/JSDOM and fake IndexedDB; they are not a physical-browser acceptance claim. Test accounts were removed. [Evidence and limits](document-context-and-questions.md). Earlier document performance remains cumulative; see [translation performance](document-translation-cost-20261028.md).

## Previous accepted document context release

Accepted `20261026T204500`, parent `20261026T200500`, source `b70a1b4db87562c72303a5191af4751c3a072e06`. Imported-document sentence context, complete body targeting, scientific follow-up with optional real sources and regenerated-block cache precedence are verified on the existing gggg paper. Final Edge fresh-session replay shows 33 correct body blocks without regeneration; native selection, passage entry, refresh and mobile-width checks pass. 167 architecture/document checks, production builds and exact-source CI 40324212935 pass. Public identity, owner Admin and anonymous boundaries, seven-service health, unchanged persistent backends, SHA-verified 40-table backup restore and current/parent images pass. Only app/caddy were recreated. Actual rollback and physical Mac Safari were not performed. This cumulative release preserves the intervening 193500 account work; its separate interaction acceptance is not implied. See [evidence and remaining limits](document-context-and-questions.md). Documentation commits after this source do not change deployed identity.

## Previous accepted progressive PDF reading

Production `20261024T013000`, parent `20261024T005500`, source `3e5101b06c5977e1d6901b87894be406ea08eb5e`. Exact-source CI 39993037301, 164 regressions, sequential production build, real gggg large/old PDFs, three live deepseek-flash routes and ledger, original integrity, health, unchanged persistent backends and fresh 40-table backup restore pass. Cold first frame 6.462 s; after 20 s reading, page four/five 37/32 ms; all 16 reading pages prepared by 42.676 s; cached refresh 3.621 s and reopen 1.044 s. Native preview text/layout is unchanged; eligible large raster images temporarily have reduced detail, then restore from the original. User declined additional cloud costs and relaxed exact WPS parity to practical reading fluency. Physical Mac Safari and subjective user acceptance are not claimed. See [evidence](document-controls-20261023.md). Later documentation commits do not change deployed source identity.


## Previous accepted Word selection repair

Accepted `20261023T185600`, parent `20261022T223000`, source `7442855c98f63070ee083f675cb7c0151d1d1ff9`. Public identity matches. This cumulative 11-file package adds a parent-side Word selection bridge for Safari without enabling scripts in the original frame. Real gggg WebKit double-click, re-drag and cross-line translation pass with visible Chinese output and no page errors. Local WebKit zoom and Chrome regression pass. 154 regressions, eight required fallback/billing tests, builds and exact-source CI 39940999462 pass. Live core AI routes prove deepseek-flash; private/Admin boundaries, health, unchanged backend IDs, fresh 40-table backup restore and retained current/parent images pass. Interrupted candidate 184500 never became production. See [evidence and remaining limitations](document-import-20261022.md). Physical Mac Safari and actual rollback were not performed. Later documentation commits do not change the deployed source identity.

## Previous accepted spelling release

已接受生产 `20261014T115435`，父版本 `20261014T111000`，源提交 `8991775275750a71a5b32a577ec354fbfed25a77`。公网身份与内部后端模式一致，精确 31 文件累计包通过稳定发布入口。74 项学习、90 项核心、8 项模型/计费回归，类型检查、生产构建、发布契约与源码 CI 通过；语音兼容 CI 通过。真实公网账号验证三种回忆选择、漏字/全对/多字批改、三次作答各保存一次、手机窄屏及全展开详情。划词含句译、词典、全文翻译均为 deepseek-flash 成功；账号/同步/Admin 边界、七服务健康、五后端身份不变、40 表备份校验与隔离恢复、当前/父回滚镜像通过。临时账号和凭据已精确清理。实际回滚未执行；真机移动键盘、Edge/Safari 拼写界面和用户视觉接受仍开放。 [Evidence](study-spelling-20261014.md). Later documentation-only commits do not change the deployed source identity.

## Previous accepted cold study entry release

Accepted `20261013T161000`, parent `20261013T075029`, source `1a7f9fcd41a50ddc27b279e27619acb0066c623a`, at 2026-10-13 08:21:36 UTC. The reviewed 21-file delta passed the stable locked entrypoint and public identity. Compact study transport, saved-detail reads, a small reminder and account view cache preserve server authority and the durable outbox. Exact-source CI, public controlled browser regression and signed-in read timings, anonymous/Admin boundaries, seven-service health, latest 081103Z SHA/39-table restore and current/parent images passed. Five backend identities and start times stayed unchanged. No real-user answer was submitted. [Evidence and limits](study-entry-performance.md). Later documentation commits do not change deployed source identity.

## Previous cumulative UI studio release

At the follow-up check, public production reported `20261013T075029`, parent `20261013T074100`, source `7c7f54a1b094a403c4aadfe8a1573f37c5fcba5e`, accepted at 2026-10-13 08:00:35 UTC. This cumulative successor includes the Reader retention source as a Git ancestor; stable contracts and health passed. The dedicated Reader release and its measured acceptance remain recorded below. UI studio changes and their feature-specific acceptance belong to [the studio record](ui-design-studio.md).

## Accepted Reader availability release

Accepted `20261013T074100`, parent `20261013T145900`, source `4cc51cb3388619ae5e7e435336a008852a9d0d48`, at 2026-10-13 07:43:28 UTC. The exact 27-file delta passed the stable locked entrypoint. Old-page Reader JS/CSS remain available from immutable shared storage, and Reader/CET failures have local retry/return actions. A real homepage held open across cutover loaded the old Reader from the server with unchanged document timeOrigin; repeat entry and blocked-load recovery passed. Exact-source CI, public HTTP byte/cache/compression/range checks, signed-in session/protocol-2 read, anonymous/Admin boundaries, seven-service health, SHA-verified 39-table isolated restore and current/parent images passed. Only app/caddy changed; five backend identities and start times are unchanged. [Evidence and limitations](release-safe-reader.md). Later documentation-only commits do not change the deployed source identity.

## Preserving already-open pages

All subsequent releases require `static-asset-retention-v1`: install the reviewed stable tools outside candidate archives, then retain current/candidate public build assets before cutover. `/opt/context-reader-shared/next-static` and its separate manifests survive image cleanup and app rollback. Do not expire hashed files to free space; capacity failure must stop release. Keep the current shared Caddy mount/route when rolling the app image back. Run `npm run test:release-safety` in CI and verify old-page article entry across an actual deployment. [Implementation, incident and acceptance evidence](release-safe-reader.md).

## Accepted study entry and notebook ordering release

Accepted `20261013T145900`, parent `20261013T063535`, source `516a1724697f5b60de7e6281aafd737cab3d4f48`. Stable guard, exact 43-file cumulative delta, public identity, local/server builds and exact-source CI passed. Warm entry, local display sorting and measured large-list rendering preserve the parent's durable outbox and cross-day/cross-tab recovery. Two controlled public browser runs, 71 targeted/90 critical checks, anonymous/recovery-Admin boundaries, health, latest SHA/39-table isolated restore and current/parent rollback images passed. Only app/caddy recreated; five backend identities unchanged. Guarded application-image retention resolved a disk threshold warning. Real new-answer writes for this task, physical devices and final user visual acceptance remain open. [Evidence and limits](study-entry-performance.md).

## Previous accepted study flow release

Accepted `20261013T063535`, parent `20261013T031701`, source `c95525c24986fb1c48ff11240a8f14fa9d7db636`. The exact reviewed 31-file cumulative archive passed the stable locked entrypoint. Reader and Study now share the dictionary window; pointer/programmatic content focus frames are suppressed, study answers persist locally and save in the background, and remaining learning/review plus completed-new counts stay distinct. Public delayed-save, cached related-word, counter/footer, account/sync/Admin, health, 39-table restore and parent-image checks passed; five backend container identities and start times are unchanged. See [study flow evidence and remaining device/visual gates](study-flow-20261013.md). Later documentation-only commits do not change the deployed source identity.

## Previous accepted UI design studio release

Accepted `20261013T031701`, parent `20261013T030124`, source `cc7280dcd65060acef641596e48199e910e5cdab`. Developer-only real-page UI studio and atomic draft/publish/rollback store are live. The initial 191-file release `20261013T030124` was followed by an exact 9-file patch through the stable locked entrypoint. Public identity, ten-scene browser checks, draft persistence/conflict/restore, account/sync/Admin boundaries, slow-asset regression, actual database concurrency/atomic audit, health, backup and parent image are verified. Only app/caddy changed; five backend container identities remained unchanged. No QA recipe was published. Full coverage, evidence and remaining user visual/device gates: [UI design studio](ui-design-studio.md). Later documentation-only commits do not change the deployed source identity.

The dated records below describe earlier releases; the identity above is current.

## Accepted vocabulary refinement and activity evidence

Accepted `20261010T223500`, parent `20261010T153500`, source `6a0829e0b454beec9d2e8795e5700c41d4393803`. Exact 62-file cumulative archive passed the stable single-writer guard. Public/state/current identity agrees with mainland_internal. Local/server builds; 90 critical, 19 targeted, 8 provider/billing, 9 contracts; isolated evidence SQL; real hook and mocked UI browser regressions; signed-in Flash reading core, native study/settings/stats/undo, protocol-2/Admin, public desktop/mobile day/night UI, 35-table SHA-verified restore and parent image passed. Only app/caddy replaced; five backend identities unchanged. Exact disposable QA removal preserved anonymized cost audit. User authorized retiring Anki UI, not historical data. [Evidence and remaining visual/device gates](study-refinement-20261010.md).


## Accepted study UI and claimable rewards release

已生产接受 `20261010T153500`，parent `20261010T151700`，source `e4000f13a5438eeb714176cfb3b53bd615fe4feb`。首轮接入为 `20261010T151700`，parent `20261010T142500`，source `329d0650c6f655fbc5771452e9b495a4e4535e21`。39文件累计接入+2文件快速确认修正均经稳定发布入口；公网返回精确身份及 `mainland_internal`。 Only app/caddy recreated; all five backend container identities unchanged. Builds, 90 critical, 15 study/profile, eight provider/billing, nine contracts, isolated SQL and concurrency, real signed-in Flash core, study/account/sync/Admin, browser reward claim/pause, 35-table verified backup restore and parent image passed. Exact disposable QA cleanup retained provider-cost audit. [Evidence and open visual/device gates](study-ui-20261010.md).

## Previous accepted daily editorial sorting release

Accepted 20261010T142500, parent 20261010T105000, source 27ae351239ee9d8d240e20ffee65acee36a93b66. Exact 18-file cumulative delta via stable guard; public identity reports mainland_internal. Local/server builds, nine contracts, 109 critical/editorial tests, eight provider/billing tests and real five-category daily/historical sorting passed. Repeated cron/timer calls preserve order, inventory, spending and accepted email. Signed-in Flash core, account/sync/Admin, health, 34-table backup restore and parent image passed. Only app/caddy recreated. See [evidence](editorial-shuffle-20261010.md), including the timestamp-verified orphan discovery-lease recovery. Later evidence commits do not change deployed source identity.

## Current accepted editorial reliability release

Accepted `20261006T122200`, parent `20261006T121000`, source `b2f55edd29877c228de598896f6b80a9e961edc9`. Public identity and stable entrypoint agree with mainland_internal. Cumulative 41/5/3-file releases retain accepted runtime history. Local/server builds, 90 critical, 82 editorial/source, 8 provider/billing and nine contracts pass; real signed-in Flash core, protocol-2/Admin, live published bodies/51 images, seven-service health, SHA-verified 34-table restore and parent rollback image verified. Only app/caddy replaced; backend uptimes unchanged. Hourly feed discovery has no model spend and the enabled timer continues without publication-count stop. [Evidence and limits](editorial-reliability-20261006.md). Later documentation commits do not change deployed source identity.


## Current accepted native FSRS study release

Accepted `20261006T000033`, parent `20261005T131000`, source `704a0b776d218fe397e8501e986db928419cd0cd`. Exact 62-file cumulative delta passed the stable locked entrypoint, clean-source/parent/contracts checks and local/server builds. Public connectivity and accepted identity agree with `mainland_internal`. Ninety critical tests, FSRS/profile/provider/billing regressions, isolated restored SQL and eight-request reward concurrency passed. Real signed-in Flash reading core, protocol-2, native study save/retry/pause/source return, real one-point reward, five-point profile/replay, Admin save/boundaries, seven-service health, SHA-verified 34-table restore and current/parent images passed. Only app/caddy recreated. Test identity and grants removed; anonymized provider-cost audit retained. Anki preserved; history migration, personal weight training, physical-device and final user visual acceptance remain open. [Evidence and limits](vocabulary-study-release.md). Later documentation commits do not change production source identity.

## Previous accepted dictionary replay and pronunciation release

Accepted `20261004T212050`, parent `20261004T164800`, source `9c77b1694b257ad0aa1492424f8842a0bcea0b3f`, at `2026-10-04T13:31:05.535125Z`. Exact reviewed 28-file cumulative delta through the stable locked entrypoint; public identity/current/accepted state agree with mainland_internal. Builds, 89 critical and 44 targeted tests, release contracts, public history replay after refresh with zero generation calls, complete server snapshots without client upload, three same-result account replays without additional points, protocol-2/Admin/ownership boundaries, seven-service health, SHA-verified 23-table isolated backup restore and accepted parent rollback image passed. Only app/caddy recreated; backend uptimes remain unchanged. The disposable QA account and billing references were removed by exact identity, while provider cost audit remains. Auditory correctness/speed, physical-device and cross-browser acceptance remain open. [Evidence and limits](dictionary-replay-and-pronunciation.md). Documentation commits do not change deployed source identity.

## Previous accepted editorial recovery release

Accepted `20261004T164800`, parent `20261004T160500`, source `efff93b47848ff055dc4e7b7d8f8519260e485ed`. Exact 13-file cumulative delta via the stable locked entrypoint; public/current/state match mainland_internal. Builds, 89 core, three curation body tests plus inherited discovery/date/runtime/distribution coverage, nine contracts, forced independent fallback with one charge, signed-in three-function DeepSeek Flash/1+5+10 points, account/protocol-2/Admin boundaries, seven-service health, SHA-verified 23-table isolated restore and current/parent rollback images passed. Only app/caddy recreated; database/Auth/REST/Storage/gateway start times are unchanged. Automatic recovery plus 23 backlog releases produced 100 (51/17/15/17), final SMTP count 100; the actual 143342-byte curation save and foreign-origin/oversize bounds passed, and the timer is active/enabled. Final outcomes are tracked in [recovery evidence](editorial-recovery-20261004.md). Prior physical-device/visual acceptance gaps remain. Documentation commits do not change deployed source identity.

## Previous accepted publication preloading release

Accepted `20261003T005114`, parent `20261003T003600`, source `92f93af4fc69663e2c0592498507d0c53f8534bb`. The exact 19-file corrective delta cumulatively retains billing, CET and Ballpit lifecycle changes. Public identity reports mainland_internal; stable guard, builds, 89 core/13 media/7 loading/13 targeted regressions, nine contracts, signed-in three-function DeepSeek Flash core, Reader return, Admin/sync boundaries, seven-service health, SHA-verified 23-table backup restore and current/parent images passed. Only app/caddy recreated. Cold rapid scrolling still has measured missing images and long frames; physical-device, Edge and user motion acceptance remain open. [Evidence and limits](publication-preload-release.md). Documentation commits do not change the deployed source identity.

## Previous accepted Ballpit lifecycle and blue billing release

Accepted `20261003T002000`, parent `20261002T233200`, source `9ca86e4a77d94d2ea8c3322b7db4ecf1d84dc655`, at `2026-10-02T16:20:57.769093Z`. Public connectivity, server accepted state and current release agree with `mainland_internal`. The 40-file delta includes 33 previously accepted documentation/evidence updates; runtime changes are confined to home cover synchronization and billing colors. Only app/caddy recreated. The earlier candidate `20261003T001500` was interrupted by an SSH reset during build, never accepted; its directory was preserved, and a newly packaged candidate used the unchanged accepted parent and stable guarded entrypoint through a transient systemd unit.

Public repeat-flow/core/account/Admin/health/23-table backup restore and rollback-image evidence passed with the network and visual limits documented in [release evidence](ballpit-scroll-lifecycle-release.md). No backend or billing-rule migration.


## Previous accepted unified billing release

Accepted `20261002T233200`, parent `20261002T232000`, source `38bba496bf233a2d4f6cac0a16b74a3ee1336ec4`, at `2026-10-02T15:36:08Z`. Public identity/current/accepted state agree. The initial 52-file billing release `20261002T232000` (parent `20261002T225700`, source `d2fbd6224c44a26b0481d810a97d5d64270ad9af`) and final three-file keyboard correction retain all CET work. Unified points, dynamic prices/Admin, purchase/credit/annual monthly grants and Native integration are deployed; actual payment is disabled pending merchant setup. Core/billing/CET/media/loading, SQL/concurrency/legacy contracts, build and egress checks passed. Real signed-in 1+5+2+10=18 point ledger, sync, pricing/Menu/Admin, threshold/exhaustion, guest CET returns, seven-service health, 23-table backup restore and current/parent images verified. Real payment/refund, physical-device and final user visual acceptance remain open. [Evidence](unified-billing-release.md).


## Current accepted CET marking and translation fix

Accepted `20261002T225700`, parent `20261002T202624`, source `ae4ece526668fa14bc1636445821f98291e500ae`, at 2026-10-02 14:59:16 UTC. Public mainland identity and accepted state agree. Paused annotation edits, margin selection capture, end-of-text rendering, underline spacing and question-inclusive translation are deployed. 95 CET, 89 core tests, nine contracts, local/server builds, public paused menu and complete 32-block translation, account/sync/Admin, seven-service health, 17-table isolated backup restore and current/parent images passed. Only app/caddy recreated. Physical touch, Edge/Safari and user visual acceptance remain open. [Evidence](cet-mark-translation-release.md).

## Previous accepted listening source cleanup

Accepted `20261002T202624`, parent `20261002T201050`, source `205c32b7a5d17c51c0126bfbffca9b58b21fb3fc`, at 2026-10-02 12:30:26 UTC. Public release/parent and mainland backend, current symlink, accepted state and immutable source manifest agree. The cumulative two-step cleanup removes 18 verified source-watermark/footer fields in eight listening papers; the initial 35-file release `20261002T201050` removed fifteen, then this fourteen-file follow-up removes three distorted explanation marks. Original nineteen baseline hashes are retained; six reviewed files reconstruct byte-for-byte on reversing their exact edits, thirteen remain unchanged. Answers, audio, material groups, fixed scopes and submitted historical snapshots are preserved. Ninety CET, eighty-nine core, eight provider/billing regressions, nine protected contracts, egress checks, local/server builds, real public Reader grading/lookup and 393px rendering, full public catalogue/source/61-audio audit, two production sync clients, signed-in default model with one charge, Admin, seven-service health, fresh seventeen-table isolated backup restore and current/parent images passed. Only app/caddy recreated. Full-library human proofreading and physical-device/Edge acceptance remain open. [Evidence and limits](cet-listening-watermark-release.md). Later documentation-only main commits do not change production source identity.

## Previous accepted GitHub listening supplement

Accepted `20261002T190651`, parent `20261002T183827`, source `2958b1ccce2ee6b563afb21137eaa593b81617c0`, at 2026-10-02 11:10:50 UTC. Public release/parent, accepted state and current symlink agree. The 19-file original-format correction follows the 84-file supplement `20261002T183827` (parent `20261002T154123`, source `6823891a849ff3378932d9b25b6579834b90af5d`). Static SHA audio is separate from the archive; 62 papers/1550 questions/465 originals/61 recordings, old nineteen byte hashes and reading scopes remain valid. Stable guard/lock/contracts, builds, real Reader/history/playback, protocol-2 clients, signed-in default model/one charge, Admin, health, verified backup and current/parent images passed. Only app/caddy recreated. Human proofreading/full listening, physical devices and user judgment remain open. [Evidence and limits](cet-listening-supplement-release.md). Later documentation commits do not change the production source identity.

## Previous accepted homepage title rise release

Accepted `20261002T154123`, parent `20261002T152318`, source `e487bf297ce33751e9bb4196203f6fca660a7cb2`, at 2026-10-02 07:45:20 UTC. Public mainland identity, accepted state and current symlink agree. Exact 12-file cumulative delta; only app/caddy recreated. The original-audio listening and source corrections remain included. Guest title rise/fade keyframes, guest/member 6px hierarchy, CET previews/bridge, signed-in reading core with default DeepSeek Flash and one charge, nine contracts, builds, Admin/health, latest SHA-verified 17-table restore and current/parent images passed. Physical-device, Edge and user motion judgment remain open. [Release evidence](home-resource-rise-20261002.md). Later documentation-only merges do not change the deployed source identity.

## Previous accepted CET listening release

Accepted `20261002T152318`, parent `20261002T145029`, source `1667d2f8df69a8cdd7b8b2684432e5701d28ace6`, at 2026-10-02 07:27:35 UTC. Public mainland identity, accepted state and symlink agree. Exact nine-file corrective delta follows the cumulative 70-file listening release `20261002T145029`; only app/caddy recreated. Original audio is SHA-verified in a readonly static mount, independent of the source archive. Native MP3/M4A, real 55-question Reader submit, answer/original lookup, two protocol-2 clients, signed-in core model/billing, Admin/health/17-table isolated restore and current/parent images passed. Human full listening/OCR proofreading and physical-device/browser/user visual gates remain open. [Release evidence](cet-listening-release.md). Later evidence-only main commits do not change the production source identity.

## Previous accepted homepage resource release

Accepted `20261001T202200`, parent `20261001T133400`, source `1f9366c16a12d9208a879220ff4d58c41e690c11`, accepted at 2026-10-01 12:27:59 UTC. Public mainland identity, accepted state and current symlink agree. Exact 24-file cumulative delta; only app/caddy recreated. The preceding CET editing/pronunciation releases remain included. Browser/core/account/Admin/health/17-table isolated restore and current/parent image evidence, plus remaining visual/device gates: [resource handoff](home-cet-motion-20261001.md). Later evidence-only commits do not change this deployed source identity.

This file is the final-state contract for parallel development and mainland production releases. It exists to prevent a later task from silently publishing an older source snapshot and removing work that another task already shipped.

## Previous accepted release (2026-10-01 CET inline formatting)

Accepted `20261001T133400`, parent `20261001T132600`, source `3a4edb459e8bfe86fcb40fd889a647c5bd6aa40b`. Cumulative from `20261001T101112` through the inline editor `20261001T131000` and editor-message `20261001T132600`. Developer formatting now edits in the real passage and updates immediately after saving; blank paragraphs and soft breaks survive reopening. The intrusive timer-adjustment line is removed. 78 CET, 89 core and 8 provider/billing regressions, nine contracts, local/server builds, signed-in reading core, public editor persistence, day/night desktop/mobile, health, backup restore and rollback images passed. Only app/caddy recreated. Physical-device, Edge, cross-device and user visual acceptance remain open; see [release evidence](cet-inline-layout-release.md).

## Previous accepted release (2026-10-01 pronunciation)

Accepted `20261001T101112`, parent `20260930T120723`, source `0cd406d09026ba36a3a75e1434e7279f06e0f1e0`. Public connectivity, current symlink and accepted state agree with mainland_internal. Ordinary dictionary words use the English voice's normal reading; genuinely different part-of-speech pronunciations use supported CMU phonemes with stress, bypassing the incorrect IPA SSML cache. Guest hover navigation now remains clickable across its gaps. Nineteen reviewed files, 111 regressions, nine contracts, types and local/server production builds passed. Public audio synthesis/download took 751–878 ms on four misses, cached requests 61–251 ms; repeated browser playback reused its local media without another request. Public guest menu, account/sync/Admin boundaries, recovery Admin, seven-service health, SHA-verified isolated 17-table restore and current/parent images passed. Only app/caddy recreated. Full pronunciation/listening and physical-device acceptance remain open; see [pronunciation evidence](pronunciation-20261001.md).

## Previous accepted release (2026-09-30)

Accepted `20260930T120723`, parent `20260930T113229`, source `4eb1f036e1d508268e5dbbce760c8a4b56d892e9`. Public connectivity, current symlink and accepted state agree with mainland_internal. CET by-type navigation shows current position over the accessible type total, follows saved back/forward order and only draws new material at the tail; paused tests keep the passage and questions visible. The accepted dictionary changes are retained by an explicit merge. Twelve reviewed files, local/server builds, 76 CET/89 core/15 pronunciation regressions, nine contracts, egress guard, public browser/API checks, seven-service health, a fresh isolated 17-table restore and current/parent images passed. Only app/caddy recreated. Physical touch and signed-in cross-device verification remain open; see [navigation and pause evidence](cet-navigation-pause-release.md).

## Previous accepted release (2026-09-30 dictionary)

Accepted `20260930T113229`, parent `20260930T091812`, source `101d6df3d120bb9f3e365da3dc6f1cf5ede90f0b`, confirmed in the accepted state before integration. It simplified the dictionary pronunciation area and bound playback/cache identity to the selected IPA. Its unsupported IPA synthesis was corrected in the 2026-10-01 release. Historical checks and listening limits are documented in [dictionary evidence](lookup-pdf-20260930.md).

## Previous accepted release (2026-09-30 CET PDF/Menu)

Accepted `20260930T091812`, parent `20260929T232511`, source `fb1e5720f20fa574c35d9b27d2f5cc015dff4cc6`. The parent `20260929T232511` carried the `1234.pdf` CET corrections from source `00b027faa7dd6c1793f84b673dda067c1e94309f`, itself based on `20260929T144645`. Final release makes the homepage Menu available on first click while account loading is still visible. Public `/api/connectivity`, server current/state and `mainland_internal` agree. CET browser interactions, 75 CET/89 core/6 media regressions, nine release contracts, production builds, seven-service health, isolated 17-table backup restore, and current/parent images passed; only app/caddy were recreated. Physical touch, signed-in cross-device replay and live signed-in translation remain open; see [1234.pdf release evidence](cet-pdf-1234-release.md).

## Previous accepted release (2026-09-29)

Accepted `20260929T144645`, parent `20260928T125723`, source `43d96fa9014f3e2ef9db3c43ca01c43672830ad7`. Public identity, current symlink and accepted state agree with mainland_internal. This cumulative release improves editorial provider response handling and source selection; the production setting now enables verified The Conversation regional Business feeds and CNBC Economy, with DeepSeek Flash primary and MiMo fallback. Protected contracts, local/server builds, public homepage/article/account/Admin boundaries, seven-service health, isolated 16-table backup restore and current/parent images passed. Only app/caddy recreated. The next full-day editorial yield is unverified; see [editorial audit](editorial-supply-20260929.md). Earlier loading/HD fast-scroll image misses and incomplete visual/device acceptance remain documented in [loading release evidence](loading-hd-release.md).

## Previous accepted release (2026-09-28)

Accepted `20260928T125723`, parent `20260927T091952`, source `e766f905ecb76aa5078a4ddbfa87eee78d14e6a2`. Public identity, release state and current symlink agree with `mainland_internal`. CET self-test now keeps colored passage underlines in its own immutable result, and by-type progress counts distinct viewed units across practice, self-test and direct year selection. The obsolete self-test footer hint was removed. The accepted release includes 32 reviewed file changes from the previous production source; 71 CET regressions, release contracts, local/server builds, public guest interaction, anonymous account/Admin boundaries, seven-service health, latest-backup isolated 16-table restore and current/parent images passed. Only app/caddy were recreated. Physical touch, signed-in cross-device replay and final visual acceptance remain open. See [CET underline release](cet-underline-progress-release.md).

## Previous accepted release (2026-09-27)

Accepted `20260927T091952`, parent `20260927T031000`, source `00f34707feaedc8419bfc7737ae521bd38bd9eea`. Public identity, current symlink and accepted state agreed with mainland_internal at that release. Includes loading/HD resource improvements and live-account library access while retaining the visual journey. User explicitly requested this release with the known fast-scroll image misses retained; the full optimization acceptance matrix is not complete. 194 automatic regressions, release/egress guards, local/server builds, public member library/Reader/AI/sync smoke, anonymous boundaries, health, isolated16-table restore and current/parent images passed. Only app/caddy recreated. See [loading release evidence](loading-hd-release.md).

## The three different copies of “the code”

- The shared working directory is an editing surface. It may contain incomplete and unrelated changes from several tasks and is never a production source.
- A Git commit in a dedicated release worktree is the reviewed integration source. It is immutable and gives every included change durable history.
- `/opt/context-reader-releases/<releaseId>` is the immutable production snapshot built from that commit. `/opt/context-reader-current` points to exactly one accepted snapshot.

A local edit can remain present while production uses a later package that omitted it. Conversely, an uncommitted local edit can be overwritten by another session. Only a clean integration commit plus an accepted release manifest connects local work to production.

## Required workflow

1. Read the public `/api/connectivity` identity and the server's `/opt/context-reader-release-state.json`. Treat its `releaseId` as the only valid parent.
2. Create a dedicated Git worktree and integration branch from the source commit recorded for that accepted release. Never build a production archive from the shared dirty workspace.
3. Merge or reapply all intended task commits into that worktree. Resolve conflicts there; do not copy a whole old candidate over the current production source.
4. Run `npm ci`, `npm run verify:release-contracts`, the production build and affected tests. Commit the complete result. The worktree must be clean.
5. Review the exact parent-to-candidate file delta and store it as a JSON array. Run `ops/mainland/package-release.py`; it refuses a dirty checkout, a mismatched Git SHA, undeclared changes and false changed-file entries.
6. Upload the archive and invoke the stable server command `/opt/context-reader/bin/deploy-release RELEASE_ID ARCHIVE_PATH`. Do not execute `deploy-release.sh` from the candidate directory as the authority for that candidate.
7. The server takes `/var/lock/context-reader-deploy.lock`, validates the manifest and protected contracts, compares the archive byte inventory to its declared delta, builds a candidate image, checks its release identity and `backendMode: "mainland_internal"`, rechecks the parent immediately before cutover, then recreates only `app` and `caddy`.
8. Verify the public `/api/connectivity` reports the exact release and parent ids plus `backendMode: "mainland_internal"`. Then verify the affected UI/API behavior, account/sync/Admin boundaries, full-stack health, latest backup restore and rollback image. Only after those checks may the task say “production deployed”.

The mutable bootstrap checkout at `/opt/context-reader/ops/mainland` is not a release source. It may retain core-service maintenance material, but it must never be used to recreate `app`; doing so can bypass cumulative release files and environment overrides. Production app recovery must use the accepted snapshot resolved by `/opt/context-reader-current` or the stable release entrypoint.

The isolated `ops/vercel-overseas-fetcher/` project has its own Vercel deployment lifecycle and may expose only `api/fetch.mjs`. Never deploy the repository root or full Next.js app to that project. Its server-only token must be rotated independently and installed only in ignored Vercel/mainland runtime environments. Changing the mainland caller still requires this complete versioned release workflow; changing only the relay does not authorize an application, database, or legacy Vercel deployment.

## 批量更新背词词典

在正式站应用已采用新词典规则后，可以用 `scripts/study-dictionary-batch.py` 批量重新生成站主背词列表的独立词条。将该脚本与同目录的 `regenerate-study-dictionary.mjs` 一并安装到服务器的 root 专用目录。在健康的正式应用容器运行期间执行以下命令。

```sh
sudo python3 study-dictionary-batch.py plan RELEASE_ID
sudo python3 study-dictionary-batch.py start RELEASE_ID --expect-count QUERY_COUNT
sudo python3 study-dictionary-batch.py status JOB_ID
sudo python3 study-dictionary-batch.py resume JOB_ID
```

预览只读取数量。启动前把目标词卡和对应的词典快照备份到服务器的 `/var/lib/context-reader/dictionary-batches/JOB_ID`。任务在 systemd 后台通过正常登录态词典接口运行，每次生成按现有规则记入用量。任务校验云端保存结果、词卡 ID、创建时间、卡片模式和 Anki 关联。试跑 3 条通过后再以四路并发继续。恢复命令先核对词卡范围，再按备份时间跳过已有完整新版例句的词。失败日志和备份含账号数据，仅站主运维权限可读。应用容器切换会中断在途任务，发布前应检查是否有批量任务在运行。

## Parallel-session behavior

Development may run in parallel in separate branches/worktrees. Production integration is deliberately serialized:

- Start each code task with `powershell -File scripts/new-task-worktree.ps1 -TaskName <short-name> -BaseRef <reviewed-base>`. The helper creates only a `codex/*` branch below `artifacts/task-worktrees/` and refuses an existing branch or directory.
- Keep task worktrees bounded: 8 is the normal retained target and 12 is the hard cap. On creation, clean worktrees older than 24 hours are removed oldest-first when needed, including unmerged task directories at the hard cap; their branches and commits remain available. Current, dirty, locked, recent, detached, and orphan directories are never auto-removed, and creation stops if those protections prevent convergence below 12.
- Commit each task before handoff. Production integration merges or cherry-picks those commits; it never copies one worktree wholesale over another.
- After handoff, remove the task worktree promptly rather than retaining its `node_modules` and `.next` outputs as an informal backup. Git branches and commits are the durable history.

- If two tasks package from the same parent, the first accepted release advances production. The second package is rejected with `parent release mismatch` and must be integrated again on top of the new parent.
- If two deploy commands overlap, the second is rejected by the global deployment lock.
- If a package accidentally includes another task's unfinished file, the exact `changedFiles` comparison rejects it unless the file was explicitly reviewed.
- If a later candidate drops a protected behavior such as current-form phonetic ownership, the stable server verifier rejects it even if its own candidate scripts were weakened.

Do not bypass a rejection by changing only the parent id, weakening the verifier, deleting a contract or running the candidate's deploy script directly. Rebuild a cumulative candidate from the current accepted release.

## Release identity and audit

Every release manifest contains:

- `releaseId`: immutable timestamp id of the candidate;
- `parentReleaseId`: exact accepted production parent;
- `sourceRevision`: full 40-character Git commit of the clean release worktree;
- `guardVersion`: minimum stable deploy-guard version;
- `requiredContracts`: cumulative protected behavior contracts;
- `changedFiles`: exact reviewed parent-to-candidate delta.

The application exposes its embedded release and parent ids through `/api/connectivity`. After acceptance, the server writes `/opt/context-reader-release-state.json` and appends the same identity to `/var/log/context-reader-release-audit.jsonl`. These records distinguish “code exists locally”, “candidate built”, and “production accepted”.

## Recovery

If production behavior does not match the expected release:

1. Stop describing it as deployed and record the observed public release id.
2. Preserve the current snapshot and audit log; do not delete evidence.
3. Locate the missing change by its task commit or historical accepted release.
4. Create a cumulative candidate from the current accepted production source, merge the missing commit and repeat the full guarded workflow.
5. Roll back only to a known accepted image when the current version is unsafe; a rollback also becomes the next explicit production parent.

## Application-image retention

The production host keeps `latest`, accepted and candidate tags for both the active release and its direct parent. `ops/mainland/prune-release-images.sh` takes the same global deployment lock, resolves those two releases from the current symlink and release-state file, refuses to run if a protected tag is missing, removes only older `context-reader-app` tags, and then prunes unused dangling layers. Its daily systemd timer does not remove containers, volumes, databases, backups, immutable release directories or images used by the core services. Any broader Docker cleanup requires a separate inventory and explicit approval.

## GitHub synchronization gate

After each completed and validated update, push the reviewed task branch and integrate the cumulative accepted production source plus final documentation into default `main`. Branch-only delivery does not update ChatGPT's default repository context. Start from the live accepted `sourceRevision`, merge the current remote main without dropping its history, review conflicts, and verify the integration. Use a normal non-force push; a concurrent main update requires fetch/re-integration. Check `git ls-remote origin refs/heads/main` equals the exact integration SHA before reporting GitHub synchronized. Do not checkout/reset the shared dirty main worktree to perform this operation; push the dedicated integration branch to main explicitly. A source-only sync does not authorize or require redeployment.

Local integration validation on 2026-09-18 passed the production build, 89 critical regressions, 22 targeted quota/pronunciation/storage/session regressions, release contracts and the static egress guard. The application code matches the accepted production source; only documentation, ignore rules and reviewed workstation worktree scripts differ. Remote publication evidence belongs in the dated product journey entry.

## Previous second-round acceptance

已发布 `20260924T041127`，父版本 `20260923T161000`，生产 sourceRevision `9682ee7d2f33301edf0f9116ca556266a5740c83`。公网为 `mainland_internal`，与服务器 current/state 一致。正式接受北京时间2026-09-24 12:18:08。32CET/89关键/22AI路由用量测试、9保护契约、出口审计、lint与本机/服务器build通过。真实生产新旧v2/v3客户端跨两IndexedDB环境同步、普通文章保持、AI三功能默认模型及各一次计费、Admin边界、7服务、16表备份恢复及当前/父镜像通过；精准清理本轮合成账号。仅重建app/caddy，未回滚。本机真实Reader日夜桌面/手机已验，公网视觉受浏览器连接超时影响未复验，P06部分通过；完整证据见 [第二轮发布记录](cet-revision2-release.md)。

### Previous image acceptance

最新图片层修复已发布 `20260923T161000`（parent `20260923T150500`，source `aeba5ab75060feb7b0bb122072e60ee4eeb67547`）。原高清封面恢复为所有近视口/指针进入卡片的最终图片，预览与高清共用原 3D 图片层。组件实际挂载测试覆盖倾斜/复位、关闭动效、近视口高清请求和加载成功覆盖预览；核心回归、展开动效回归、本机/服务器正式构建、发布契约及出口审计通过。公网版本/父版本/大陆内部模式与软链接一致，首页有真实预览 img 元素，匿名同步/Admin 为 401，七服务及当前/父镜像正常；仅重建 app/caddy。浏览器连接失败，视觉验收保持开放。

### Previous accepted CET release

已上线 `20260923T150500`（parent `20260923T133000`，source `5c2b8dc6925d3ef13a98ffd938c67a474e417199`）。公共 `/api/connectivity` 与 `/opt/context-reader-current` 核对一致且为 `mainland_internal`。累计 132 项回归（89 核心、22 CET、21 同步/目录/用量）、本机和服务器正式构建、发布契约及出口审计通过。公网游客每级六套、签入目录四级 25/六级 28 套、单卷材料身份/答案解析、匿名同步/Admin 边界通过；合成账号注册、会话、登录、三个 CET v2 命名空间往返及旧版本写入 409 拒绝通过，三次验收账号已按精确 id/昵称/创建日期清理。恢复 Admin、七服务健康、最新备份隔离恢复 16 表和当前/父回滚镜像通过；仅重建 app/caddy。

本机最终生产构建实际检查了 1440×900 启动页/侧栏、390×844 无横向溢出与选词列表、夜间正文、刷新后继续保留草稿、按篇提交和下一篇独立作答、历史 Escape 关闭；修复新增侧栏标签被原图标网格挤成竖排的问题。正式站浏览器在复查时连接中断，公网视觉复查及用户最终观感验收仍开放，不能把 API 验证等同于视觉确认。既有精选图片动效文件与直接父版本保持一致；完整目录首次冷加载问题继续见 featured-image-scroll-open-issue.md。

### Previous featured-motion acceptance

已上线 `20260923T133000`（parent `20260923T130100`，source `00e106ecf4bd57a6f2c525f5080780d5e160e195`）。此版恢复上一轮误关的展开库存图片出现/离开/再次进入动效和按用户偏好启用的指针反馈；`AGENTS.md`、首页契约及受保护发布检查已明确禁止把关闭既有动效当成性能优化。公共 `/api/connectivity` 报告准确版本/父版本及 `mainland_internal`，`/opt/context-reader-current` 指向准确发布目录；线上 CSS 有 0.90 入场状态且无展开库存动效禁用规则。479 个既有封面预览均为 256×192，另两篇旧文纯文本；目录缓存重复请求此前在线验证 304、零正文，双路首次冷目录仍需 17.68/20.44 秒。正式构建、420 卡动效回归、发布契约、出口审计、七服务健康、匿名账号/Admin 边界与当前/父镜像通过；仅重建 app/caddy。独立 critical 套件因既有 `server-only` 缺失而未执行；浏览器工具不可用，登录快滑、动效和返回卡片的视觉验收仍开放，详见 [精选图片滚动问题](featured-image-scroll-open-issue.md)。

### Previous performance acceptance

Accepted production `20260922T102600`, parent `20260922T101400`, source `bb50d2ba144737e23ef436eb61726012c0cb6c1b`. Public mainland identity and current symlink agree. Three-user desktop/mobile cold readiness is 1.46–3.32 s on the final release; aligned Menu/dictionary/Reader and isolated concurrent account save/sync/conflict checks passed during the code series. Final video samples have zero continuous-playback buffering, but cold start still reaches 5.37 s: do not claim every operation has zero waiting or unrestricted 1,000-DAU certification. All 426 published records and visible fields remain; exact first showcases are SSR and the full catalogue loads progressively. Builds, 105 focused regressions, release contracts, egress audit and 113 live byte-identical Brotli assets pass. Recovery Admin reads, anonymous boundaries, seven-service health, isolated 16-table backup restore and accepted current/parent images pass. Three synthetic accounts were deleted by exact id/name/time predicates. Only app/caddy recreated; no infrastructure purchase, model/quota change or backend restart. See cold-start-performance.md for complete evidence and limits.

The intermediate `20260922T090800` root rendering incident was rolled back and fixed before subsequent acceptance. The separately reviewed stable deploy entrypoint now checks the real candidate homepage before cutover, while retaining its global lock, parent checks and protected contracts. The deployed-source SHA and the later documentation-only main integration are distinct; source edits or branch-only pushes are not production acceptance.

## Current accepted CET revision 4 release

Accepted `20260925T163006`, parent `20260924T184912`, source `b6c64c6e089481c0153cdc0f48c805cf7c08528f`; public backend is mainland_internal. The regional npm build registry preserves lockfile versions and integrity verification. The stable entrypoint verified the exact 42-file delta and only recreated app/caddy. Actual public checks, backup restore and rollback-image evidence: [revision 4 release](cet-revision4-release.md). Subsequent evidence-only main commits do not change the production source identity.


## 2026-10-05 Accepted editorial supply and cost repair

已接受20261005T131000，parent 20261005T124000，source 570bdbb13dd4d7876ed0ac231bee42fa99af9a74；公网mainland_internal身份一致。今日58补齐61篇（时事16/科学17/文化15/商业13），新增3次审核¥0.006604，全日103次/¥0.470085，无未知预留。SMTP接受完成邮件，count61，timestamp1791176972485；不等于收件箱送达证明。明日6日06:00运行，实际结果仍待观察。152回归、本地/服务器构建、九契约、出口审计、真实登录核心Flash/协议2/Admin边界/三文章回放及图片200、健康/23表备份隔离恢复/父镜像通过；仅app/caddy重建，后台服务启动时间未变。QA身份及账单按精确条件清理。重复cron和定时器未增加费用或重发邮件。 修复20秒图片核验被25秒直连耗尽的问题，The Conversation恢复、Guardian扩展五商业分栏；ICN/Nieman确定页面募捐导航模块清理保留完整正文/图片/401词/v3门槛。同内容通过缓存不足48小时，held七天，过期缓存新闻先拦截；只在来源耗尽且有剩余预算/次数/处理时间时上午再补位一次。日常/补齐/历史候选分别计费，仍共享预算。 4日¥0.555424含按用户要求批处理历史候选¥0.308713。详见 [当前证据](editorial-efficiency-20261005.md)。

## 2026-12-05 · 私人站与分块首页

大陆正式版本 `20261205T162902`，父版本 `20261205T160905`，生产源码 `79dab72a2bf61d5b79f085fce4ecb9261694945e`。首个私人站版本的父版本是 `20261203T203153`。服务器清单与主域名的版本、父版本和 mainland_internal 标记一致。两次切换只重建应用和 Caddy，当前和父版本回滚镜像均已核验。镜像保留任务和健康检查通过，系统盘占用 77%，备份、恢复验证和待办提醒定时器处于启用运行状态。

正式站已登录 Chrome 确认五块入口及插图显示。访客检查覆盖 20 个页面、数据、音频、存储及身份验证入口，另有 5 条停用的账号流程返回 403。旧 Vercel 固定域名已改为跳转，旧接口拒绝写入。正式站主会话完成真实划词、全文翻译、独立查词和进入背词面板。核验 Dot 摘要所依赖的生产数据查询时仅检查返回结构，未签发生产连接码。浏览器隔离测试验证授权范围及撤销，也验证手工睡眠写入。移动设备实机、Mac 实机发布、站主主账号的 Dot 授权与华为云授权分别待本人接入。GitHub 完整自动化已覆盖该生产源码。[运行记录](https://github.com/galio111/context-reader/actions/runs/47499261991) · [跨设备交接](personal-workspace.md)

## 2026-12-05 · 首页居中、私有日记与按小时同步睡眠

正式版本 `20261205T172546`，父版本 `20261205T171334`，源码 `b4f42e4402ccb717a5bbeb35ec554e1d951afae6`。父版本引入本机日记导入、网页编辑、只读日记和 Intervals.icu 同步。当前版本按站主反馈移除首页标题，统一「返回首页」，桌面和手机的六块入口在屏幕中央。

Edge 验证 320、390、700、768、1280 像素宽度的等大布局、水平垂直中心、专区往返、Word 导出、Dot 授权与撤销。用无私人内容的 Word 测试文件改写和追加段落，导出后用原生 Word 打开并渲染，原图和文档其他部件完整。导入去重、网页修订保留和冲突保护通过数据库事务回滚测试。正式站主浏览器验证日记目录、已导入正文和视频控件。睡眠定时任务已启动，手机和 Intervals.icu 联通待本人授权。Mac 部署公钥已登记，Mac 实机首次连接待本人验证。主账号 Dot 的外部会话由站主完成登录。

两个版本运行同一套阅读服务。20261205T171334 的站主会话验收覆盖划词、句译、全文翻译和独立查词。最终版本的访客访问日记和各专区转至登录，私有正文、附件与个人 API 受保护。生产提供方记录为 DeepSeek Flash，独立故障转移与单次计量回归通过。线上服务健康检查与当前、父版本镜像保留任务通过。[GitHub 验证](https://github.com/galio111/context-reader/actions/runs/47504191476) · [操作与同步](personal-workspace.md)

## 2026-12-05 · 日记专区密码

已接受版本 `20261205T204947`，父版本 `20261205T182110`，源码 `58a36720ace9bbc568e659b675733e913dc8d490`。正式域名返回对应版本和 `mainland_internal`。正式浏览器在已登录状态下显示独立密码入口并拒绝错误密码，线上容器的密码校验配置已核对。Chrome 隔离端到端测试覆盖正确解锁和离开后重新验证。架构、关键回归、发布契约、故障转移与计量、日记权限测试和生产构建均通过。

## 2026-12-06 · 复习负荷与离线奖励

正式版本 `20261206T180101`，父版本 `20261206T171905`，源码 `a3243169f70f89c90b20af32889105f398476a4d`。在隔离的同构 PostgreSQL 库验证 `docs/study-workload-v7.sql` 后应用到生产，站主设置为 80，12 月 6 日已有打卡单独保护。站主原有 1,896 张卡的记忆状态与版本摘要一致，5,958 条历史记录数量与末次作答时间一致。

主域名身份、已登录学习计划和日夜桌面/390px 手机布局通过。Chrome 断网后重新导航到学习页并读出本地打卡。隔离的 Chrome 在断网状态下把 00:59 的作答计入前一天并生成一张券。正式账号未写测试答案。三条在线阅读模型路由均记录 DeepSeek Flash 成功。健康检查及备份、恢复验证定时器正常。任务分支自动化通过。[验证记录](https://github.com/galio111/context-reader/actions/runs/47636154238)

## 2026-12-06 · 年轮标签图标

正式版本 `20261206T221039`，父版本 `20261206T180101`，源码 `b9e30ad82036fd7b9e010098a1e2e7e7621df95f`。主域名返回对应版本与 `mainland_internal`。匿名访问 SVG 和 ICO 均返回 200，响应类型正确，字节与候选一致。ICO 含 16、32 和 48 像素三档。已登录的桌面 Chrome 实际加载 32 像素年轮图案。匿名会话、同步和 Admin 接口返回 401。

正式构建、184 项架构回归、90 项核心回归、提供方与计费回归和发布契约通过。切换前在已登录 Chrome 用年轮样文完成语境释义和句译、独立词典和全文翻译，三个线上请求均由 deepseek-flash 成功执行。切换后主机健康检查通过，已核对最近备份恢复记录与当前及父版镜像。[源码自动化验证](https://github.com/galio111/context-reader/actions/runs/47659190018)


2026-12-09 实验日志上线。正式版本 `20261209T180836`，父版本 `20261208T164042`，源码 `4092b2153d67bbdda1264d82d13e155297aaaf5c`。公网版本与 mainland_internal 核对一致。访客打开实验日志转入登录，匿名文档接口返回 401。生产机健康检查通过。首次同步只读入现有 Word，原件校验值与服务器一致。Windows 同步任务返回 0。

1280px 与 390px 的样本文档在昼夜主题均通过定位、选中编辑和保存。Word 打开了含表格和图片的往返样本。ClawBot 在临时文档中通过 120 秒边界、多图、重复投递和失败补写测试，正式网关已就绪。未发送真实微信测试消息。网站源代码的 [GitHub 回归](https://github.com/galio111/context-reader/actions/runs/48277925487) 通过。

Accepted `20261212T102547`, parent `20261211T222309`, source `7807c03d0e504e5ce2cb71a905c05303bc2c7c80`. Public release identity and mainland_internal verified. Signed-in production checklist loaded, guest reads and writes returned 401, foreign-origin writes returned 403. An isolated production build saved a completion on one click with a large fixture, recovered from an unreadable first request, and restored it on undo. Critical, architecture, provider fallback/billing, release safety and todo tests passed. Live signed-in contextual explanation, dictionary and two-paragraph translation completed with deepseek-flash.

### 2026-12-13 手机背词与跨端设置

正式域名已确认版本 `20261213T114922`、父版本 `20261212T102547`、源码 `678f900716ba24eb09881975ed39c2b64a225f76` 和内部后端。已登录页面验证翻面，并通过正式设置页将电脑原有的两项显示偏好写入账号，服务器已核对。独立浏览器覆盖隔天打开、缓存词库复用和慢回执。93 项背词、186 项架构、90 项核心回归、提供方与计费、发布安全检查及构建通过。切换前验证三条线上阅读路由均由 deepseek-flash 成功执行。切换后匿名背词、同步、Admin 返回 401，七服务健康检查通过，当日备份隔离恢复记录及当前、父版镜像均已核对。

## 2026-12-13 私人待办每日计划

公网身份、服务器接受记录和当前镜像对应 `20261213T165916`，父版本 `20261213T114922`，源码 `1919d94e239f6e5f9d6e91eb19f21de9cf7fa082`，后端为 `mainland_internal`。发布前已登录浏览器验证语境解释与句译、独立词典和全文翻译，三条执行记录均为 deepseek-flash 成功。发布后站主浏览器验证「今天」及七天双视图；匿名待办、同步、Admin 均返回 401。测试写入只发生在隔离清单。无数据库迁移。七服务健康检查、当日最新备份隔离恢复记录和当前／父版本回滚镜像均已核对。

较早的临时上传包经过校验归档后根分区回到 84%。12 月 6 日至 11 日的七个包保存在服务器 `/tmp/context-reader-archived-uploads-1206-1211.tar.zst`，成员是原 tar 或原 tar.gz。包内 `gzip-metadata.json` 含原文件名、SHA-256 和必要的 gzip 头尾，已逐一验证能还原原始上传字节。11 月的独立归档在发布电脑的 `Music/context/outputs/release-upload-archive`。正式源码目录、线上数据库和回滚镜像均独立于这些临时上传包。

### 2026-12-13 私人待办精简和周回顾

正式版本 `20261213T181018`，父版本 `20261213T165916`，源码 `d959d3c420984d2ad287b0f7ca9a1df9abf59226`，公网后端 `mainland_internal`。已登录 Chrome 核验优先处理、接下来、三天预览、周计划、习惯和周回顾。匿名待办、联动、同步、Admin 和 MCP 读取均返回 401，Dot 只显示连接码表单。

发布前通过已登录词典、语境解释及当前句翻译、重新生成全文翻译验收，三项执行记录均为 deepseek-flash 成功。首次连接中断发生于切换前。确认无活动发布并持锁隔离中断目录后，复核同一上传包的 SHA-256，通过服务器暂态服务执行稳定入口。校验 32 个文件差异，验收后比对并移除中断副本。保留当前和父版镜像，最近备份恢复验证覆盖 60 张表。

12 月 12 日至 13 日的四个临时上传包在逐个核对本地和远端 SHA-256 后归档至发布电脑的 Music/context/outputs/release-upload-archive。服务器根分区回到 84%，七服务及近期备份健康检查通过。

### 2026-12-13 仅显示未完成任务和未来30天

正式版本 `20261213T230629`，父版本 `20261213T181018`，源码 `cc1edd5a1990516bfa5082bbba6ea43746bf032f`，公网后端 `mainland_internal`。站主 Chrome 确认「今天」与30天双视图无已勾选行，原完成项仅在历史中可见。看板和时间轴均为 12 月 13 日至次年 1 月 11 日，重新进入默认看板。

发布前登录实测独立词典、语境解释含句译和全文翻译，三条 deepseek-flash 请求成功。稳定入口校验 11 个文件，未变更数据库。匿名待办、联动、同步和 Admin 接口均为 401。核对当前及父版回滚镜像、七服务健康检查和当日备份恢复记录。临时上传包按 SHA-256 校验后保存在发布电脑的 Music/context/outputs/release-upload-archive。

## 2026-12-14 实验日志只读接口

正式版本 `20261214T143036`，父版本 `20261213T230629`，源码 `9e9ae6eea82bd0c69405da964d4193bec37c33d3`。公网确认 mainland_internal，MCP 工具列出 experiment_log，匿名调用和 /dots/experiment 均返回 401。ChatGPT 需单独授权实验日志正文。生产构建使用本地模拟授权验证分页和日记权限隔离，线上未使用真实授权读取正文。186 项架构测试、90 项核心测试和 18 项专项测试通过。发布前登录验证语境解释含句译、独立词典和全文翻译，三条请求均由 deepseek-flash 成功执行。
