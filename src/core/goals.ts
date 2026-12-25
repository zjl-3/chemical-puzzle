/**
 * 关卡目标与单局计数器（LevelSystem 的判定部分，纯函数）。
 * 计数器只统计“本关内”发生的匹配、反应、电链、核反应等，不受历史数据影响。
 */
import type { ChemistryEngine } from './chemistry/engine';

export type GoalType = 'produce' | 'clear' | 'react' | 'chain' | 'electric' | 'nuclear' | 'movesLeft';

export interface Goal {
  type: GoalType;
  /** produce / clear 时为物质 id；react 时为可选的反应 id */
  species?: string;
  reactionId?: string;
  count: number;
}

export interface ExtraChallenge {
  description: string;
  goal: Goal;
}

export interface RunCounters {
  /** 本关通过成键 / 反应新生成的物质棋子数量 */
  produced: Record<string, number>;
  /** 本关被匹配 / 冲击 / 电链清除的物质棋子数量 */
  cleared: Record<string, number>;
  /** 各化学反应的触发次数 */
  reactions: Record<string, number>;
  reactionsTotal: number;
  chains: number;
  /** 单步内最多连续触发的反应 / 电链 / 核反应事件数 */
  bestChain: number;
  electricChains: number;
  electricCleared: number;
  nuclear: number;
  fissionCount: number;
  fusionCount: number;
  combos: number;
  movesLeft: number;
}

export function createCounters(movesLeft = 0): RunCounters {
  return {
    produced: {},
    cleared: {},
    reactions: {},
    reactionsTotal: 0,
    chains: 0,
    bestChain: 0,
    electricChains: 0,
    electricCleared: 0,
    nuclear: 0,
    fissionCount: 0,
    fusionCount: 0,
    combos: 0,
    movesLeft
  };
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
    case 'produce':
      return counters.produced[goal.species ?? ''] ?? 0;
    case 'clear':
      return counters.cleared[goal.species ?? ''] ?? 0;
    case 'react':
      return goal.reactionId ? counters.reactions[goal.reactionId] ?? 0 : counters.reactionsTotal;
    case 'chain':
      return counters.bestChain;
    case 'electric':
      return counters.electricChains;
    case 'nuclear':
      return counters.nuclear;
    case 'movesLeft':
      return counters.movesLeft;
    default:
      return 0;
  }
}

export function describeGoal(goal: Goal, engine: ChemistryEngine): string {
  const count = goal.count;
  switch (goal.type) {
    case 'produce': {
      const sub = engine.getSubstance(goal.species ?? '');
      return `生成 ${count} 个 ${sub?.displayFormula ?? goal.species ?? '?'}`;
    }
    case 'clear': {
      const sub = engine.getSubstance(goal.species ?? '');
      return `消除 ${count} 个 ${sub?.displayFormula ?? goal.species ?? '?'}`;
    }
    case 'react': {
      if (goal.reactionId) {
        const r = engine.getReaction(goal.reactionId);
        return `触发 ${count} 次「${r?.nameZh ?? goal.reactionId}」反应`;
      }
      return `触发 ${count} 次化学反应`;
    }
    case 'chain':
      return `单步连锁触发 ${count} 个连续反应`;
    case 'electric':
      return `形成 ${count} 次电链放电`;
    case 'nuclear':
      return `触发 ${count} 次核反应`;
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
