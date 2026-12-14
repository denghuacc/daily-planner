# 实现参考

以下按代码结构列出模块、命令、表结构和事件。行为背后的原因见 [架构](architecture.md)。

## 启动链路

前端从 `src/main.tsx` 开始。它把 `App` 挂到 `#root`，加载 `src/styles/base.css`（全局主题变量与重置），并开启 StrictMode。`App` 建立三个常驻数据源：

- `useNow(1000)` 每秒更新时钟，用于显示时间和判断逾期。
- `useSettings()` 读取主题、透明度、高度自适应和开机启动。
- `useTasks(selectedDate)` 读取当前查看日期的任务。

Rust 从 `src-tauri/src/lib.rs::run` 开始。构建器按顺序注册单实例插件、通知插件、开机启动插件和命令处理表。`setup` 阶段完成以下动作：

1. 创建应用数据目录。
2. 打开 SQLite，读取 `auto_height` 初始值。
3. 构造 `AppState` 并交给 Tauri 管理。
4. 创建托盘图标和菜单。
5. 恢复窗口位置与尺寸，然后显示窗口。
6. 启动提醒循环。

## 目录结构

```
src/
  App.tsx                 组合视图、事件监听、日期与窗口状态
  main.tsx                挂载 React
  types.ts                前端任务与设置类型
  components/             Header、日期导航、设置、迷你任务条、边缘球、右键菜单、图标
  features/tasks/         快速添加、列表、行、编辑器、useTasks
  hooks/                  useNow、useSettings
  lib/                    Tauri 命令封装、日期工具、自然语言解析、错误文案
  styles/                 base.css 全局主题变量与重置、shared.module.css 共享基础样式
                          （组件样式放在组件同目录的 *.module.css）
src-tauri/
  src/lib.rs              窗口、托盘、单实例、几何持久化、停靠编排
  src/main.rs             调用 daily_planner_lib::run
  src/commands.rs         Tauri 命令与输入校验
  src/db.rs               连接、迁移、任务与设置 SQL
  src/model.rs            跨边界序列化结构
  src/state.rs            共享运行时状态
  src/reminders.rs        提醒循环、到期筛选、通知规划
  src/dock.rs             贴边停靠的纯几何函数
  capabilities/default.json  主窗口权限
  tauri.conf.json         窗口、构建与打包配置
scripts/package-win.mjs   打包 NSIS 并复制安装包
docs/                     本组文档
.github/workflows/ci.yml  前端 CI
```

## Tauri 命令

所有命令在 `commands.rs` 中返回 `Result<T, String>`。错误文本直接显示给用户。前端封装在 `src/lib/api.ts`。

