# Git Grove

[![Download for Mac](docs/download-mac.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.dmg) [![Download for Windows](docs/download-windows.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Windows-x64.exe) [![Download for Linux](docs/download-linux.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Linux-amd64.deb)

[Mac ZIP](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.zip) · [SHA-256](https://github.com/MUWINGWANG/git-grove/releases/latest/download/SHA256SUMS.txt) · [English](README.md)

> Mac 版仅有临时签名，未通过 Apple 公证。Windows 安装包未签名。系统可能拦截安装或启动。

Git Grove 把**只读的 Git 提交图**放在编程助手旁边。侧栏可吸附在 Agent 窗口的左侧或右侧，高度随窗口调整。平时只占一条窄边，鼠标悬停就能展开。

## 核心功能

- **每次提交具体改了什么？** 一个圆点代表一次提交。悬停看摘要，点开看改动了哪些文件、哪些行。看完差异回来，原来的提交仍然选中。
- **各项任务进展到哪一步了？** 切换 Agent 窗口或对话时，只要能匹配到对应的分支或工作树，侧栏就会显示它的最新提交。你当前检出的分支保持不变。
- **这次提交合入 `main` 了吗？** 选中提交，分别查看本地 `main` 和 `origin/main` 是否包含它。云朵标记显示上次拉取时记录的 `origin/main` 位置。

[![一个浇水计数需求拆成三次提交。切换到植物搜索对话，右侧换到对应分支，再多出一次提交。](docs/git-grove.gif)](https://github.com/MUWINGWANG/git-grove/releases/download/v1.3.0/Git-Grove-Agent.mp4)

[观看 30 秒演示](https://github.com/MUWINGWANG/git-grove/releases/download/v1.3.0/Git-Grove-Agent.mp4) · [查看海报](docs/git-grove.png) · [接入说明](docs/agents.md) · [反馈问题或建议](https://github.com/MUWINGWANG/git-grove/issues/new)

### 谁会用到它

- **用对话做产品的人**，把一句「做完了」拆开看清楚。哪次加了功能，哪次改了界面，哪次补了测试。
- **同时开几个 Agent 的开发者**，切换对话时，能在旁边核对当前分支、提交和具体改动，再决定下一步让 AI 做什么。
- **准备演示或代码评审的人**，可以查某次提交是否已进主线，以及上次同步的远端记录里有没有它。

### 安装

**三个平台的安装包都内置 Git。** 无需另外安装 Git、Node.js、IDE 或插件，也不用登录 GitHub 或填写模型密钥。

可选的后台 fetch 使用已安装、支持网络传输的系统 Git；缺少时开关不可用，仍可用内置 Git 查看本地历史。

| 系统 | 安装方法 |
| --- | --- |
| Windows x64 | 运行 EXE 安装程序，完成后启动 **Git Grove**。 |
| Linux amd64 · Ubuntu 24.04 | 用软件安装器打开 DEB，或在下载目录执行 `sudo apt install ./Git-Grove-Linux-amd64.deb`。 |
| Mac · Apple 芯片 · macOS 13 或更新版本 | 打开 DMG，把 **Git Grove** 拖到 **应用程序**，然后启动。 |

### 把浮条放到 Agent 窗口旁

1. 选择你信任的本地 Git 仓库。Mac 版请点击菜单栏图标，选择「选择 Git 项目…」。
2. 切回 Agent，给窗口外侧留出空间。浮条随窗口高度调整，拖动顶部手柄到整个窗口的左侧或右侧即可换边。
3. 点击手柄或「⋯」，选择「不吸附」可自由移动列表，移开鼠标也不会收起。选择「自动吸附」「左侧吸附」或「右侧吸附」即可重新贴边。

**Linux 吸附需要 X11 或可通过 XWayland 识别的窗口。** 原生 Wayland 窗口请选择「不吸附」。中文系统显示中文，其他系统默认显示英文。提交说明、作者和文件名保留原文。

蓝色标出当前分支，橙色云标指向上次拉取时记录的 `origin/main`。本地和远端指向同一条提交时共用一个圆点。主线在屏幕外或被卡片遮住时，悬停在底部标签上就能预览提交，点击可定位或查看详情。没有 `main` 时，显示仓库实际的默认分支或上游名称。

### 跟随当前对话

| 客户端 | 可以跟随什么 |
| --- | --- |
| Codex 桌面版 | Mac 版按当前对话最近一条命令的工作目录，自动跟随所在仓库和实际分支，无需添加项目或绑定分支。Windows 和 Linux 版仍需先添加项目 |
| Cursor | 可识别的当前对话，或当前本地工作区 |
| Claude Code | 支持的终端中名称匹配的运行中会话，或发送提示词时由可选脚本报告的目录 |
| VS Code、Windsurf、Trae、Antigravity、Zed | 当前工作区。兼容 VS Code 的编辑器可选装 [VSIX 扩展](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Editor.vsix) |
| ChatGPT、Claude 桌面版 | 窗口吸附和手动绑定 |

Mac 版显示「手动」时，点它，再选「允许读取窗口标题…」。macOS 可能要求屏幕录制权限才能提供窗口标题。可以保留手动选择。Windows 和 Linux 版请先在 Git Grove 里添加信任的项目。

客户端没有提供足够信息时，先选项目和分支，再到「⋯」选择「为此对话记住分支」或「为此窗口记住分支」。窗口绑定可能覆盖同一窗口里的多段对话。只想手动看某条分支时，可以关闭「跟随当前对话」。[接入方法和限制](docs/agents.md) · [可选脚本](https://github.com/MUWINGWANG/git-grove/releases/latest/download/git-grove-agent.cjs)

### 性能实测

在一台 Apple M4 上，100 次本地提交到侧栏显示的中位数为 **23 毫秒**。200 次已识别对话之间的切换中位数为 **32 毫秒**，从收到窗口标题开始计时，不包括客户端和操作系统暴露新标题的时间。

实测使用正式侧栏、Chrome 和安装包内置的 Git，示例仓库预置 5,000 条提交和 334 条远端跟踪引用。测的是重复切换和连续更新。首次打开、大文件差异和磁盘负载都会影响结果。[测量方法及复测步骤](docs/performance.md)

### 查看提交

| 操作 | 看见什么 |
| --- | --- |
| 放在窗口旁 | 38 个逻辑像素宽的提交线随窗口高度调整。蓝、橙两个数字显示所选分支各自独有的提交数 |
| 鼠标靠近 | 历史列表宽 209 点，行高 24 点。一个圆点对应一次提交，合并提交用双圈。指向同一父提交的线合流 |
| 悬停在一条提交上 | 先显示已载入的标题、作者和时间，再补充共同作者、增删统计和分支。可复制完整提交 ID。按 Esc 关闭 |
| 聚焦列表 | 用 ↑ ↓ 预览，Tab 移到卡片操作，Enter 打开所选提交 |
| 点底部分支名或顶部放大镜 | 选择对比分支和范围，或按标题、作者、日期、提交 ID、文件路径过滤 |
| 点圆点或标题 | 保留提交列表与预览，展开父提交、文件清单和分支包含关系。点 × 关闭详情 |
| 点文件 | 逐行差异。小型 PNG、JPEG、GIF 和 WebP 可以并排预览 |
| 点对比图标 | 查看从共同祖先到左侧分支的累计改动，也可改为直接对比两个分支的最新提交 |
| 点项目名或图钉 | 切换项目与工作区，或固定展开 |
| 拖动左上角六点手柄 | 向 Agent 窗口左侧或右侧拖动，松手吸附。收起时拖顶部图标也可以换边 |
| 点击手柄或「⋯」 | 选择自动吸附、左侧吸附、右侧吸附或不吸附。不吸附时可自由拖动，列表始终展开 |

### 在本机构建

#### Windows 和 Linux

请在目标系统上安装 x64 版 Node.js 22.12 或更新版本，以下命令均从仓库根目录运行。

- **Windows** 需要含 Windows SDK 的 Visual Studio C++ x64 构建工具和 MSYS2 UCRT64。在 UCRT64 终端运行 `pacman -S --needed make tar xz curl diffutils mingw-w64-ucrt-x86_64-gcc` 安装构建依赖，再运行 `bash desktop/build-win-git.sh` 编译内置 Git。切回 PowerShell 执行下方 npm 命令。
- **Linux** 需要 C++17 编译器、X11 和 zlib 开发包。Ubuntu 的完整依赖见[构建流程](.github/workflows/macos.yml)。

```sh
npm ci --prefix desktop
npm --prefix desktop run package
```

安装包生成在 `desktop/dist/`。GitHub Actions 会在干净的运行环境中安装应用并用临时 Git 仓库测试浮条。

#### Mac

在 Apple 芯片 Mac 上安装 Apple 命令行工具、带 pip 的 Python 3、Git 和官方 Node.js 22 的 arm64 发行包（至少 22.12，保留随附许可）。在仓库根目录运行下列命令，脚本会下载、校验并编译 Git，在 `dist/` 生成 DMG 和 ZIP。

```sh
npm test
npm run package:mac
cd dist
shasum -a 256 -c SHA256SUMS.txt
```

### 可选的 Codex 插件

可选插件面向 **Apple 芯片 Mac**。运行需要 Node.js 22.12 或更新版本，以及可用的 Git，已测试 Git 2.50 和 2.52。Codex 桌面应用内含的 Node 可作为本机备选。插件使用 macOS 自带的 WebKit。运行插件不需要安装 Electron，也不用配置模型密钥。

1. 在仓库根目录运行 `npm run package` 生成本地插件市场。用下列命令添加市场并安装 Git Grove。
2. 在有本地 Git 工作区的项目中，请 Codex「用 Git Grove 显示当前项目的提交线」。
3. Mac 伴随程序会读取前台应用标识和窗口边界，贴到支持的 Agent 窗口旁。开启跟随后，它会用窗口标题和客户端本地元数据匹配对话。吸附时，换到无关应用会隐藏。

```sh
codex plugin marketplace add ./review/git-grove-plugins
codex plugin add git-grove@git-grove-local
```

需要用源码试运行时，在仓库根目录执行以下命令。macOS 编译吸附程序需要 Swift 命令行工具。浏览器模式可直接使用 Node 和 Git，地址包含本地访问凭证，请勿分享。

```sh
npm test
npm run web
```

从源码生成当前平台的插件包可运行 `npm run package`。输出目录为 `review/git-grove-plugins`。界面测试和海报另需 Chrome 及 `npm ci` 安装的开发依赖。运行 `npm run check` 检查交互和布局，macOS 上还会验证圆角及卡片外的透明像素。用 `npm run bench -- --stress` 在临时仓库中复测性能。Mac 可运行 `npm run package:bridge` 打包可选扩展及脚本。安装 FFmpeg 后，`npm run poster` 可以生成早先的分支对比演示。

### 哪些结论需要再确认

- **远端主线自动入图**　跟随对话时同时展示当前分支与 `origin/main`（或 `origin/master`）。其他工作区的合并在远端跟踪记录更新后自动出现，本地 `main` 无需移动。分支计数区分两边独有的提交。
- **可选后台 fetch**　默认关闭，在「更多操作」中按仓库开启。查看已开启的仓库时，每 2 分钟只获取 origin 主线，更新远端跟踪记录；文件、暂存区、本地分支、标签及 `FETCH_HEAD` 保持不变，不会 pull、提交、合并或推送。认证失败时保留历史并延迟重试；origin 地址改变后需要重新开启。关闭时沿用开发工具最近一次 fetch 的记录。能识别 GitHub origin 时，可显式打开提交页。
- **是否已合并**　分支包含关系按提交祖先计算。压缩合并、变基和挑选提交可能改变 ID。未包含某个 ID 时，代码内容仍有可能已进入主线。
- **谁改了代码**　作者来自 Git 元数据，共同作者取自提交说明。看板不能根据代码猜测参与过的 Agent。
- **是否已上线**　只看已提交的本机历史，不能判断部署状态，也不展示工作区未提交的改动。
- **显示范围**　对话分支先加载 128 条提交，之后每批最多 1,500 条。搜索只展示已加载的匹配项。单文件文本差异上限为 2 MB 或 14,000 行，单张图片上限为 6 MB。未下载的对象和浅克隆可能缺失历史。
- **自动吸附**　Git Grove 通过应用标识、焦点和窗口边界定位浮条。匹配对话时会在本机处理窗口标题及选定的元数据，不截取屏幕图像，不扫描聊天记录。可选脚本在本机丢弃提示词。演示使用示例对话、临时仓库和实际侧栏。悬停预览和详情优先向外展开，空间有限时在浮条内显示。标准列表宽 209 点，最窄需要 96 点。若两侧都放不下，请缩小 Agent 窗口或为它挪出空间。
- **本地数据**　项目路径和连接信息保存在本机。Mac 应用使用 `~/Library/Application Support/Git Grove`，单独启动插件服务时默认使用 `~/.git-grove`。Windows 和 Linux 版只列出你添加的仓库及关联工作区。服务只绑定本机 `127.0.0.1`，Mac 使用 17643 端口，Windows 和 Linux 使用动态端口。请勿分享包含访问凭证的本地链接。
- **分发状态**　Mac 版仅有临时签名，未通过 Apple 公证。Windows 安装包未签名。系统可能拦截安装或启动。

### 许可

Git Grove 是独立项目，与 OpenAI 没有隶属关系。项目代码使用 [MIT 许可](LICENSE)。应用中附有 Node.js 的许可声明。三个平台均内置独立运行的 Git，遵循 GPLv2。[发行页](https://github.com/MUWINGWANG/git-grove/releases/latest)提供对应的完整 Git 源码。可查看 [Mac](scripts/build-git.js)、[Windows](desktop/build-win-git.sh) 和 [Linux](desktop/prepare.js) 的构建脚本。Windows 安装包还包含 zlib 源码及许可。
