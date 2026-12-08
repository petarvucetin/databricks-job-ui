# Task durations view Implementation Plan

> **For agentic workers:** execute task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A view that plots every task's duration across a job's runs, with each run's task log one click away.

**Architecture:** Client only. It reads the runs already loaded (`useRunsData`), builds per-task series in a pure model, and draws one SVG chart. The drawer's log view is moved into its own component and used by both.

**Tech Stack:** React, TypeScript, plain SVG and CSS (no chart library).

**Spec:** `docs/superpowers/specs/2026-12-08-task-durations.md`. Look and behaviour: `docs/design/mockups/task-durations.html` (the approved mockup; port it, don't redesign).

## Global Constraints

- All paths below are under `jobs-console/`. Files are CRLF: change them with the Edit tool, never `sed -i`.
- No new dependencies, endpoints or SQL.
- No new tests (user rule: tests only for high-stakes logic). Existing `npm test` and `npm run typecheck` must pass; lint clean on changed files.
- Hues in order: `#257de0 #f47230 #00b894 #f2a600 #ee7fac #008a17 #6a4ce2`; tasks 8-14 dash `6 4`, 15-21 dash `2 3`, then repeat. Failed = red (`--red`) ×.
- Run output retention: 60 days.
- Commit with a pathspec (`git commit -- <paths>`): other sessions may share the index.

## Review Focus

- A busy job (thousands of runs): draw only the newest 300 runs in range and say "newest 300 of N".
- Job name not in the loaded data (old shared URL): say so, with the back button, no crash.
- Runs with no finished task (queued, running, cancelled early): not plotted, no empty-axis crash (`Math.max()` of nothing).
- A single run or a single task (pipelines): chart still draws, no divide by zero.
- Data refresh while a log panel is open: the panel stays on the same run id and task.

---

### Task 1: Series model

**Files:** Create `client/src/model/taskDurations.ts`

**Interfaces:**
- Produces:
```ts
export interface TaskPoint { runId: number; sec: number; failed: boolean; hint?: string }
export interface TaskSeries { key: string; medianSec: number; points: Map<number, TaskPoint> }  // keyed by Run.id
export interface TaskChart { runs: Run[]; tasks: TaskSeries[]; total: number; noDetail: number }
export function taskChart(runs: Run[], mock: boolean, max = 300): TaskChart
```
- [ ] Implement. `runs` in: one job's runs. `runs` out: oldest first, only those with at least one plotted task, newest `max`; `total` = count before the cut.
- Plot only tasks with state `ok` or `f` and `startSec >= 0`. `failed` = state `f`; `hint` = `run.failed[failIndex]?.cause.label`.
- Task order: the newest run's task order (already dependency order), then keys seen only in older runs.
- `run.tasks` absent and not mock: count in `noDetail`.
- `run.tasks` absent and mock: synthesize stable tasks per job without changing `schedule()` or the server. Count `3 + hash(name) % 8` (pipelines: 1); names from `taskNames({ ...run, ntasks: count, failed: [] })`; each task takes a fixed per-job share of `run.durationSec` times 0.85-1.15 from `hash(run.id, index)`; each `run.failed[j]` marks one task failed (by name if present, else position `j % count`); runs with `result === null` are skipped.
- [ ] `npm run typecheck`; commit.

### Task 2: Shared log view

**Files:** Create `client/src/components/TaskLog.tsx`; modify `client/src/components/RunDrawer.tsx`, `client/src/components/drawer.css`

**Interfaces:**
- Produces: `export function TaskLog(p: { runId: number; task: string; hint?: string; failed: boolean; nonce: number; url?: string; unavailable?: string }): JSX.Element` — `unavailable` replaces the "log not available" body when the fetch fails.
- [ ] Move `TaskLog`, `LogLine`, `AnsiLine`, `logLines` (and what only they use) out of `RunDrawer.tsx` unchanged apart from `unavailable`. Make the `.dr .logh` / `.dr .log` rules also match under `.td-side` (including ANSI and line-level colour rules).
- [ ] `npm test` (RunDrawer tests prove the move) and `npm run typecheck`; commit.

### Task 3: The view

**Files:** Create `client/src/pages/TaskDurationsPage.tsx`, `client/src/pages/taskDurations.css`

**Interfaces:**
- Consumes: `taskChart`, `TaskLog`, `RunsData`.
- Produces: `export function TaskDurationsPage(p: { data: RunsData; name: string; backLabel: string; onBack: () => void }): JSX.Element`
- [ ] Header: back button, job name (with `CopyButton`), coverage text `N tasks · M runs` plus, when they apply: `newest 300 of N`, `history capped` (`data.history?.capped`), `K runs without task detail`, `only the first 100 tasks may be listed` (any run with `ntasks >= 100`). Scale switch `Scale: all tasks` · `this task`; range `14d` · `30d` · `All` (default All, measured back from `data.asOf`).
- [ ] Chart as the mockup: width follows the container; x = run order, about six date labels; y = nice duration ticks; line plus point per task per run; hover tooltip `date · task · duration[ · failed] · click for log`; task list left with swatch and `typical <median>`, scrolling when long; click a task highlights (others at 0.15 opacity), click again clears.
- [ ] Panel right on point click: task, run date, duration, result, run id (`run.runId`, copyable), then `<TaskLog>`; Esc or ✕ closes. For a run older than 60 days pass `unavailable="No log: Databricks keeps run output for 60 days, and this run is N days old."`.
- [ ] Loading and error states match `AttentionPage`. Empty: `No task durations to show for this job.`
- [ ] `npm run typecheck`; commit.

### Task 4: Navigation and entry points

**Files:** Create `client/src/hooks/useTaskDurationsLink.ts`; modify `client/src/App.tsx`, `client/src/components/RunRow.tsx`, `client/src/components/ItemPane.tsx` and their CSS

**Interfaces:**
- Produces: `export const TaskDurationsContext = createContext<((name: string) => void) | undefined>(undefined)`; the links render only when it is provided.
- [ ] `App`/`Tabbed`: URL `?tasks=<job name>` (built with `pageQuery`, so `env` is kept; keep `tab`). Opening uses `pushState`; `popstate` and the back button restore. Both tab pages stay mounted but hidden with `TabActiveContext` false, so the Runs screen comes back as it was.
- [ ] `Task durations →` link beside the "Run history" title in `RunRow` (a sibling of that button, stops propagation) and next to `See runs →` in `ItemPane`.
- [ ] `npm test`, `npm run typecheck`, `npx eslint <changed files>`; commit.

### Task 5: Verify and ship (controller)

- [ ] Run on mock data, check in the user's Chrome: both entry links, highlight, scale, range, point → log, back, reload on the URL, console free of errors.
- [ ] `npm run package`, commit `deploy/`, push.
