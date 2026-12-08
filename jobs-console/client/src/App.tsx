import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Shell, type Tab } from './components/Shell';
import { useDataMode } from './hooks/useDataMode';
import { useRunsData } from './hooks/useRunsData';
import { AttentionPage, type RunsFocus } from './pages/AttentionPage';
import { ComparePage } from './pages/ComparePage';
import { JobsPage } from './pages/JobsPage';
import { TabActiveContext } from './hooks/useTabActive';
import { TaskDurationsContext } from './hooks/useTaskDurationsLink';
import { TaskDurationsPage } from './pages/TaskDurationsPage';
import { currentEnv, envUrl, pageQuery } from './lib/env';
import type { DataMode } from '../../shared/domain/types';
// The Runs list's status line (.att-status), reused for /api/mode failing.
import './pages/attention.css';

/**
 * Makes the URL's env the one /api/mode describes: set (or corrected) when there is a switch, dropped when there isn't (E6).
 * Runs before any page mounts, so every data request carries the right env. A no-op once they agree.
 */
function syncEnvInUrl(mode: DataMode) {
  const search = window.location.search;
  const want = mode.envs ? mode.env : undefined;
  if (currentEnv(search) === want) return;
  const q = pageQuery(Object.fromEntries(new URLSearchParams(search)), want ? envUrl(want) : '');
  window.history.replaceState(null, '', q === '?' ? window.location.pathname : q);
}

export default function App() {
  const modeState = useDataMode();
  // Until the env is known nothing that fetches is mounted, so no request goes out without it.
  if (modeState.state === 'loading') return <Shell />;
  if (modeState.state === 'error') {
    return (
      <Shell>
        <p className="att-status">
          <span>{modeState.message}</span>
          <button type="button" onClick={modeState.retry}>Retry</button>
        </p>
      </Shell>
    );
  }
  const { mode } = modeState;
  syncEnvInUrl(mode);
  if (new URLSearchParams(window.location.search).has('compare')) {
    return (
      <Shell mode={mode}>
        <ComparePage env={mode.env} />
      </Shell>
    );
  }
  return <Tabbed key={mode.env ?? ''} mode={mode} />;
}

const tabInUrl = (): Tab => (new URLSearchParams(window.location.search).get('tab') === 'jobs' ? 'jobs' : 'runs');
/** The job whose task durations view the URL asks for (`?tasks=<name>`). */
const tasksInUrl = (): string | null => new URLSearchParams(window.location.search).get('tasks');

function Tabbed({ mode }: { mode: DataMode }) {
  const [tab, setTabState] = useState<Tab>(tabInUrl);
  const [tasks, setTasks] = useState<string | null>(tasksInUrl);
  const setTab = (t: Tab) => {
    setTabState(t);
    setTasks(null);
    window.history.replaceState(null, '', pageQuery({ tab: t }));
  };
  // The tab pages stay mounted under the task durations view; their scroll position is put back on return.
  const scrollY = useRef(0);
  const openTasks = (name: string) => {
    scrollY.current = window.scrollY;
    window.history.pushState({ tasks: true }, '', pageQuery({ tab, tasks: name }));
    setTasks(name);
  };
  const closeTasks = () => {
    // Opened from a link: go back to the entry before it. Opened from the URL itself: there is none to go back to.
    if ((window.history.state as { tasks?: boolean } | null)?.tasks) window.history.back();
    else setTab(tab);
  };
  useEffect(() => {
    const onPop = () => {
      setTabState(tabInUrl());
      setTasks(tasksInUrl());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const viewing = tasks !== null;
  const wasViewing = useRef(viewing);
  useLayoutEffect(() => {
    if (wasViewing.current === viewing) return;
    wasViewing.current = viewing;
    window.scrollTo(0, viewing ? 0 : scrollY.current);
  }, [viewing]);
  const shown = (t: Tab) => !viewing && tab === t;
  const data = useRunsData();
  const [focus, setFocus] = useState<RunsFocus>();
  // Where history came from is what the latest list says (finding 1); /api/mode's probe answer only until it arrives.
  const shellMode = data.runs.state === 'ready' ? { ...mode, history: data.runs.data.history } : mode;
  return (
    <Shell mode={shellMode} tab={tab} onTab={setTab}>
      <TaskDurationsContext.Provider value={openTasks}>
        <div hidden={!shown('jobs')}>
          <TabActiveContext.Provider value={shown('jobs')}>
            <JobsPage
              data={data}
              active={shown('jobs')}
              onSeeRuns={(name) => { setFocus({ seq: Date.now(), query: name }); setTab('runs'); }}
              onOpenRun={(runId) => { setFocus({ seq: Date.now(), runId }); setTab('runs'); }}
            />
          </TabActiveContext.Provider>
        </div>
        <div hidden={!shown('runs')}>
          {/* Runs listeners (drawer Esc / outside click, the l/c/t keys) stay quiet while this tab is hidden. */}
          <TabActiveContext.Provider value={shown('runs')}>
            <AttentionPage key={focus?.seq ?? 0} data={data} focus={focus} />
          </TabActiveContext.Provider>
        </div>
        {tasks !== null && <TaskDurationsPage key={tasks} data={data} name={tasks} backLabel={tab === 'jobs' ? 'Jobs & ETL' : 'Runs'} onBack={closeTasks} />}
      </TaskDurationsContext.Provider>
    </Shell>
  );
}
