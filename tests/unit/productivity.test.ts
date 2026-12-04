import { describe, expect, it } from 'vitest';
import { calculateProjectProgress } from '@/services/collaborationService';
import { formatDeadlineLabel } from '@/lib/utils/dates';

describe('Project Progress & Date Calculations', () => {
  it('calculates completion percentage and overdue tasks accurately', () => {
    const past = new Date(Date.now() - 86_400_000);
    const future = new Date(Date.now() + 86_400_000);
    const result = calculateProjectProgress([
      { status: 'completed', dueDate: past },
      { status: 'in_progress', dueDate: past },
      { status: 'todo', dueDate: future },
      { status: 'completed', dueDate: future },
    ]);

    expect(result.total).toBe(4);
    expect(result.completed).toBe(2);
    expect(result.overdue).toBe(1);
    expect(result.percentage).toBe(50);
  });

  it('handles empty task lists without NaN', () => {
    expect(calculateProjectProgress([])).toEqual({
      total: 0,
      completed: 0,
      overdue: 0,
      percentage: 0,
    });
  });

  it('flags overdue deadlines', () => {
    const yesterday = new Date(Date.now() - 86_400_000);
    expect(formatDeadlineLabel(yesterday).isOverdue).toBe(true);
  });
});
