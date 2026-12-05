# 在另一台电脑继续开发

Context Reader 的主站是 https://context-reader.com。GitHub 保存已提交的代码、验证记录和项目决定。线上数据库保存站主数据。新的 Codex 对话从仓库内的 AGENTS.md、本文、docs/product-journey.md 和 docs/gpt-brief.md 接手。未提交的编辑、对话原文、登录会话和密钥各自在原设备。

## 首次设置 Mac

1. 安装 Git、Node.js 22、Python 3.9 或以上及 Codex。用自己的 GitHub 账号登录 Git 客户端并取得推送权限。如使用 GitHub CLI，执行 `gh auth login` 和 `gh auth setup-git`。
2. 克隆 `git clone https://github.com/galio111/context-reader.git`，进入 `cd context-reader`，运行 `npm ci`。在 Codex 选择这个文件夹。要参考完整设计库，使用同一账号克隆私有仓库 `gh repo clone galio111/galio-design-library ../galio-design-library`，阅读其中的 agent/PREFERENCES.md、agent/USER-BRIEF.md、content/feedback.json。
3. 在 Mac 生成专用 SSH 密钥 `ssh-keygen -t ed25519 -f ~/.ssh/context-reader-deploy -C context-reader-mac`，设置口令并用 `ssh-add ~/.ssh/context-reader-deploy` 解锁。只将 .pub 公钥交给已有服务器管理权限的设备，添加到部署用户的 authorized_keys。复制 `cat ~/.ssh/context-reader-deploy.pub` 的整行输出，交给已授权的 Windows Codex 并指定“把这条 Mac 公钥加入我网站服务器的部署账号”。只做一次。公钥加入前，可以在 Mac 修改、构建和推送代码。
4. 在 Mac 的 ~/.ssh/config 添加以下条目，部署服务器可使用主站域名。服务器 Ed25519 公钥指纹为 `SHA256:f96wZRVePoLAjh6gy4S1VoFTgksRZt0xSlydSgpoYww`。核对指纹后执行 `ssh context-reader-prod` 完成首次连接。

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

## 个人站边界

站主沿用数据库中待办工作区绑定的唯一账号。私人首页、英语、学习、论文、待办和健康共用同一权限。Chrome 扩展继续使用原安装包、连接及收藏协议。站主登录和退出保留，注册、其他账号访问及切换已停用。原账号数据保留在数据库里。站主在已联网设备登录后可继续使用原有本地学习存储。

站主在 /connections 签发、替换或撤销只读码。在主账号的 Dot 中要求周期访问 /dots，首次通过专用私密登录窗输入连接码。Dot 会得到限量的文章题名、单词、复习、论文题名、日期和待办，睡眠需额外勾选。只读码只能访问摘要，期限 90 天。网站没有向 OpenAI 自动上传所有资料的后台任务。

健康页按上海时间保存每晚睡眠，实际睡眠时长须来自手表报告，空缺允许留空。当前方式为手工转录。华为对个人开发者要求移动应用已上架华为应用市场，当前个人网站不符合直接开通条件。具备合格应用或企业资质后，申请 sleep.read 并完成站主授权，才可接入云端睡眠记录。FIT 5 在醒来后上传，取决于蓝牙、手机后台和云同步。详见[华为接入资格](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/health-apply/)、[云端睡眠接口](https://developer.huawei.com/consumer/cn/doc/HMScore-Guides/sleep-record-scene-0000001055511884/)和[手表健康摘要](https://consumer.huawei.com/cn/support/content/zh-cn16053355/)。日记模块待未来需求明确再开发。

## 界面延续

首页把每个分区做成独立的可点击大块。桌面上英语阅读与背单词在首排，论文、待办、健康在第二排。手机上阅读横跨两列，其余入口两列排列。五张原创版画分别使用翻开的书、词卡、论文、清单和月亮；保留阅读站的深青色、胶囊按钮、字母光标、夜间主题及减少动效设置。站主已明确要求分块布局，后续调整应保留。

插图源文件见 [components/personal/art](../components/personal/art)。使用内置 ImageGen 生成一张透明图集，分切为五张 WebP。生成约束为统一的书籍雕版笔触、深青色排线、暖白纸张、少量珊瑚色、三分之四视角，五个物件分别为书、词卡、论文、待办本和月亮。页面通过相同的原生链接支持整块点击和键盘导航。
