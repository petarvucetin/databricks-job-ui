import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { hasAnsi, parseAnsi, stripAnsi, type AnsiSegment, type AnsiStyle } from '../../../shared/domain/ansi';
import { useTaskLog } from '../hooks/useTaskLog';
import { CopyButton } from './CopyButton';
import './drawer.css';

function LogLine({ line }: { line: string }) {
  const cls = /ERROR|Traceback|Exception|failed:/.test(line) ? 'err' : /WARN/.test(line) ? 'warn' : /complete|done$/.test(line) ? 'ok' : '';
  const m = /^(\d\d:\d\d:\d\d) (.*)$/.exec(line);
  const rest = m ? (m[2] ?? '') : line;
  const body = (
    <>
      {m && <><span className="ts">{m[1]}</span> </>}
      {rest.split(/(\[[A-Za-z_]+\])/).map((part, i) => (i % 2 ? <span key={i} className="tag">{part}</span> : part))}
    </>
  );
  return cls ? <span className={cls}>{body}</span> : body;
}

/** One log line written with ANSI colours (e.g. an IPython traceback from Databricks), in the terminal's own colours. */
function AnsiLine({ segments }: { segments: AnsiSegment[] }) {
  return (
    <>
      {segments.map((s, i) => {
        const style: CSSProperties = {};
        if (s.fg) style.color = s.fg;
        if (s.bg) style.background = s.bg;
        if (s.bold) style.fontWeight = 600;
        if (s.italic) style.fontStyle = 'italic';
        if (s.underline) style.textDecoration = 'underline';
        return Object.keys(style).length ? <span key={i} style={style}>{s.text}</span> : s.text;
      })}
    </>
  );
}

/** Log lines, CRs dropped; lines with ANSI escapes parsed into styled segments, carrying style across lines like a terminal. */
function logLines(text: string): { plain: string; segments?: AnsiSegment[] }[] {
  let carry: AnsiStyle = {};
  return text.split('\n').map((raw) => {
    const line = raw.replace(/\r/g, '');
    if (!hasAnsi(line) && !Object.keys(carry).length) return { plain: line };
    const { segments, end } = parseAnsi(line, carry);
    carry = end;
    return { plain: stripAnsi(line), segments };
  });
}

/**
 * One task's log in a run, scrolled to the end when the task failed. Styled by drawer.css, inside the run drawer and the
 * task durations panel. `unavailable` replaces the body when the log can't be loaded.
 */
export function TaskLog({ runId, task, hint, failed, nonce, url, unavailable }: {
  runId: number; task: string; hint?: string; failed: boolean; nonce: number; url?: string; unavailable?: string;
}) {
  const log = useTaskLog(runId, task, hint, nonce);
  const ref = useRef<HTMLDivElement>(null);
  const text = log.state === 'ready' ? log.text : '';
  const lines = useMemo(() => (text ? logLines(text) : []), [text]);
  useLayoutEffect(() => {
    if (failed && log.state === 'ready' && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [failed, log.state]);
  return (
    <>
      <div className="logh">
        <b>Log</b>
        <span>{log.state === 'loading' ? 'loading' : log.state === 'error' ? 'not available' : `${lines.length} lines${failed ? ', ends at the error' : ''}`}</span>
        {text && <CopyButton value={stripAnsi(text.replace(/\r/g, ''))} label="log" />}
        {url && <a className="r" href={url} target="_blank" rel="noopener noreferrer" title="Open this run in Databricks for the full output and driver logs">open full log ↗</a>}
      </div>
      <div className="log" ref={ref}>
        {log.state === 'error' ? (unavailable ?? 'log not available') : lines.map((l, i) => <div key={i}>{l.segments ? <AnsiLine segments={l.segments} /> : <LogLine line={l.plain} />}</div>)}
      </div>
    </>
  );
}
