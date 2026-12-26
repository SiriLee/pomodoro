# 设计说明

本文记录番茄钟的产品边界、计时语义、架构、安全策略、界面设计和发布流程，方便后续维护。

## 1. 产品目标

- 一个打开就能用的 Windows 桌面番茄钟，界面安静、信息密度适中。
- 默认 25 分钟专注 + 5 分钟短休息；每 4 个专注后 15 分钟长休息。
- 时长和自动继续行为完全可配置，两个自动继续开关默认关闭。
- 计时必须在窗口隐藏到托盘后仍准确工作，并且不依赖网络。
- 所有数据只保存在本机。

非目标：账号系统、云同步、团队协作、任务管理、白噪音和移动端。

## 2. 技术选型

| 选择                | 理由                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------- |
| Electron 45         | Windows 托盘、通知、登录项、单实例等系统能力完整；相同代码可在 Linux/WSL 中运行端到端测试。 |
| 主进程拥有计时器    | 窗口隐藏、最小化或失焦时计时不会停；托盘和窗口读到的是同一份状态。                          |
| 墙钟截止时间        | 用 `endsAt - now` 计算剩余时间，`setInterval` 的累计漂移和后台降频不会影响准确性。          |
| React + TypeScript  | 组件与样式集中，适合紧凑界面和可访问的交互；严格类型检查降低 IPC 契约出错概率。             |
| electron-vite       | 一条配置分别构建主进程、preload 和渲染层，开发时有 HMR。                                    |
| 原生 JSON 存储      | 数据量极小，不需要数据库；文件可读、可备份、方便排查。                                      |
| Web Audio 合成提示  | 不依赖音频文件或外部解码器，所有机器上的提示音一致。                                        |
| Playwright Electron | 在真实 Electron 进程中验证 IPC、托盘、单实例和持久化，而不只是浏览器组件。                  |

## 3. 进程与数据流

```mermaid
flowchart LR
  Renderer["Renderer<br/>React 界面 / Web Audio 提示音"] -->|"contextBridge<br/>pomodoro.*"| Preload["Preload<br/>窄接口白名单"]
  Preload -->|ipcRenderer.invoke| Main["Main Process"]
  Main --> Engine["TimerEngine<br/>状态机（墙钟）"]
  Main --> Store["AppStore<br/>设置 + 今日统计"]
  Main --> Tray["AppTray / 通知"]
  Main -->|"state:changed / timer:phase-completed"| Preload
  Engine --> Main
  Store --> Main
```

- **主进程**是唯一可信状态源：`TimerEngine` 负责计时语义，`AppStore` 负责设置与统计，`AppTray` 负责托盘菜单，`notifications.ts` 负责 Windows 通知。
- **preload** 只暴露 `PomodoroApi` 中列出的方法，不暴露 `ipcRenderer` 或 Node 能力。
- **渲染层**只渲染 `AppSnapshot` 并发送用户命令；它不自己倒计时。主进程在运行中每 100 ms 推送一次快照，空闲/暂停时每 30 秒检查一次日期变化。
- **窗口模式**也由主进程持有并随 `AppSnapshot.windowMode` 推送；渲染层据此在完整界面（`full`）和缩略悬浮条（`mini`）之间切换，窗口尺寸、位置和置顶状态由主进程管理。
- **应用更新**由主进程的 `UpdateController` 持有状态：它包装 `electron-updater` 的检查、下载和安装事件，通过独立的更新 IPC 推送给设置面板与底部提示；渲染层不直接访问网络。
- 托盘和窗口共用同一份 `AppSnapshot`。关闭到托盘不会影响计时循环。

## 4. 计时语义

### 4.1 阶段与状态

- 阶段：`focus`（专注）、`shortBreak`（短休息）、`longBreak`（长休息）。
- 状态：`idle`（未开始/已停止）、`running`、`paused`。
- `cycleProgress` 是当前长休息周期内已完成的专注数，范围 `0..longBreakInterval`。

### 4.2 操作语义

| 操作        | 语义                                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 开始 / 继续 | 从当前剩余时间继续；若空闲或没有剩余时间，则使用当前阶段的最新完整时长。                                                                           |
| 暂停        | 用当前时刻冻结剩余时间。                                                                                                                           |
| 重置        | 回到当前阶段完整时长并停止；使用最新设置中的时长。                                                                                                 |
| 跳过        | 停止并进入下一阶段，不自动开始、不写完成记录。专注跳过进入短休息；休息跳过进入专注。长休息或已经完成周期的休息被跳过时关闭周期。                   |
| 切换阶段    | 停止并进入所选阶段；没有变化时返回 `false`。因为切换会丢弃进行中的进度，界面在 `running`/`paused` 时会先确认。                                     |
| 更新设置    | 空闲阶段立即使用新时长；运行或暂停中的当前阶段保持原时长和剩余时间，新时长从下一阶段或重置后生效。`cycleProgress` 会夹到新的 `longBreakInterval`。 |

