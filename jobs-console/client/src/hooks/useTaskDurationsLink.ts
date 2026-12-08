import { createContext, useContext } from 'react';

/** Opens a job's task durations view. Provided by the tabbed shell; without it (comparison page, tests) no link shows. */
export const TaskDurationsContext = createContext<((name: string) => void) | undefined>(undefined);

export const useTaskDurationsLink = () => useContext(TaskDurationsContext);
