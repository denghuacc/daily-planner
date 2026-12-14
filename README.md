# daily-planner

一个常驻 Windows 桌面的轻量级今日任务面板。无边框、始终置顶、可调透明度，按计划时间提醒，数据保存在本地 SQLite。

![技术栈](https://img.shields.io/badge/Tauri-2-24C8DB) ![React](https://img.shields.io/badge/React-19-61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6) ![Platform](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4)

## 功能

- 独立悬浮窗口：无边框、始终置顶、可拖动、可调尺寸、可调透明度，位置与尺寸会恢复。
- 迷你任务条：点击标题栏最小化按钮收成一行，每 4 秒轮播今日任务，点击即展开原面板；推到屏幕左右边缘会立即吸附成半隐藏的悬浮球，悬停高亮，点击恢复迷你任务条并停留距边缘约 10px，拖离边缘也可恢复任务条；该状态仅当前会话有效。
- 关闭窗口或右键面板菜单都可隐藏到系统托盘；托盘菜单可以真正退出；同一时间只运行一个实例。
- 今日任务：日期、时钟、完成进度、按计划时间排序，无时间任务排在最前面。
- 快速添加：输入 `09:30 整理需求` 自动识别时间，Enter 保存，支持中文时间段（`下午3点`、`9点半`、`晚上 8 点 15 分`）。
- 任务操作：单击勾选完成、单击内容就地编辑、删除、延后提醒 5 / 10 分钟、同时间组内拖动排序。
- 提醒：到点发 Windows 系统通知；每项只提醒一次；重启、休眠、错过提醒都有确定策略；已完成任务不再提醒。
- 每日切换：本地时区计算“今天”，跨天自动切换；历史任务保留且可查看、编辑；不会复制昨天任务，唯一例外是未完成的无时间任务会带到今天，直到完成；完成的无时间任务留在完成当天，第二天从今日视图消失。
- 设置：浅色 / 深色主题、50%–100% 透明度、高度自适应、开机启动、退出应用。

## 开发文档

更完整的架构与实现说明放在 `docs/`：

- [架构](docs/architecture.md)：进程模型、所有权边界、数据流与关键取舍。
- [实现参考](docs/implementation.md)：目录、Tauri 命令、表结构、模块与检查命令。
- [紧凑模式与边缘球](docs/compact-mode.md)：迷你任务条、停靠状态机与 Windows 拖拽细节。
- [提醒调度](docs/reminders.md)：候选筛选、补发、延后与提醒状态变化。

## 技术架构

```
┌──────────────────────────────┐
│ React + TypeScript (WebView) │  纯视图：展示、输入、调用 invoke
└──────────────┬───────────────┘
               │ Tauri commands
┌──────────────▼───────────────┐
│ Rust 后端                     │
│  · rusqlite 单连接 + 迁移      │  唯一数据所有者
│  · 10s 轮询提醒调度器          │  唯一时钟所有者
│  · 窗口/托盘/单实例/开机启动    │
└──────────────────────────────┘
               │
        SQLite (应用数据目录)
```

关键取舍：

- **SQLite 由 Rust 独占**，没有使用前端 `tauri-plugin-sql`。提醒调度器和 UI 都要读写同一批数据，单连接 + 互斥锁让任务与提醒状态只有一个所有者，也避免两个连接之间的锁竞争。
- **提醒在 Rust 里跑**，不是前端 `setInterval`。窗口隐藏到托盘后 WebView 会被节流，前端定时器不可靠；后端轮询同时天然覆盖休眠唤醒和应用重启。
- **通知“先标记、后发送”**：先把任务标记为已提醒，再显示通知。极端情况下可能丢一条通知，但不会在崩溃重试后重复轰炸。

## 目录结构

```
src/
  components/        头部、日期导航、设置、图标
  features/tasks/    快速添加、任务列表、行、编辑器、数据 hook
  hooks/             时钟、设置
  lib/               invoke 封装、日期工具、自然语言解析、错误处理
  styles/            base.css 全局主题与重置；shared.module.css 共享基础样式
                     （各组件样式与组件同目录，文件名为 *.module.css）
src-tauri/
  src/db.rs          连接、迁移、任务与设置 SQL
  src/reminders.rs   轮询调度与通知策略
  src/commands.rs    Tauri 命令（校验在边界完成）
  src/lib.rs         窗口、托盘、单实例、几何持久化
  capabilities/      Tauri 2 权限
```

## 环境要求

- Windows 10 / 11（WebView2 运行时）
- [Bun](https://bun.sh) 1.4+
- Rust stable（MSVC 工具链，`rustup target` 默认即可）
- Visual Studio 2022 Build Tools，勾选 “使用 C++ 的桌面开发”
- NSIS 由 Tauri CLI 在首次打包时自动下载

## 开发与构建

```bash
bun install
bun run tauri dev        # 开发模式，窗口会自动显示
```

`bun run tauri` 通过 `scripts/tauri.mjs` 调用 Tauri CLI，会自动把 rustup 的 cargo 目录（`CARGO_HOME` 或 `~/.cargo/bin`）补进 PATH；因此即使终端是在安装 Rust 之前打开的，也能直接运行 dev 或 build。

```bash
bun run package:win      # 生成 Windows 安装包（NSIS，x64）
```

该命令通过 `scripts/package-win.mjs` 调用 `tauri build --bundles nsis`，会先执行类型检查和前端构建；如果当前终端打开时 Rust 尚未安装、PATH 中还没有 `~/.cargo/bin`，脚本会自动补上。生成的安装包同时适用于 **Windows 10**（建议 1803 及以上）和 **Windows 11**；缺少 WebView2 运行时的 Windows 10 会在安装时自动下载安装。

产物位置：

- 可执行文件：`src-tauri/target/release/daily-planner.exe`
- 安装包：`src-tauri/target/release/bundle/nsis/daily-planner_0.1.3_x64-setup.exe`
- 安装包副本：`dist/daily-planner_0.1.3_x64-setup.exe`（构建结束后自动复制）

`dist/` 同时是前端构建输出目录，单独执行 `bun run build` 会清空它；重新执行 `bun run package:win` 会再次生成安装包副本。

其他脚本：

```bash
bun run lint             # ESLint
bun run lint:fix         # ESLint 自动修复
bun run typecheck        # tsc --noEmit
bun run test             # Vitest
bun run test:coverage    # Vitest + 覆盖率门槛（95%）
bun run check            # lint + typecheck + 覆盖率测试
bun run build            # 类型检查 + 前端产物
cd src-tauri && cargo test
```

`bun install` 会通过 husky 安装 Git 钩子：提交前对暂存的 TypeScript 运行 ESLint，提交信息按 Conventional Commits 校验（例如 `feat: 添加延后提醒`）。CI 在推送到 `main` 和 Pull Request 时执行 lint、类型检查和测试。

图标源文件为 `src-tauri/icons/app-icon.svg`；修改后执行 `bun x tauri icon src-tauri/icons/app-icon.svg` 重新生成各尺寸图标。

## 发布与自动构建

GitHub Actions 会在 Windows runner 上安装依赖、跑检查并构建 NSIS 安装包（`.github/workflows/release.yml`）：

- **推送到 `main`**：自动构建，并更新预发布 `latest`。固定下载地址为
  `https://github.com/denghuacc/daily-planner/releases/download/latest/daily-planner-latest-x64-setup.exe`；
  同一次构建也会作为 `daily-planner-windows-x64` artifact 上传到对应的 Actions 运行记录。
- **推送 `v*` 标签**：构建并发布正式 Release，安装包保留带版本的文件名。更新日志按 Conventional Commits 自动分组为
  新功能 / 修复 / 性能 / 改进 / 回退，破坏性变更单独置顶，并附上从上个标签以来的完整变更链接。发布说明同时输出英文和中文两版；
  中文取提交正文中的 `中文：…` 行，历史提交由 `scripts/release-notes.mjs` 内的对照表补齐。

发版步骤：

1. 同时修改 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 的版本号。
2. 提交版本号变更，并在正文附一行 `中文：…`。
3. 打标签并推送：`git tag v0.1.3 && git push origin v0.1.3`。

标签与版本号不一致时，工作流会在构建前失败。也可以在 Actions 页面手动运行 “Build and release”。

安装包未做代码签名，Windows SmartScreen 首次运行可能提示“未知发布者”，选择“仍要运行”即可。

## 数据与迁移

- 数据库：`%APPDATA%\com.dailyplanner.desktop\daily-planner.db`（Tauri `app_data_dir`）。
- 启用 WAL 与 `busy_timeout`；所有写入都在 Rust 侧完成。
- 迁移基于 `PRAGMA user_version`，当前版本 1；新增迁移在 `db.rs::migrate` 追加分支即可。
- `tasks` 表字段：`id, title, task_date, scheduled_time, completed, reminder_enabled, notified, snoozed_until, sort_order, created_at, updated_at, completed_at`。
- 时间戳为 UTC 毫秒；`task_date` / `scheduled_time` 存本地日历值（planner 语义），因此跨时区或夏令时变化时仍按用户输入的墙上时间触发。
- 索引：`(task_date, scheduled_time)` 用于列表；`(completed, reminder_enabled, notified)` 用于提醒扫描。
- 窗口位置、尺寸、主题、透明度、是否自适应高度同样存于 `settings` 表，不使用 localStorage。

## 提醒策略

调度器每 10 秒扫描一次数据库，条件为：未完成、提醒开启、尚未提醒、有计划时间，且 `snoozed_until`（若有）已到。

- **正常到点**：发一条通知，标题为任务名，正文为计划时间；随后写入 `notified = 1`。
- **延后 5 / 10 分钟**：`notified = 0`，`snoozed_until = now + N 分钟`。到时间后只发一次；重复点击延后会覆盖旧时间，不会累积。
- **重启恢复**：未提醒任务仍在表里，启动后第一次扫描按下面的补发规则处理。
- **休眠唤醒**：进程还在，轮询恢复后按同一规则处理。
- **补发窗口 60 分钟**：错过的提醒在 60 分钟内会补发；更早的提醒直接标记为已处理，避免启动时连续弹窗。60 分钟内同时有多条时，最多单独发 3 条，超过则合并为一条汇总通知。
- **完成即取消**：勾选完成会把 `notified` 置 1 并清空延后；再次取消勾选不会补发旧提醒。

Windows 系统通知的操作按钮（直接在通知上点“延后”）不在 Tauri 官方通知插件的跨平台能力内，因此延后入口放在应用内：任务编辑面板里提供 5 / 10 分钟延后。这是有意的替代方案，通知本身保持只读提示。

## 快速添加解析规则

只识别**开头**的时间，其余内容作为任务名；规则完全本地，无云端依赖。

| 输入 | 结果 |
| --- | --- |
| `09:30 整理项目需求` | 09:30，整理项目需求 |
| `18:00开会` | 18:00，开会 |
| `下午3点 开发新功能` | 15:00，开发新功能 |
| `9点半 晨会` | 09:30，晨会 |
| `晚上 8 点 15 分 健身` | 20:15，健身 |
| `０９：３０ 写代码` | 09:30，写代码（全角数字） |
| `整理桌面文件` | 无时间，整理桌面文件 |
| `25:00 测试` | 无时间，整句作为任务名（非法时间不解析） |

时间段换算：`下午 / 傍晚 / 晚上 / 夜里` 在 12 点以下加 12；`中午` 在 6 点及以下加 12；`凌晨 12 点` 记为 00:00；其余保持 24 小时。前导分隔符（逗号、顿号等）会从任务名中剔除。

## 窗口行为

- 默认 320 × 420 逻辑像素，首次运行放在主屏右侧、距边缘 24px、距顶部 72px。
- 原生边缘可拖动调整尺寸；拖动结束后保存位置与尺寸。
- “高度自适应”开启时，窗口高度跟随内容；**手动拖动改变高度会自动关闭自适应**（否则内容会立刻把窗口弹回），可在设置里重新开启。
- 点击标题栏最小化按钮进入一行高的迷你任务条：宽度不变，每 4 秒轮播今日任务，悬停暂停，点击任务条展开并恢复最小化前的高度（至少 180px）；该状态不写入设置。
- 迷你任务条推到屏幕左右边缘时立即吸附：窗口缩成 48px 见方、直径 34px 的圆球（与紧凑条可见高度一致），圆心正好落在屏幕边缘，圆的一半藏在屏幕外；悬停高亮并显示向内箭头；点击圆球恢复迷你任务条，任务条停在该边缘内侧约 10px 并保持完整可见；拖离边缘超过半个球加 8px 后也恢复迷你任务条，并保持距屏幕边缘至少 24px。
- 透明度通过窗口透明 + CSS alpha 实现，范围 50%–100%（后端限制 40%–100%）。
- 关闭（Alt+F4 或标题栏隐藏按钮）只隐藏到托盘；托盘左键切换显示，菜单里“退出”才结束进程。
- 开机启动使用 Tauri 官方 autostart 插件，写入当前用户的启动项。

## 测试

- 前端：Vitest + jsdom，148 条用例，覆盖组件、hooks、API 封装、自然语言解析与日期/逾期逻辑；测试文件与源码同目录。全局覆盖率门槛 95%，当前为 99.62% 行 / 98.95% 分支 / 100% 函数（`bun run test:coverage`）。
- 后端：`cargo test` 覆盖迁移、排序、完成/改时间对提醒状态的影响、提醒候选筛选、补发与汇总策略、边缘球几何，`29 passed`。
- 类型：`tsc --noEmit` 通过（strict）。
- 构建：`vite build` 通过；`bun run tauri build` 在 Windows 10 Pro 19045 上成功生成 NSIS 安装包。
- 运行时：在 Windows 10 Pro 19045 + WebView2 158 上实际启动并操作真实窗口，结果见下节。

## 运行时验证记录

- 窗口：位置/尺寸/主题/透明度（77%）在重启后恢复；内容变化时自动高度生效；关闭按钮与 WM_CLOSE 均只隐藏，进程保持运行；单实例再次启动会显示已运行窗口；开机启动开关写入注册表 `Run` 项，关闭后删除。
- 任务 UI（通过 WebView2 CDP 驱动真实界面，14 项断言全部通过）：自然语言添加 `09:30`/`14:00`/无时间任务，时间升序（当时无时间任务排在底部，后续改为排在最前并跨天保留）；完成/取消与进度 `1/3`；就地编辑标题和时间；历史日期切换与“历史”标记；深浅主题和透明度即时生效；5 分钟延后。
- 紧凑模式（通过 WebView2 CDP 驱动隔离数据目录）：最小化后高度为 46，宽度收窄到最宽任务（176–320 逻辑像素之间，不超过原面板宽度）；任务每 4 秒轮播，悬停暂停、移开恢复；点击任务条恢复完整面板与 199px 自适应高度；最小化/展开后“高度自适应”仍保持开启。2026-12-05 真机复核：右侧 24 逻辑像素边距在最小化、展开前后保持不变，展开后恢复 320×268。
- 边缘球（真机鼠标拖拽，屏幕 2880×1800、缩放 1.75）：紧凑条推到右边缘时按住鼠标即显示贴边半圆球（窗口尚未缩小时也可见）；松手后窗口定为 84×84 物理像素，球心落在屏幕边缘 x=2880；从球向左拖出后松手恢复 560×81 任务条，右边缘保持 42 物理像素（24 逻辑像素）间距；左边缘同样通过。悬停时计算样式由半透明背景变为不透明，边框变强调色并出现外圈光晕与 1.04 倍缩放。点击贴边圆球（包括圆外的透明边距）后恢复 560×81 迷你任务条，停在距该边缘约 18 物理像素（10 逻辑像素）处，纵向保持原位置并完整可见；按住后轻微移动再松手同样按点击处理。
- 排序与删除：同时间组拖动后顺序写入 SQLite；两步确认删除生效。
- 提醒：到点发送、延后到点发送、错误时间不触发、重启后不重复发送；已完成后不再提醒。安装版通知被 Windows 通知数据库记录（AUMID `com.dailyplanner.desktop`，标题与计划时间正确）。
- 安装包：`daily-planner_0.1.3_x64-setup.exe` 静默安装、启动、卸载均通过；开始菜单快捷方式写入正确的 AppUserModelID。

注意：上述通知验证时临时开启了系统通知（测试机原本关闭），完成后已恢复原设置。应用无法绕过 Windows 的通知总开关。

## 已知限制

1. 延后入口放在应用内（任务编辑面板），没有放在系统通知按钮上。通知里的动作回调依赖 Windows toast 激活，开发运行与安装运行的注册方式不同；应用内按钮可以立即回写数据库，并保证一次延后只产生一次提醒。
2. 错过超过 60 分钟的提醒不会补发，只标记为已处理；这是为了避免启动轰炸。
3. 必须先在 Windows“设置 → 系统 → 通知和操作”中允许通知。系统通知关闭时，Windows 会静默丢弃 toast；应用侧调用仍成功，但用户看不到。
4. 开发模式（`target/debug`）下 Tauri 不为通知设置应用 AUMID，Windows 10 可能丢弃通知或显示为 PowerShell。验证通知请使用安装版。
5. 仅打包 NSIS；需要 MSI 时把 `src-tauri/tauri.conf.json` 的 `bundle.targets` 改为 `["nsis", "msi"]`。
6. 拖动排序只在相同计划时间的任务之间生效；不同时间仍按时间排序。
7. 不包含云同步、多设备、重复任务、子任务等扩展功能。

## 卸载

通过“设置 → 应用”卸载，或删除安装目录。任务数据不会随卸载自动删除，如需彻底清理，删除 `%APPDATA%\com.dailyplanner.desktop`。