### 4.3 自然结束

专注自然结束：

1. `cycleProgress = min(cycleProgress + 1, longBreakInterval)`。
2. 下一阶段为长休息（周期已完成）或短休息。
3. 若 `autoStartBreaks` 为真，下一阶段以 `running` 开始；否则为 `idle`。
4. 只有自然结束的专注才计入今日统计；`focusMinutes` 使用完成的专注时长（而不是当前设置里可能已经被修改的值）。
5. 发送通知和提示音，并更新托盘。

休息自然结束：

1. 下一阶段固定为专注。
2. 长休息结束，或 `cycleProgress >= longBreakInterval` 的短休息结束，会把 `cycleProgress` 归零。
3. `autoStartFocus` 决定下一阶段是自动开始还是等待手动开始。

边界行为：

- 自动开始的下一阶段从“观察到结束”的时刻开始计时；如果电脑休眠了很久，不会一口气补跑多个周期。
- `tick()` 对同一轮结束只发出一次完成事件。
- 时钟向后调整时，剩余时间会夹到完整时长，不会让进度环溢出。
- 如果在自动开始功能关闭时等待，之后打开自动开始不会让当前等待阶段自动启动；新设置在下一次自然结束时生效。

### 4.4 长休息周期

- 每完成 `longBreakInterval` 个专注进入一次长休息。
- 完成或跳过长休息会关闭周期。
- 如果周期已经完成，但用户选择了一个短休息并结束它，回到专注时同样进入新周期。
- 跳过专注不增加 `cycleProgress`，所以不会因为“跳过”而提前触发长休息。

## 5. 持久化

数据文件：`%APPDATA%\番茄钟\pomodoro-data.json`

```json
{
  "version": 1,
  "settings": {
    "focusMinutes": 25,
    "shortBreakMinutes": 5,
    "longBreakMinutes": 15,
    "longBreakInterval": 4,
    "autoStartBreaks": false,
    "autoStartFocus": false,
    "soundEnabled": true,
    "notificationsEnabled": true,
    "minimizeToTray": true,
    "alwaysOnTop": false,
    "launchAtLogin": false
  },
  "stats": {
    "date": "2026-12-26",
    "completedSessions": 0,
    "focusMinutes": 0
  }
}
```

- 写入采用“临时文件 + 重命名”，避免崩溃留下半截 JSON。
- 缺少字段、类型错误、非数字、NaN、越界值都会回退或夹取到合法范围。
- 未知字段会被忽略，不进入内存对象。
- 日期使用本地日历日（`YYYY-MM-DD`），跨天后统计自动归零。
- 文件损坏或不可读时回退默认值并继续运行；磁盘写入失败时保留内存状态并在日志中报错。
- 没有持久化进行中的计时；重启后从空闲专注阶段开始。设置和今日统计始终保留。

## 6. 安全与可靠性

- `BrowserWindow` 启用 `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`，渲染层没有 Node 权限。
- preload 仅暴露白名单 API；渲染层的设置补丁在进入存储前经过 `sanitizeSettings`/`patchSettings` 校验，阶段切换经过 `isTimerPhase` 验证。
- 打包渲染层由构建插件注入严格 CSP：`default-src 'none'`，脚本、图片、字体、连接都限制在本地；仅样式允许内联（构建产物和 CSS 变量需要）。
- 禁止新窗口、webview 和导航离开应用；开发模式仅允许 Vite 开发服务器地址。
- 渲染层不发起网络请求，也不加载远端资源；只有主进程中的 `electron-updater` 在安装版检查更新时访问 GitHub Releases。应用不包含第三方分析或遥测 SDK。
- 仅在未打包进程（本地开发/端到端测试）中允许 `POMODORO_USER_DATA_DIR` 覆盖数据目录；打包版始终使用系统用户数据目录。
- 生产代码不包含测试专用的时钟加速或状态后门。

## 7. 界面设计

### 7.1 布局

