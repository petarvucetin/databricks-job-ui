import type { Run } from '../../../shared/domain/types';
import { taskNames } from './rowView';

export interface TaskPoint {
  runId: number;
  sec: number;
  failed: boolean;
  /** The failure's cause label (the mock log source writes a matching ending from it). */
  hint?: string;
}

export interface TaskSeries {
  key: string;
  medianSec: number;
  /** Keyed by Run.id. */
  points: Map<number, TaskPoint>;
}

export interface TaskChart {
  /** Oldest first; only runs with at least one plotted task, the newest `max` of them. */
  runs: Run[];
  tasks: TaskSeries[];
  /** Runs with a plotted task before the cut to `max`. */
  total: number;
  /** Live and replay runs that came without task detail. */
  noDetail: number;
}

type Entry = [key: string, point: TaskPoint];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The finished tasks of a run that carries them. */
function realPoints(run: Run): Entry[] {
  return (run.tasks ?? [])
    .filter((t) => (t.state === 'ok' || t.state === 'f') && t.startSec >= 0)
    .map((t) => {
      const hint = t.failIndex === undefined ? undefined : run.failed[t.failIndex]?.cause.label;
      return [t.key, { runId: run.id, sec: t.durSec, failed: t.state === 'f', hint }];
    });
}

/**
 * Mock data has no tasks, and the drawer's synthetic ones change from run to run, which would plot as noise. Here a job
 * keeps the same tasks in every run, each with its own share of the run's duration.
 */
function mockPoints(run: Run): Entry[] {
  if (run.result === null) return [];
  const count = run.type === 'pipeline' ? 1 : 3 + (hash(run.name) % 8);
  const names = taskNames({ ...run, ntasks: count, failed: [] });
  const weights = names.map((_, i) => 1 + (hash(`${run.name}/${i}`) % 100) / 20);
  const sum = weights.reduce((a, b) => a + b, 0);
  const points: Entry[] = names.map((name, i) => {
    const jitter = 0.85 + (hash(`${run.id}/${i}`) % 301) / 1000;
    const sec = Math.max(1, Math.round((run.durationSec * (weights[i] ?? 1) * jitter) / sum));
    return [name, { runId: run.id, sec, failed: false }];
  });
  run.failed.forEach((f, j) => {
    const byName = names.indexOf(f.name);
    const point = points[byName >= 0 ? byName : j % count]?.[1];
    if (!point) return;
    point.failed = true;
    point.hint = f.cause.label;
  });
  return points;
}

function median(values: number[]): number {
  const a = [...values].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  const hi = a[mid] ?? 0;
  return a.length % 2 ? hi : Math.round(((a[mid - 1] ?? hi) + hi) / 2);
}

/** Per-task duration series over one job's runs. */
export function taskChart(runs: Run[], mock: boolean, max = 300): TaskChart {
  let noDetail = 0;
  const plotted: { run: Run; points: Entry[] }[] = [];
  for (const run of [...runs].sort((a, b) => a.startTime - b.startTime || a.id - b.id)) {
    if (!run.tasks && !mock) {
      noDetail++;
      continue;
    }
    const points = run.tasks ? realPoints(run) : mockPoints(run);
    if (points.length) plotted.push({ run, points });
  }
  const shown = plotted.slice(Math.max(0, plotted.length - max));
  const series = new Map<string, Map<number, TaskPoint>>();
  // Task order: the newest run's (dependencies first), then keys only older runs have.
  for (let i = shown.length - 1; i >= 0; i--) {
    for (const [key, point] of shown[i]?.points ?? []) {
      const points = series.get(key);
      if (points) points.set(point.runId, point);
      else series.set(key, new Map([[point.runId, point]]));
    }
  }
  return {
    runs: shown.map((s) => s.run),
    tasks: [...series].map(([key, points]) => ({ key, medianSec: median([...points.values()].map((p) => p.sec)), points })),
    total: plotted.length,
    noDetail,
  };
}