| 命令 | 前端参数 | 返回 | 行为 |
| --- | --- | --- | --- |
| `list_tasks` | `date` | `Task[]` | 校验 `YYYY-MM-DD`；读取“今天”时先把更早日期里未完成的无时间任务移到今天；无时间任务在前，再按计划时间、`sort_order`、`id` 排序 |
| `create_task` | `input: NewTask` | `Task` | 校验日期、标题、时间。无时间时强制关闭提醒，追加到所属时间组末尾 |
| `update_task` | `id`、`title`、`scheduledTime`、`reminderEnabled` | `Task` | 校验后更新。改时间或关提醒会重置 `notified` 与 `snoozed_until` |
| `toggle_task` | `id`、`completed` | `Task` | 完成时写入 `completed_at`，把 `notified` 置 1 并清空延后 |
| `delete_task` | `id` | `()` | 任务不存在时返回错误 |
| `reorder_tasks` | `date`、`ids` | `()` | 要求所有 id 属于该日期且计划时间相同，再按数组顺序写 `sort_order` |
| `snooze_reminder` | `id`、`minutes` | `Task` | 只接受 1 到 120 分钟，拒绝已完成或无时间的任务 |
| `get_settings` | 无 | `Settings` | 从数据库读主题、透明度、自适应高度，从插件读开机启动 |
| `set_theme` | `theme` | `Settings` | 只接受 `light` 或 `dark` |
| `set_opacity` | `opacity` | `Settings` | 接受 0.4 到 1.0，界面滑块只暴露 0.5 到 1.0 |
| `set_auto_height` | `enabled` | `Settings` | 写数据库并发送 `settings-changed` |
| `set_autostart` | `enabled` | `Settings` | 调用开机启动插件写入或删除启动项 |
| `set_window_height` | `height` | `()` | 高度限制在 160 到 1000，宽度不变，记录预期高度 |
| `set_window_width` | `width` | `()` | 紧凑模式下把宽度限制在 176 和进入前的面板宽度之间，保持窗口原有的靠近边距；非紧凑或停靠时忽略 |
| `set_window_compact` | `compact` | `()` | 进入或退出 46px 高的迷你任务条，保存和恢复进入前的宽度与高度；退出时先解除停靠 |
| `get_window_state` | 无 | `{ compact, dockEdge }` | 返回紧凑与停靠状态，供页面重载后恢复视图 |
| `begin_ball_pull` | 无 | `()` | 边缘球按下时启动点击/拉出判定 |
| `restore_docked_bar` | 无 | `()` | 键盘激活边缘球时恢复迷你任务条 |
| `hide_to_tray` | 无 | `()` | 隐藏主窗口 |
| `quit_app` | 无 | `()` | 保存几何，标记正在退出，结束进程 |

## 数据库

数据库文件位于 `%APPDATA%\com.dailyplanner.desktop\daily-planner.db`。`db::open` 设置：

- `PRAGMA journal_mode = WAL`
- `PRAGMA synchronous = NORMAL`
- `PRAGMA foreign_keys = ON`
- `busy_timeout = 3s`

迁移使用 `PRAGMA user_version`。当前版本为 1，全部建表语句在 `db::migrate` 的 `version < 1` 分支。新增迁移时追加下一个版本分支，不要修改已发布的迁移。

```sql
CREATE TABLE tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    task_date TEXT NOT NULL,
    scheduled_time TEXT,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reminder_enabled IN (0, 1)),
    notified INTEGER NOT NULL DEFAULT 0 CHECK (notified IN (0, 1)),
    snoozed_until INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
);
CREATE INDEX idx_tasks_date ON tasks(task_date, scheduled_time);
CREATE INDEX idx_tasks_reminders ON tasks(completed, reminder_enabled, notified);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
```

字段约定：

- `task_date` 是本地日期，格式 `YYYY-MM-DD`。
- `scheduled_time` 是本地 `HH:MM`，`NULL` 表示无计划时间。
- 三个布尔字段存 0 或 1。
- `sort_order` 只在同一日期、同一计划时间内有意义。
- `created_at`、`updated_at`、`completed_at`、`snoozed_until` 是 UTC 毫秒。
- 列表排序为 `ORDER BY scheduled_time IS NOT NULL, scheduled_time, sort_order, id`。无时间任务在前，有时间的任务按计划时间升序；无时间组内按 `sort_order`、`id` 排序。
- 读取“今天”时，`list_tasks` 先把 `task_date < 今天`、未完成、无时间的任务改到今天，所以这类任务在完成前每天都会出现。完成的任务不改日期，第二天不再进入今日列表。

### 设置键

| 键 | 默认值 | 写入方 | 用途 |
| --- | --- | --- | --- |
| `theme` | `light` | `set_theme` | `data-theme`，切换 CSS 变量 |
| `opacity` | `0.92` | `set_opacity` | `--window-alpha`，面板背景透明度 |
| `auto_height` | `1` | `set_auto_height`、手动调整窗口高度 | 是否让窗口跟随内容高度 |
| `win_w` | `320` | 几何保存 | 完整面板宽度；进入紧凑前刷新，紧凑模式下不写入 |
| `win_h` | `420` | 几何保存 | 高度自适应关闭时保存的窗口高度 |
| `win_x`、`win_y` | 空 | 几何保存 | 窗口左上角物理像素坐标 |

