# AGENTS.md

Guidance for coding agents working in this repository.

## Project

daily-planner is a borderless, always-on-top Windows today-task panel.
Tauri 2 shell, React 19 + TypeScript view, Rust backend, SQLite storage.
Windows 10/11 only. Requires Bun 1.4+ and the Rust MSVC toolchain.

## Commands

| Purpose | Command |
| --- | --- |
| Install dependencies (also installs git hooks) | `bun install` |
| Run the app in dev mode | `bun run tauri dev` |
| Lint | `bun run lint` |
| Auto-fix lint | `bun run lint:fix` |
| Type check | `bun run typecheck` |
| Unit tests | `bun run test` |
| Unit tests with 95% coverage gate | `bun run test:coverage` |
| Lint, type check, and coverage test | `bun run check` |
| Build the NSIS installer | `bun run package:win` |

Rust checks live in `src-tauri` and run separately:
`cargo fmt --check`, `cargo clippy`, `cargo test`.

## Architecture boundaries

- **Rust owns data.** SQLite is opened once in Rust (`src-tauri/src/db.rs`) and
  shared through `AppState` behind a mutex. Never add a second database
  connection or query tasks from the frontend.
- **Rust owns scheduling.** The reminder loop (`src-tauri/src/reminders.rs`)
  polls every 10 seconds. Do not move reminder timing to a frontend timer;
  hidden webviews get throttled.
- **Untimed tasks carry forward.** Reading the current day first moves every
  open task with no scheduled time onto it, so such a task stays in the day's
  list until completed. Completed tasks keep their date and leave the view the
  next day. Untimed tasks sort before timed ones.
- **The frontend is a view.** All data access goes through the Tauri commands
  wrapped in `src/lib/api.ts`. Validate inputs at the command boundary in
  `src-tauri/src/commands.rs`.
- **Reminder semantics are mark-then-notify.** A task is marked as notified
  before the toast is sent, so a crash cannot duplicate notifications.
  Missed reminders older than 60 minutes are marked without notifying.
- **Window contract.** The window is undecorated, transparent, always on top,
  and its geometry lives in the `settings` table. Transparent pixels must stay
  transparent; do not paint an opaque page background.

## Conventions

- TypeScript is strict (`tsc --noEmit`). Keep exported interfaces small and
  explicit.
- Styles are CSS Modules. Each component owns a `<Name>.module.css` file next
  to it; global tokens and the reset live in `src/styles/base.css`, and the
  few cross-component primitives live in `src/styles/shared.module.css`. Colors
  come from the CSS variables driven by the `data-theme` / `--window-alpha`
  hooks. Do not add a CSS framework.
- Use Bun for scripts and package management.
- Commit messages follow Conventional Commits (`type: subject`). Husky runs
  ESLint on staged TypeScript and commitlint on the message.
- Commit bodies include one `中文：<one-sentence Chinese summary>` line.
  Release notes are generated in both English and Chinese, and the Chinese
  section takes this line; commitlint enforces it.
- Verify behavior in the real desktop window, not only in a browser. Layout,
  window geometry, and Tauri command changes need a run in the desktop app.
