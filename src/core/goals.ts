import type { Goal } from '../data/levels';
import type { ChemistryEngine } from './chemistry/engine';

/** 单关实验计数器（只统计“本关内”发生的事，不受历史库存影响） */
export interface RunCounters {
  atoms: Record<string, number>;
  produced: Record<string, number>;
  labRuns: number;
  /** 触发连锁反应（≥2 轮不同反应）的次数 */
  chains: number;
  /** 当前剩余步数（由控制器同步，供“通关时剩余步数”类目标使用） */
  movesLeft: number;
}

export function createCounters(movesLeft = 0): RunCounters {
  return { atoms: {}, produced: {}, labRuns: 0, chains: 0, movesLeft };
}

export interface GoalProgress {
  goal: Goal;
  current: number;
  target: number;
  done: boolean;
  label: string;
}

export function goalCurrent(counters: RunCounters, goal: Goal): number {
  switch (goal.type) {
    case 'collectAtom':
      return counters.atoms[goal.species ?? ''] ?? 0;
    case 'produce':
      return counters.produced[goal.species ?? ''] ?? 0;
    case 'labRuns':
      return counters.labRuns;
    case 'chains':
      return counters.chains;
    case 'movesLeft':
      return counters.movesLeft;
    default:
      return 0;
  }
}

export function describeGoal(goal: Goal, engine: ChemistryEngine): string {
  const count = goal.count;
  switch (goal.type) {
    case 'collectAtom':
      return `收集 ${count} 个 ${goal.species ?? '?'} 原子`;
    case 'produce': {
      const sub = engine.getSubstance(goal.species ?? '');
      return `生成 ${count} 个 ${sub?.displayFormula ?? goal.species ?? '?'}`;
    }
    case 'labRuns':
      return `在实验台完成 ${count} 次反应`;
    case 'chains':
      return `触发 ${count} 次连锁反应`;
    case 'movesLeft':
      return `通关时剩余步数 ≥ ${count}`;
    default:
      return '';
  }
}

export function evaluateGoal(counters: RunCounters, goal: Goal, engine: ChemistryEngine): GoalProgress {
  const target = goal.count;
  const raw = goalCurrent(counters, goal);
  return {
    goal,
    current: raw,
    target,
    done: raw >= target,
    label: describeGoal(goal, engine)
  };
}
