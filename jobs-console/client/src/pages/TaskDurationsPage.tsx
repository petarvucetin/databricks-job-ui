import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Run, RunsResponse } from '../../../shared/domain/types';
import { dayLabel, dur, fmtStart } from '../../../shared/domain/format';
import type { RunsData } from '../hooks/useRunsData';
import { taskChart, type TaskChart, type TaskPoint } from '../model/taskDurations';
import { CopyButton } from '../components/CopyButton';
import { TaskLog } from '../components/TaskLog';
import './attention.css';
import './taskDurations.css';

/** Seven colour-blind-checked hues; tasks 8-14 repeat them dashed, 15-21 dotted, then the styles repeat. */
const HUES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
const DASHES = [undefined, '6 4', '2 3'];
const hue = (i: number) => HUES[i % HUES.length] ?? '#257de0';
const dash = (i: number) => DASHES[Math.floor(i / HUES.length) % DASHES.length];

const DAY_MS = 864e5;
/** Databricks removes run output after this many days. */
const LOG_DAYS = 60;
const RANGES = [{ days: 14, label: '14d' }, { days: 30, label: '30d' }, { days: 0, label: 'All' }] as const;
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 43200, 86400];

const PLOT_H = 430;
const LEFT = 64;
const PAD = 8;
/** Queue strip under the plot: where its bars stand, below PLOT_H, and how tall the longest is. */
const QUEUE_BASE = 100;
const QUEUE_H = 56;

const tickLabel = (sec: number) => (sec ? dur(sec).replace(/ 00[ms]$/, '') : '0');

/** The name with a line-break opportunity after each separator, so a long snake_case name wraps between its words. */
function wrappable(name: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const part of name.split(/(?<=[_.\-/])/)) {
    if (at) out.push(<wbr key={at} />);
    out.push(part);
    at += part.length;
  }
  return out;
}

interface Selection { runId: number; task: string }
interface Tip { x: number; y: number; text: string }

/** The task index and run id carried by the point under the pointer. */
function pointAt(e: MouseEvent): { task: number; runId: number } | null {
  const el = e.target instanceof Element ? e.target.closest<SVGElement>('[data-run]') : null;
  return el ? { task: Number(el.dataset.task), runId: Number(el.dataset.run) } : null;
}

