import { describe, expect, it } from 'vitest';

type TaskRow = { status: string };

function countTasksByCompletion(tasks: TaskRow[]) {
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const openTasks = tasks.filter((t) => t.status !== 'completed').length;
  return { totalTasks, completedTasks, openTasks };
}

describe('P0 I6 open-item counts (dashboard semantics)', () => {
  it('counts open as any status other than completed (open, in_progress)', () => {
    const tasks: TaskRow[] = [
      { status: 'open' },
      { status: 'in_progress' },
      { status: 'completed' },
    ];
    expect(countTasksByCompletion(tasks)).toEqual({
      totalTasks: 3,
      completedTasks: 1,
      openTasks: 2,
    });
  });

  it('handles empty project/list', () => {
    expect(countTasksByCompletion([])).toEqual({
      totalTasks: 0,
      completedTasks: 0,
      openTasks: 0,
    });
  });

  it('treats all completed as zero open', () => {
    const tasks: TaskRow[] = [{ status: 'completed' }, { status: 'completed' }];
    expect(countTasksByCompletion(tasks)).toEqual({
      totalTasks: 2,
      completedTasks: 2,
      openTasks: 0,
    });
  });
});