- 固定 420 × 660 DIP 窗口（`useContentSize`），适配 1366×768 及以上分辨率。
- 自定义 44 px 标题栏：拖拽区域、设置、最小化、关闭；没有原生菜单栏。
- 主界面从上到下：阶段切换 → 本轮进度点 → 262 px 环形计时器 → 重置/主按钮/跳过 → 下一次阶段提示 → 今日统计卡 → 本地数据提示。
- 标题栏的“缩略显示”把同一窗口切换为 240 × 64 DIP 的悬浮条：阶段状态点与文案、倒计时、暂停/继续、恢复按钮和底部 2 px 进度条；空白区域可拖动。
- 设置使用覆盖窗口内部的模态面板，不创建第二个窗口；主体内部滚动，头部与底部操作固定。
- 确认弹窗使用 `alertdialog`，默认焦点在“取消”。

### 7.2 视觉语言

- 暖纸色背景 `#F4F1EA`，表面 `#FFFDF9`，正文墨色 `#2B2621`。
- 专注：番茄红进度 `#E25741`，深色按钮/文字 `#B93A28`，柔和背景 `#F9E5DF`。
- 休息：青绿进度 `#2F8A7C`，深色按钮/文字 `#1F6C61`，柔和背景 `#E1F0EC`。
- 通过 `.app[data-phase]` 切换 CSS 自定义属性，整个界面（按钮、开关、标签、提示）随阶段统一变化。
- 字体：`Segoe UI Variable` / `Segoe UI` / `Microsoft YaHei UI`；倒计时使用 tabular numerals，避免数字跳动。
- 环形进度在空闲时是完整环，运行时顺时针缩短；100 ms 线性过渡配合 100 ms 状态推送，保持平滑。
- 缩略条复用 `.app[data-phase]` 阶段配色；暂停/继续按钮保持主按钮的实心强调样式，状态点沿用呼吸/暂停/空闲的语义。
- 只使用轻量阴影、细边框和一处柔光，不堆叠装饰元素。

### 7.3 对比度与可访问性

- 白色文字在专注按钮上对比度约 5.7:1，在休息按钮上约 6.2:1；正文、次级文字在背景和面板上的对比度均 ≥ 4.5:1。
- 所有图标按钮有 `aria-label`、`title` 和可见焦点环；数字输入与标签关联。
- 开关使用真实 checkbox + `role="switch"`，可用键盘操作。
- 计时器使用 `role="timer"`，避免每秒播报；阶段/状态变化通过单独的 `aria-live="polite"` 区域播报。
- 缩略条的暂停/继续、恢复按钮都有 `aria-label` 和 `title`；缩略模式下空格仍可开始/暂停，重置、跳过和设置快捷键不会误触发。
- 模态打开时焦点进入对话框并在 Tab 循环内保持，关闭后恢复触发元素；`Esc` 关闭。
- 尊重 `prefers-reduced-motion`，关闭呼吸、淡入和进度过渡动画。

## 8. 桌面集成

- **托盘**：Windows 使用多尺寸 `tray.ico`；左键显示窗口，右键菜单包含当前状态、开始/暂停/继续、重置、跳过、打开、退出。菜单只在阶段/状态变化时重建，避免打开菜单时被替换；tooltip 随倒计时更新。
- **关闭到托盘**：仅当设置开启且托盘可用时拦截关闭；首次隐藏时提示“仍在后台运行”。托盘不可用时关闭直接退出，避免出现无法恢复的隐藏进程。
- **通知**：阶段完成时发送系统通知（标题/正文由纯函数 `buildPhaseCompletionCopy` 生成）；点击通知显示主窗口。通知本身静音，声音由渲染层提示音负责。
- **提示音**：Web Audio 合成：专注完成是上行 C 大调琶音，休息结束是下行琶音；不需要音频文件。主进程设置 `autoplay-policy=no-user-gesture-required`，从托盘启动的自动开始也能播放。
- **开机自启**：仅 Windows 打包版调用 `app.setLoginItemSettings`，参数 `--hidden` 让登录时只在托盘启动。安装版使用当前可执行文件；便携版优先使用 `PORTABLE_EXECUTABLE_FILE`。启动时按保存的设置同步登录项。
- **单实例**：按用户数据目录加锁；第二次启动会通知已有实例显示窗口并退出自身。
- **窗口置顶**：设置变化时调用 `setAlwaysOnTop`；启动时直接通过窗口选项应用。缩略模式下始终强制置顶，恢复完整窗口后回到保存的置顶设置。
- **缩略悬浮窗**：主进程在进入缩略前保存完整窗口的 bounds，把窗口临时设为可调整大小后 `setBounds` 到迷你尺寸并夹取到当前显示器工作区；恢复时夹取回原显示器的可用区域（原显示器断开时落到最近的显示器），随后恢复不可调整大小。复用同一窗口和渲染进程，因此计时、提示音和状态推送不中断；窗口模式也写回快照供渲染层切换布局。
- **窗口标题**：主进程把倒计时和状态写入窗口标题，任务栏悬停也能看到当前状态。