function Chart({ chart, colour, focus, fit, selected, onPick }: {
  chart: TaskChart;
  /** Task key to its colour slot, the same in every range. */
  colour: Map<string, number>;
  focus: string | null;
  fit: boolean;
  selected: Selection | null;
  onPick: (s: Selection) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [tip, setTip] = useState<Tip | null>(null);
  const clip = useId();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth || 800);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const { runs, tasks } = chart;
  const n = runs.length;
  const x = (i: number) => (n === 1 ? (LEFT + width) / 2 : LEFT + PAD + (i * (width - LEFT - 2 * PAD)) / (n - 1));
  const shownMax = tasks.reduce((max, t) => {
    if (fit && t.key !== focus) return max;
    for (const p of t.points.values()) max = Math.max(max, p.sec);
    return max;
  }, 1);
  const max = shownMax * 1.08;
  const y = (sec: number) => PLOT_H - (sec / max) * (PLOT_H - 20);
  const step = STEPS.find((s) => max / s <= 7) ?? Math.ceil(max / 7 / 86400) * 86400;
  const yTicks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const every = Math.max(1, Math.round(n / Math.max(2, Math.floor((width - LEFT) / 140))));
  const dense = n > 60;
  const labelled = runs.map((r, i) => ({ r, i })).filter(({ i }) => (n - 1 - i) % every === 0);
  // Several runs on one day would repeat its date, so then every label carries the time.
  const timed = new Set(labelled.map(({ r }) => dayLabel(r.startTime).full)).size < labelled.length;
  // The highlighted task is drawn last, on top.
  const order = [...tasks].sort((a, b) => Number(a.key === focus) - Number(b.key === focus));
  // The queue strip: only when a shown run has a figure.
  const strip = runs.some((r) => r.queuedSec !== undefined);
  const queueMax = runs.reduce((m, r) => Math.max(m, r.queuedSec ?? 0), 1);
  const queueTop = STEPS.find((s) => s >= queueMax) ?? Math.ceil(queueMax / 86400) * 86400;
  const queueY = (sec: number) => PLOT_H + QUEUE_BASE - (sec / queueTop) * QUEUE_H;
  const barW = Math.max(2, Math.min(10, (width - LEFT) / Math.max(1, n) - 2));
  const labelY = PLOT_H + (strip ? QUEUE_BASE + 22 : 22);

  const onMove = (e: MouseEvent) => {
    const bar = e.target instanceof Element ? e.target.closest<SVGElement>('[data-queue]') : null;
    const waited = bar ? runs.find((r) => r.id === Number(bar.dataset.queue)) : undefined;
    if (waited?.queuedSec) {
      setTip({ x: Math.min(e.clientX + 12, window.innerWidth - 360), y: e.clientY + 14, text: `${fmtStart(waited.startTime)} · queued ${dur(waited.queuedSec)}` });
      return;
    }
    const at = pointAt(e);
    const task = at && tasks[at.task];
    const run = at && runs.find((r) => r.id === at.runId);
    const point = task && run ? task.points.get(run.id) : undefined;
    if (!task || !run || !point) {
      setTip(null);
      return;
    }
    setTip({
      x: Math.min(e.clientX + 12, window.innerWidth - 360),
      y: e.clientY + 14,
      text: `${fmtStart(run.startTime)} · ${task.key} · ${dur(point.sec)}${point.failed ? ' · failed' : ''} · click for log`,
    });
  };
  const onClick = (e: MouseEvent) => {
    const at = pointAt(e);
    const task = at && tasks[at.task];
    if (at && task) onPick({ runId: at.runId, task: task.key });
  };

  return (
    <div className="td-plot" ref={box}>
      <svg width={width} height={labelY + 8} role="img" aria-label="Task durations by run" onMouseMove={onMove} onMouseLeave={() => setTip(null)} onClick={onClick}>
        <defs>
          <clipPath id={clip}><rect x={LEFT} y={0} width={Math.max(0, width - LEFT)} height={PLOT_H + 6} /></clipPath>
        </defs>
        {yTicks.map((v) => (
          <g key={v}>
            <line className="td-grid" x1={LEFT} x2={width} y1={y(v)} y2={y(v)} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{tickLabel(v)}</text>
          </g>
        ))}
        {labelled.map(({ r, i }) => (
          <text key={r.id} x={Math.min(x(i), width - (timed ? 38 : 22))} y={labelY} textAnchor="middle">{timed ? fmtStart(r.startTime) : dayLabel(r.startTime).full}</text>
        ))}
        {strip && (
          <g>
            <text className="td-queue-t" x={LEFT} y={PLOT_H + 30}>Queued before the run</text>
            {[0, queueTop].map((v) => (
              <g key={v}>
                <line className="td-grid" x1={LEFT} x2={width} y1={queueY(v)} y2={queueY(v)} />
                <text x={LEFT - 8} y={queueY(v) + 4} textAnchor="end">{tickLabel(v)}</text>
              </g>
            ))}
            {runs.map((r, i) => (r.queuedSec ? (
              <g key={r.id} data-queue={r.id}>
                <rect className="td-queue" x={x(i) - barW / 2} y={Math.min(queueY(r.queuedSec), queueY(0) - 2)} width={barW} height={Math.max(2, queueY(0) - queueY(r.queuedSec))} rx={2} />
                <rect className="td-hit" x={x(i) - Math.max(barW, 8) / 2} y={queueY(queueTop)} width={Math.max(barW, 8)} height={QUEUE_H} />
              </g>
            ) : null))}
          </g>
        )}
        {order.map((task) => {
          const index = tasks.indexOf(task);
          const slot = colour.get(task.key) ?? index;
          const on = task.key === focus;
          const points: { run: Run; point: TaskPoint; cx: number; cy: number }[] = [];
          runs.forEach((run, i) => {
            const point = task.points.get(run.id);
            if (point) points.push({ run, point, cx: x(i), cy: y(point.sec) });
          });
          return (
            <g key={task.key} clipPath={`url(#${clip})`} opacity={focus === null || on ? 1 : 0.15}>
              <path
                d={points.map((p, i) => `${i ? 'L' : 'M'}${p.cx} ${p.cy}`).join('')}
                fill="none" stroke={hue(slot)} strokeWidth={on ? 2.4 : 1.6} strokeDasharray={dash(slot)}
              />
              {points.map(({ run, point, cx, cy }) => (
                <g key={run.id} className="td-pt" data-task={index} data-run={run.id}>
                  {selected?.runId === run.id && selected.task === task.key && <circle className="td-sel" cx={cx} cy={cy} r={8} />}
                  {point.failed
                    ? <path className="td-x" d={`M${cx - 4} ${cy - 4}l8 8M${cx + 4} ${cy - 4}l-8 8`} />
                    : <circle cx={cx} cy={cy} r={dense ? 2.8 : 4} fill={hue(slot)} />}
                  <circle className="td-hit" cx={cx} cy={cy} r={7} />
                </g>
              ))}
            </g>
          );
        })}
      </svg>
      {tip && <div className="td-tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  );
}

function View({ data, name, backLabel, onBack }: { data: RunsResponse; name: string; backLabel: string; onBack: () => void }) {
  const [days, setDays] = useState<number>(0);
  const [scale, setScale] = useState<'all' | 'one'>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const mock = data.source === 'mock';
  const jobRuns = useMemo(() => data.runs.filter((r) => r.name === name), [data.runs, name]);
  const full = useMemo(() => taskChart(jobRuns, mock), [jobRuns, mock]);
  const chart = useMemo(
    () => (days ? taskChart(jobRuns.filter((r) => r.startTime >= data.asOf - days * DAY_MS), mock) : full),
    [jobRuns, mock, days, data.asOf, full],
  );
  const colour = useMemo(() => new Map(full.tasks.map((t, i) => [t.key, i])), [full]);
  const focus = picked !== null && chart.tasks.some((t) => t.key === picked) ? picked : null;
  const run = selected ? chart.runs.find((r) => r.id === selected.runId) : undefined;
  const point = selected && run ? chart.tasks.find((t) => t.key === selected.task)?.points.get(run.id) : undefined;
  const open = !!point;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const coverage = [
    `${chart.tasks.length} ${chart.tasks.length === 1 ? 'task' : 'tasks'} · ${chart.runs.length} ${chart.runs.length === 1 ? 'run' : 'runs'}`,
    chart.total > chart.runs.length ? `newest ${chart.runs.length} of ${chart.total}` : '',
    data.history?.capped ? 'history capped' : '',
    chart.noDetail ? `${chart.noDetail} runs without task detail` : '',
    jobRuns.some((r) => r.ntasks >= 100) ? 'only the first 100 tasks may be listed' : '',
  ].filter(Boolean).join(' · ');
  const age = run ? Math.floor((data.asOf - run.startTime) / DAY_MS) : 0;

  return (
    <div className="td" data-testid="task-durations">
      <header className="td-head">
        <button type="button" className="td-back" onClick={onBack}>← {backLabel}</button>
        <h2>{name}<CopyButton value={name} label="job name" /></h2>
        <span className="td-sum">{coverage}</span>
        <div className="td-right">
          <div className="td-seg" title="What the time axis fits (this task: while one is highlighted)">
            <button type="button" className={scale === 'all' ? 'on' : ''} aria-pressed={scale === 'all'} onClick={() => setScale('all')}>Scale: all tasks</button>
            <button type="button" className={scale === 'one' ? 'on' : ''} aria-pressed={scale === 'one'} onClick={() => setScale('one')}>this task</button>
          </div>
          <div className="td-seg">
            {RANGES.map((r) => (
              <button key={r.label} type="button" className={days === r.days ? 'on' : ''} aria-pressed={days === r.days} onClick={() => { setDays(r.days); setSelected(null); }}>{r.label}</button>
            ))}
          </div>
        </div>
      </header>
      {!chart.runs.length ? (
        <p className="att-status">No task durations to show for this job.</p>
      ) : (
        <div className="td-body">
          <div className="td-main">
            <ul className="td-tasks">
              {chart.tasks.map((t, i) => {
                const slot = colour.get(t.key) ?? i;
                return (
                  <li key={t.key}>
                    <button type="button" className={focus === t.key ? 'on' : ''} aria-pressed={focus === t.key} title={t.key} onClick={() => setPicked(focus === t.key ? null : t.key)}>
                      <svg width="16" height="8" aria-hidden="true"><line x1="0" x2="16" y1="4" y2="4" stroke={hue(slot)} strokeWidth="4" strokeDasharray={dash(slot)} /></svg>
                      <span className="td-name">{wrappable(t.key)}</span>
                      <span className="td-typ">typical {dur(t.medianSec)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Chart chart={chart} colour={colour} focus={focus} fit={scale === 'one' && focus !== null} selected={selected} onPick={setSelected} />
          </div>
          {selected && run && point && (
            <aside className="td-side" aria-label={`Log of ${selected.task}`}>
              <div className="td-ph">
                <b>{selected.task}</b>
                <span>{fmtStart(run.startTime)} · {dur(point.sec)} · {point.failed ? 'failed' : 'succeeded'} · run {run.runId}<CopyButton value={run.runId} label="run ID" /></span>
                <button type="button" className="td-x-btn" title="Close" aria-label="Close" onClick={() => setSelected(null)}>✕</button>
              </div>
              <TaskLog
                key={`${run.id}/${selected.task}`}
                runId={run.id}
                task={selected.task}
                hint={point.hint}
                failed={point.failed}
                nonce={0}
                url={run.url}
                unavailable={age > LOG_DAYS ? `No log: Databricks keeps run output for ${LOG_DAYS} days, and this run is ${age} days old.` : undefined}
              />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

/** One job's (or pipeline's) task durations, run after run, over the runs already loaded; a point opens that run's task log. */
export function TaskDurationsPage({ data: { runs, single }, name, backLabel, onBack }: {
  data: RunsData; name: string; backLabel: string; onBack: () => void;
}) {
  if (runs.state === 'loading') return <p className="att-status">Loading runs…</p>;
  if (runs.state === 'error') {
    return (
      <p className="att-status">
        <span>{runs.message}</span>
        <button type="button" onClick={runs.retry}>Retry</button>
      </p>
    );
  }
  return <View data={single?.data ?? runs.data} name={name} backLabel={backLabel} onBack={onBack} />;
}
