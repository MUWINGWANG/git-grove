# Git Grove

[![Download for Mac](docs/download-mac.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.dmg) [![Download for Windows](docs/download-windows.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Windows-x64.exe) [![Download for Linux](docs/download-linux.svg)](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-Linux-amd64.deb)

[Mac ZIP](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-macOS-arm64.zip) · [SHA-256](https://github.com/MUWINGWANG/git-grove/releases/latest/download/SHA256SUMS.txt) · [English](README.md)

> Mac 版仅有临时签名，未通过 Apple 公证。Windows 安装包未签名。系统可能拦截安装或启动。

**AI 说「改好了」。到底改了什么？这次提交进主线了吗？**

如果你平时在 Codex 对话里做产品，很少打开 IDE，Git Grove 可以把只读的 Git 提交图放在聊天窗口旁。看一眼就能知道改动在哪条分支上，点开还能核对具体改了哪些文件、哪几行。

![AI 加了浇水计数器，改动涉及四个文件。点开提交，发现它还没进主线，再查看日历代码的变化。](docs/git-grove.gif)

[查看静态海报](docs/git-grove.png)

### 谁会用到它

- **用自然语言做产品的产品经理、设计师和独立开发者**，演示前就能确认新功能改了哪些文件，这次提交是否进入主线。
- **习惯在 Agent 里工作的开发者**，无需专门打开 IDE，就能沿着提交记录查到具体改动。
- **同时让多个 Agent 干活的人**，可以对比分支、切换工作区，查清每条分支包含哪些提交，历史从哪里分叉。

### Windows 和 Linux 安装

- **Windows x64**　请在默认位置安装 [Git for Windows](https://git-scm.com/downloads/win) 2.45 或更新版本，再运行 Git Grove 安装程序。
- **Linux amd64**　内置 Git。可用软件安装器打开 DEB，或在下载目录执行 `sudo apt install ./Git-Grove-Linux-amd64.deb`。测试环境为 Ubuntu 24.04。

这两个版本使用独立窗口。启动后选择本地 Git 仓库，点击提交查看文件，再点文件查看差异。上方动图中的贴边吸附和悬停卡片目前只在 Mac 版提供。

### 安装 Mac 应用（Apple 芯片，macOS 13 或更新版本）

1. 打开下载的 DMG，把 **Git Grove** 拖到 **应用程序**。
2. 启动 Git Grove，点菜单栏图标，选「选择 Git 项目…」，打开本机 Git 仓库所在文件夹。
3. 切回 Codex，给窗口旁留一点空间。鼠标移到提交线上就能展开列表。

桌面应用内置 Git 和 Node.js，无需登录 GitHub、安装 IDE、配置终端或填写模型密钥。中文系统显示中文，其他系统默认显示英文，提交说明、作者和文件名保留原文。

### Mac 浮条操作

| 操作 | 看见什么 |
| --- | --- |
| 放在窗口旁 | 38 个逻辑像素宽的提交线随窗口高度调整。蓝、橙两个数字显示所选分支各自独有的提交数 |
| 鼠标靠近 | 历史列表宽 209 点，行高 24 点。一个圆点对应一次提交，合并提交用双圈。指向同一父提交的线合流 |
| 悬停在一条提交上 | 预览作者、时间、说明、共同作者、增删统计和分支。可复制完整提交 ID。按 Esc 关闭 |
| 聚焦列表 | 用 ↑ ↓ 预览，Tab 移到卡片操作，Enter 打开所选提交 |
| 点底部分支名或顶部放大镜 | 选择对比分支和范围，或按标题、作者、日期、提交 ID、文件路径过滤 |
| 点圆点或标题 | 保留提交列表与预览，展开父提交、文件清单和分支包含关系。点 × 关闭详情 |
| 点文件 | 逐行差异。小型 PNG、JPEG、GIF 和 WebP 可以并排预览 |
| 点对比图标 | 查看从共同祖先到左侧分支的累计改动，也可改为直接对比两个分支的最新提交 |
| 点项目名或图钉 | 切换项目与工作区，或固定展开 |
| 拖动左上角六点手柄 | 向 Agent 窗口左侧或右侧拖动，松手吸附。收起时拖顶部图标也可以换边 |
| 点击手柄或「⋯」 | 选择自动吸附、左侧吸附、右侧吸附或不吸附。不吸附时可自由拖动，列表始终展开 |

### 在本机构建

Windows 和 Linux 在各自系统的 x64 环境安装 Node.js 22.12+，从根目录依次运行 `npm ci --prefix desktop` 和 `npm --prefix desktop run package`。安装包生成在 `desktop/dist/`，Linux 依赖见[构建流程](.github/workflows/macos.yml)。

在 Apple 芯片 Mac 上安装 Apple 命令行工具、Git 和官方 Node.js 22 的 arm64 发行包（至少 22.12，保留随附许可）。在仓库根目录运行下列命令，脚本会下载、校验并编译 Git，在 `dist/` 生成 DMG 和 ZIP。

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
3. Mac 伴随程序会读取前台应用标识和窗口边界，贴到支持的 Agent 窗口旁。它不会读取聊天内容。吸附时，换到无关应用会隐藏。

```sh
codex plugin marketplace add ./review/git-grove-plugins
codex plugin add git-grove@git-grove-local
```

需要用源码试运行时，在仓库根目录执行以下命令。macOS 编译吸附程序需要 Swift 命令行工具。浏览器模式可直接使用 Node 和 Git，地址包含本地访问凭证，请勿分享。

```sh
npm test
npm run web
```

从源码生成当前平台的插件包可运行 `npm run package`。输出目录为 `review/git-grove-plugins`。界面测试和海报另需 Chrome 及 `npm ci` 安装的开发依赖。运行 `npm run check` 检查交互和布局，macOS 上还会验证圆角及卡片外的透明像素。安装 FFmpeg 后，运行 `npm run poster` 生成英文动态海报和本机可直接打开的 HTML 动画。海报使用正式界面和独立的示例仓库。

### 哪些结论需要再确认

- **是否已推送**　远端分支引用来自最近一次本地同步。看板监听本机 Git 引用变化，隐藏时暂停。读取失败时保留已有记录并自动重试。查看和悬停只读本机数据，不会替你拉取、提交、合并或推送。能识别 GitHub 的 origin 时，点击「在 GitHub 上打开」才会访问提交页。本地独有的提交可能尚未在 GitHub 上可见。
- **是否已合并**　分支包含关系按提交祖先计算。压缩合并、变基和挑选提交可能改变 ID。未包含某个 ID 时，代码内容仍有可能已进入主线。
- **谁改了代码**　作者来自 Git 元数据，共同作者取自提交说明。看板不能根据代码猜测参与过的 Agent。
- **是否已上线**　只看已提交的本机历史，不能判断部署状态，也不展示工作区未提交的改动。
- **显示范围**　历史每次加载 1,500 条，搜索只展示已加载的匹配项。单文件文本差异上限为 2 MB 或 14,000 行，单张图片上限为 6 MB。未下载的对象和浅克隆可能缺失历史。
- **自动吸附**　macOS 浮条跟随窗口，不读取对话。换聊天后需要重新指定项目或手动切换。拖动手柄时，以整个 Agent 窗口的外沿为准。悬停预览和详情优先向外展开，空间有限时上下排列。列表标准宽度 209 点，窄栏至少需要 96 点，有空间时另留 5 点间隔。拖向空间不足的一侧时保留原位置并提示。两侧都不足时可从菜单栏选择独立显示。仅在 Apple 芯片 Mac 上验证了与 Codex 的吸附。
- **本地数据**　仅支持受信任的本机仓库。插件会在本机记录手动添加的项目路径和临时连接信息，独立应用的目录为 `~/Library/Application Support/Git Grove`，单独启动插件服务时的默认目录为 `~/.git-grove`。它会在常用开发目录发现仓库，其他项目可手动添加。服务只绑定本机 `127.0.0.1`，Mac 使用 17643 端口，Windows 和 Linux 使用动态端口。普通插件包不改系统登录项。
- **分发状态**　当前版本使用本机临时签名，未完成 Apple 开发者分发签名或公证。系统可能阻止从网上下载的版本启动。

### 许可

Git Grove 是独立项目，与 OpenAI 没有隶属关系。项目代码使用 [MIT 许可](LICENSE)。应用中附有 Node.js 的许可声明。独立运行的 Git 遵循 GPLv2，[发行页](https://github.com/MUWINGWANG/git-grove/releases/latest)提供对应的完整 Git 源码及[构建脚本](scripts/build-git.js)。