开机启动不存数据库。每次读取设置时询问 `tauri-plugin-autostart`，以系统实际状态为准。

## Rust 模块

| 文件 | 职责 | 关键项 |
| --- | --- | --- |
| `lib.rs` | 应用入口、窗口事件、托盘、几何、停靠 | `run`、`setup_tray`、`handle_resize`、`handle_moved`、`dock_window`、`undock_window`、`persist_geometry_now` |
| `commands.rs` | 命令边界与校验 | 20 个 `#[tauri::command]`、`validate_date`、`validate_time`、`validate_title` |
| `db.rs` | 数据访问 | `open`、`migrate`、任务增删改查、`list_reminder_candidates`、`mark_reminders_handled` |
| `model.rs` | 跨边界结构 | `Task`、`NewTask`、`Settings`，跨边界字段使用 `camelCase` |
| `state.rs` | 共享状态 | `AppState` 与紧凑、停靠、几何标志的读写方法 |
| `reminders.rs` | 提醒调度 | `spawn`、`select_due`、`plan_notifications`、`due_at_ms` |
| `dock.rs` | 纯几何 | `edge_for_bar`、`ball_position`、`pulled_out`、`click_restore_position`、`compact_width`、`anchored_x` |

`AppState` 持有唯一数据库连接。窗口相关字段分成三类：

- 几何：`auto_height`、`expected_height`、`geometry_save_scheduled`、`expected_moves`。
- 紧凑模式：`compact`、`restore_height`、`restore_width`。
- 停靠：`dock`、`dock_armed`、`undock_pending`、`dock_finalize_pending`、`ball_click_pending`、`ball_origin_y`、`ball_origin_cursor`。

窗口事件处理规则：

- `CloseRequested` 在非退出状态下阻止关闭并隐藏窗口。
- `Moved` 在完整面板下保存几何，并在紧凑模式下执行停靠判定。宽度自适应自己移动窗口时记录的 `expected_moves` 会跳过对应的停靠判定。紧凑或停靠时 `persist_geometry_now` 不写设置。
- `Resized` 在紧凑模式下忽略。高度自适应开启时，不符合预期的手动调整视为用户拖动，关闭自适应并通知前端。

## 前端模块

| 位置 | 职责 |
| --- | --- |
| `App.tsx` | 组合视图、监听事件、维护选中日期与面板状态、处理右键菜单 |
| `components/Header.tsx` | 日期标题、时钟、完成进度、设置与最小化按钮 |
| `components/DateNavigator.tsx` | 前一天、后一天、日期输入、回到今天 |
| `components/SettingsPanel.tsx` | 主题、透明度、高度自适应、开机启动、退出 |
| `components/MiniBar.tsx` | 一行任务轮播，4 秒切换，悬停暂停；测量最宽任务并把窗口收窄 |
| `components/EdgeBall.tsx` | 贴边半圆球，点击恢复迷你任务条 |
| `components/PanelMenu.tsx` | 右键面板菜单，当前只有 **隐藏到系统托盘**按钮 |
| `features/tasks/AddTaskInput.tsx` | 自然语言输入、提醒开关、Enter 提交 |
| `features/tasks/TaskList.tsx` | 列表渲染、同时间组拖动排序、编辑状态 |
| `features/tasks/TaskRow.tsx` | 完成勾选、逾期样式、提醒与延后标记 |
| `features/tasks/TaskEditor.tsx` | 就地编辑标题、时间、提醒、延后、两步删除 |
| `features/tasks/useTasks.ts` | 查询与写入动作，请求序号防旧响应 |
| `hooks/useSettings.ts` | 设置读取与乐观更新 |
| `hooks/useNow.ts` | 每秒时钟 |
| `lib/api.ts` | 三个命令组：`tasksApi`、`settingsApi`、`windowApi` |
| `lib/datetime.ts` | 本地日期键、格式化、逾期判断 |
| `lib/parseTaskInput.ts` | 解析开头的时间表达 |
| `lib/errors.ts` | 把命令错误转成可显示文本 |

