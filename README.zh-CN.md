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

### 安装

**三个平台的安装包都内置 Git。** 无需另外安装 Git、Node.js、IDE 或插件，也不用登录 GitHub 或填写模型密钥。

| 系统 | 安装方法 |
| --- | --- |
| Windows x64 | 运行 EXE 安装程序，完成后启动 **Git Grove**。 |
| Linux amd64 · Ubuntu 24.04 | 用软件安装器打开 DEB，或在下载目录执行 `sudo apt install ./Git-Grove-Linux-amd64.deb`。 |
| Mac · Apple 芯片 · macOS 13 或更新版本 | 打开 DMG，把 **Git Grove** 拖到 **应用程序**，然后启动。 |

### 把浮条放到 Agent 窗口旁

1. 选择你信任的本地 Git 仓库。Mac 版请点击菜单栏图标，选择「选择 Git 项目…」。
2. 切回 Agent，给窗口外侧留出空间。浮条随窗口高度调整，拖动顶部手柄到整个窗口的左侧或右侧即可换边。
3. 点击手柄或「⋯」，选择「不吸附」可自由移动列表，移开鼠标也不会收起。选择「自动吸附」「左侧吸附」或「右侧吸附」即可重新贴边。

Windows 和 Linux 版能识别受支持的 Codex、ChatGPT 和 Claude 桌面窗口。**Linux 吸附要求使用 X11，或让 Agent 通过 XWayland 运行。** X11 无法获取原生 Wayland 窗口的位置，这时请选择「不吸附」。

中文系统显示中文，其他系统默认显示英文。提交说明、作者和文件名保留原文。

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
- **自动吸附**　Git Grove 通过应用标识、焦点和窗口边界定位浮条，不读取聊天内容。在 Agent 中切换仓库后，请同步切换浮条里的项目。悬停预览和详情优先向外展开，空间有限时在浮条内显示。标准列表宽 209 点，最窄需要 96 点。若两侧都放不下，请缩小 Agent 窗口或为它挪出空间。
- **本地数据**　项目路径和连接信息保存在本机。Mac 应用使用 `~/Library/Application Support/Git Grove`，单独启动插件服务时默认使用 `~/.git-grove`。Windows 和 Linux 版只列出你添加的仓库及关联工作区。服务只绑定本机 `127.0.0.1`，Mac 使用 17643 端口，Windows 和 Linux 使用动态端口。请勿分享包含访问凭证的本地链接。
- **分发状态**　Mac 版仅有临时签名，未通过 Apple 公证。Windows 安装包未签名。系统可能拦截安装或启动。

### 许可

Git Grove 是独立项目，与 OpenAI 没有隶属关系。项目代码使用 [MIT 许可](LICENSE)。应用中附有 Node.js 的许可声明。三个平台均内置独立运行的 Git，遵循 GPLv2。[发行页](https://github.com/MUWINGWANG/git-grove/releases/latest)提供对应的完整 Git 源码。可查看 [Mac](scripts/build-git.js)、[Windows](desktop/build-win-git.sh) 和 [Linux](desktop/prepare.js) 的构建脚本。Windows 安装包还包含 zlib 源码及许可。
