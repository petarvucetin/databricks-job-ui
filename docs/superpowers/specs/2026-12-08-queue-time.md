# Queue time in run history

Status: approved 2026-12-08 ("looks good"). Mockup: `docs/design/mockups/queue-time.html`.

## Intent

Show how long a job run waited in the queue, in run history, the run drawer and the task durations view.

## Approaches

Read it from the data the app already reads (Jobs API and system tables) and show it beside runtime: picked. Mixing it into runtime or the task lines was rejected, because queued time is not a task.

## Data

- `Run.queuedSec?: number`, whole seconds. **Absent = unknown**, never treated as 0.
- API path: the run's `queue_duration` (ms). Per-task queue times are not shown.
- System tables: `queue_duration_seconds` of `system.lakeflow.job_run_timeline`, read by **its own query** bounded to the kept runs, taking MAX over a run's hourly slices; NULL = unknown. If that query fails (column missing, timeout, old capture), history loads as before without queue times.
- Pipelines: none. Mock: deterministic values (most 0, some seconds to minutes) without disturbing the existing random draws.
- Runtime numbers are unchanged.

## UI

1. Run history title: `average queued Xm Ys` over the runs with a known value (hidden when none, or when the average is 0). A history box gets a purple (`--purple`) underline when queued more than 60 s; its hover text says `queued Xm Ys` when above 0.
2. Run drawer, Run panel: a purple `queued` bar under this run / last run / usual, only when known.
3. Task durations: a strip under the chart, "Queued before the run", same x positions, bars where above 0, hover `date · queued Xm Ys`; hidden when no shown run has a value. A point on the strip opens nothing.

## Unverified

Against a real workspace: whether the API omits `queue_duration` for runs that never queued (averages would then cover queued runs only), and how the system-table column behaves across slices.

## Testing

One test: a failing queue query leaves system-table history intact.