页面有三种渲染形态，由 `App` 决定：

1. 完整面板。任务、快速添加、日期与设置面板都可用。
2. 迷你任务条。只显示一行轮播，点击展开。
3. 边缘球。停靠后只显示半隐藏的圆球，点击恢复迷你任务条。

迷你任务条和边缘球的具体行为见 [紧凑模式与边缘球](compact-mode.md)。

## 窗口契约

窗口配置在 `src-tauri/tauri.conf.json`：

- 大小 320 × 420 逻辑像素，最小 280 × 180。进入紧凑模式后运行时最小宽度改为 176，展开时恢复 280。
- `decorations: false`、`transparent: true`、`shadow: false`、`alwaysOnTop: true`、`skipTaskbar: true`。
- `dragDropEnabled: false`，关闭系统拖放拦截。任务排序使用 HTML5 拖拽事件。
- 初始 `visible: false`，Rust 恢复几何后再显示。

拖动依靠 `data-tauri-drag-region`。标题行和迷你任务条的抓取图标使用 `"deep"`，让图标上的点击也算作拖动。权限在 `capabilities/default.json` 中只授予主窗口 `core:default`、`core:window:allow-start-dragging` 和 `notification:default`。

透明窗口不做不透明底色。页面和 `body` 保持透明，面板自身使用 `rgba(var(--surface), var(--window-alpha))`。不要给 `html`、`body` 或 `#root` 加深色背景，否则圆角和边缘会露底。

右键面板会打开自绘菜单。文本输入框内保留系统原生菜单，保证复制粘贴可用。菜单位置限制在当前窗口内，因为迷你任务条只有 46px 高。

## 错误处理

- 命令返回 `Result<T, String>`，消息已经是中文。
- `toMessage` 接受字符串、`Error` 或未知值，最后回退到“操作失败，请稍后重试”。
- `useTasks` 和 `useSettings` 把错误存进状态，`App` 用顶部错误条显示。
- 写操作失败时列表不更新，表单保留输入。`useSettings` 对主题、透明度、自适应和开机启动先本地更新。透明度、自适应和开机启动失败后会重新拉取设置。
- 任务编辑器在保存或删除失败时显示行内错误。快速添加的错误由顶部错误条显示。

## 检查命令

| 目的 | 命令 |
| --- | --- |
| 前端全量检查 | `bun run check` |
| 前端单元测试 | `bun run test` |
| 前端覆盖率门槛 | `bun run test:coverage` |
| Rust 测试 | `cd src-tauri && cargo test` |
| Rust 格式 | `cd src-tauri && cargo fmt --check` |
| Rust 静态检查 | `cd src-tauri && cargo clippy` |

前端测试 19 个文件、157 个用例，覆盖率门槛为语句、分支、函数、行各 95%。2026-12-05 核对时覆盖率为 99.52% 行、98.8% 分支、100% 函数。Rust 测试 38 个，覆盖迁移、排序、提醒状态、补发策略和停靠与宽度几何。

Vitest 配置在 `vite.config.ts`，使用 jsdom，测试文件与源码同目录。覆盖率排除 `main.tsx`、`types.ts`、`test-setup.ts` 和类型声明。

CI 定义在 `.github/workflows/ci.yml`，在推送到 `main` 和 Pull Request 时运行 `bun run lint`、`bun run typecheck`、`bun run test:coverage`。CI 不运行 Rust 检查，提交 Rust 改动前需要本地执行上面的三个 cargo 命令。

## 工具链

- Bun 管理依赖和脚本。
- Husky 在 `bun install` 后安装钩子。
- pre-commit 对暂存的 TypeScript 运行 `eslint --fix`。
- commit-msg 用 commitlint 校验 Conventional Commits。
- Vite 固定端口 1420，并忽略 `src-tauri`，避免 Cargo 构建产物触发 EBUSY。
- `bun run package:win` 调用 `scripts/package-win.mjs`，执行 `tauri build --bundles nsis`，再把安装包复制到 `dist/`。