### 8.1 应用内更新

- 仅 Windows NSIS 安装版启用：`app.isPackaged` 为真、平台为 `win32` 且不存在 `PORTABLE_EXECUTABLE_FILE`。便携版、开发环境和其它系统返回 `disabled` 状态及原因，不初始化更新器。
- `electron-builder.yml` 的 `publish` 配置生成 `resources/app-update.yml`，指向 GitHub 仓库的稳定 Release；`latest.yml` 与 NSIS 安装包的 `.blockmap` 随 `.exe` 一起上传到 Release。
- `electron-updater` 配置为自动下载、退出应用时自动安装、不接收预发布版本。启动约 8 秒后检查一次，之后每 4 小时仅在空闲/已是最新/上次失败时复查；检查中、下载中或已就绪时不会重复检查。
- 状态流转：`idle → checking → available → downloading → downloaded`，或 `checking → up-to-date/error`。事件监听由 `UpdateController` 统一转成不可变的 `UpdateState`，状态文案由 `describeUpdateState` 生成，便于测试。
- 设置面板的“应用更新”区域显示当前状态、下载进度、检查更新/重试按钮，以及下载完成后的“重启并安装”按钮。下载完成后，完整窗口底部显示可关闭的非模态提示，主界面不因弹窗中断计时。
- 下载完成后，如果“桌面通知”开启，会发送一条静音系统通知；点击通知只显示主窗口。设置面板的版本号仍在底部，更新状态不写入本地数据文件。
- “重启并安装”调用 `autoUpdater.quitAndInstall(true, true)`：静默运行 NSIS 更新并重新启动。用户不点击时，退出应用（包括托盘菜单的“退出番茄钟”）会自动静默安装。
- 更新失败只记录在主进程日志和设置面板的重试状态中，不弹出阻塞对话框；下次自动复查或手动重试会重新开始。

## 9. 构建与发布

- `electron-vite` 输出 `out/main/index.js`、`out/preload/index.js` 和 `out/renderer/`。
- 应用代码只把 `out/**/*` 和 `package.json` 放进 `app.asar`；唯一的生产依赖 `electron-updater` 及其依赖树由 electron-builder 自动收集进 `node_modules`。图标通过 `extraResources` 复制到 `resources/resources/`，运行时从 `process.resourcesPath` 加载，避免 asar 内图标读取问题。
- Windows 目标：`nsis` 安装包（非一键，可选择目录）和 `portable` 便携可执行文件，架构 x64。
- 代码未签名；CI 设置 `CSC_IDENTITY_AUTO_DISCOVERY=false`，避免无意义的签名探测。
- CI 与 Release 工作流的职责见 README 的“CI / CD”一节。正式版本通过 `v*` 标签触发；Release 工作流再次运行 `verify`，校验标签与 `package.json` 版本一致，构建后生成校验和、`latest.yml` 与 `.blockmap`，并创建/更新 GitHub Release；发布后还会校验 `latest.yml` 和 blockmap 已上传。
- CI 产物保存在工作流 Artifact 中用于验证；只有 Release 工作流会写入 GitHub Releases。

## 10. 测试策略

| 层级     | 工具                             | 覆盖重点                                                                                                                                                      |
| -------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 领域逻辑 | Vitest（Node 环境）              | 状态机 20 项、设置 10 项、统计/格式化 7 项、通知文案 6 项、存储 8 项、窗口边界 5 项、更新状态/文案 7 项、更新控制器 9 项。                                    |
| 界面     | Vitest + jsdom + Testing Library | 主界面 11 项、设置 5 项、缩略窗口 3 项、应用更新 4 项；IPC 桥接用内存实现，提示音被 mock。                                                                    |
| 端到端   | Playwright Electron              | 真实构建产物：计时控制、阶段切换、快捷键、设置持久化与重置、关闭到托盘、单实例恢复、缩略窗口缩放/置顶/控制与恢复、真实 1 分钟专注完成、开发环境更新状态展示。 |

端到端测试用 `POMODORO_USER_DATA_DIR` 隔离数据目录；Linux 下使用 Xvfb + D-Bus，Windows 上直接在交互式桌面会话中运行。CI 与 Release 流水线都会在 Windows 上运行这套测试。真实完成用例会等待墙钟 60 秒，配置上单独设置 120 秒超时，避免依赖隐藏的测试时钟。

## 11. 后续可做

- 可选深色主题和更多语言。
- 可选的完成音效选择与音量。
- 每轮结束时记录更细的会话历史、周视图或导出。
- 计时状态跨重启恢复。
- Windows arm64 构建。
