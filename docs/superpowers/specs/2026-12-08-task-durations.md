# Task durations over time

Status: approved 2026-12-08 and built. Mockup: `docs/design/mockups/task-durations.html`.

## Intent

A separate view that plots how long each task of a job took, run after run, with the log of any plotted run one click away.

## Approaches

| | Approach | Trade-off |
|---|----------|-----------|
| A | A lane per task, each with its own time scale | Small tasks stay readable; gets tall |
| **B** | **All tasks in one chart (picked by the user)** | Tasks compare directly; small tasks flatten at the bottom, so there is a "this task" scale |
| C | Heat grid, tasks × runs | Compact; durations are read from colour |

## What the user asked for

- A separate view; every task of the job plotted over the job's history.
- The task log for each run in the plot.
- One chart (B), each task in its own colour.

## Design (my proposals unless listed above)

**Where it is**
- One job (or pipeline) at a time. A pipeline update has one task, so it draws one line.
- Opened by a "Task durations →" link in the Run history title of a run row, and in the Jobs & ETL detail pane.
- It has its own URL, so reload and sharing work. "← Runs" goes back with the Runs screen as it was.

**Chart**
- x: runs by start time. y: task duration, one axis.
- One line and a point per run for every task. Hover shows date, task and duration.
- Failed task: a red ×. Running tasks and tasks that never started are not plotted.
- A retried task shows its latest attempt, which is also the one whose log opens.
- Task list on the left, in dependency order, with its colour and typical (median) duration. Click highlights that task and fades the rest; click again shows all.
- Scale switch: all tasks · this task (applies while one is highlighted).
- Range: 14d · 30d · everything loaded. It does not follow the Runs screen's time window.
- Colours: seven colour-blind-checked hues. Tasks 8 to 14 repeat them dashed, 15 to 21 dotted. Past 21, styles repeat and the highlight tells tasks apart.

**Log**
- Click a point: a panel on the right with task, date, duration, result, run id and the log. Esc or ✕ closes it.
- Same log view as the run drawer (colours, copy, "open full log ↗"), reused rather than rewritten.
- Databricks keeps run output for 60 days. When a log can't be loaded for an older run, the panel says that is why.

**Data**
- The runs already loaded in the browser, including their tasks. No new endpoint or SQL expected.
- The view states what it covers (runs and days) and says when history was capped.
- Runs without task detail (system-table task query failed) are left out and counted.

## Non-goals

Comparing tasks across jobs, alerts or trend lines, retry-by-retry history, exporting.

## Constraints

- Mock data has no real per-task timings. It needs stable task names and durations per job, without changing the mock run drawer.
- `deploy/` is rebuilt and committed with the change.
- Unconfirmed: the runs list may return at most 100 tasks per run. Check during build, and say so in the view if it applies.

## Left to the builder

How the view's URL is spelled, component split, hover details.
