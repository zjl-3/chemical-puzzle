/**
 * GameController —— 单局游戏会话（棋盘 + 库存 + 反应引擎 + 关卡目标 的编排层）。
 * 纯逻辑、可单元测试：不依赖 Phaser、DOM 与 LocalStorage。
 */
import { cloneGrid, createBoard, findMatches, hasValidMove, inBounds, isAdjacent, resolveCascades, scoreCascadeStep, shuffleBoard, swapCells, type CascadeStep, type Grid, type Pos, type Rng } from '../board';
import type { ChemistryEngine, Feasibility, ReactionEvent, RunContext } from '../chemistry/engine';
import { Pool } from '../chemistry/stock';
import type { ConditionId } from '../chemistry/types';
import { createCounters, evaluateGoal, type GoalProgress, type RunCounters } from '../goals';
import type { Inventory } from '../inventory';
import type { LevelDef } from '../../data/levels';

export const CHAIN_BONUS_PER_LINK = 150;

export type GameOutcome = 'playing' | 'cleared' | 'failed';

export interface MoveResult {
  valid: boolean;
  swapped: { a: Pos; b: Pos } | null;
  steps: CascadeStep[];
  reactions: ReactionEvent[];
  chainLinks: number;
  chainBonus: number;
  scoreGained: number;
  collected: Record<string, number>;
  reshuffled: boolean;
  finalGrid: Grid;
  movesLeft: number;
  outcome: GameOutcome;
}

export interface LabRunResult {
  ok: boolean;
  reactionId: string;
  events: ReactionEvent[];
  feasibility: Feasibility;
  chainLinks: number;
  chainBonus: number;
  scoreGained: number;
  outcome: GameOutcome;
  error?: string;
}

export interface StarStatus {
  main: boolean;
  twoStar: boolean;
  extra: boolean;
  stars: number;
}

export interface ControllerOptions {
  rng?: Rng;
  grid?: Grid;
}

export class GameController {
  readonly level: LevelDef;
  readonly engine: ChemistryEngine;
  readonly inventory: Inventory;
  readonly counters: RunCounters;
  grid: Grid;
  score = 0;
  movesLeft: number;
  outcome: GameOutcome = 'playing';
  stars = 0;

  private readonly rng: Rng;
  private readonly elements: string[];

  constructor(level: LevelDef, inventory: Inventory, engine: ChemistryEngine, options: ControllerOptions = {}) {
    this.level = level;
    this.inventory = inventory;
    this.engine = engine;
    this.elements = [...level.elements];
    this.rng = options.rng ?? Math.random;
    this.movesLeft = level.moves;
    this.counters = createCounters(this.movesLeft);
    this.grid = options.grid ? cloneGrid(options.grid) : createBoard(this.rng, this.elements);
  }

  /** 棋盘自动反应上下文：关卡允许的反应 + 关卡环境条件 + 已拥有的催化剂 */
  getBoardContext(): RunContext {
    const catalysts: Record<string, number> = {};
    const fe = this.inventory.count('Fe');
    if (fe > 0) catalysts.Fe = fe;
    return {
      trigger: 'board',
      allowed: [...this.level.allowedReactions],
      ambient: [...this.level.ambientConditions],
      catalysts
    };
  }

  /** 同时把产物与剩余反应物还给库存后的计数辅助 */
  private registerProduced(events: ReactionEvent[]): void {
    for (const ev of events) {
      for (const [species, qty] of Object.entries(ev.produced)) {
        this.counters.produced[species] = (this.counters.produced[species] ?? 0) + qty;
      }
    }
  }

  /**
   * 尝试交换相邻格子。无效交换（不相邻 / 不产生三连 / 对局已结束）不会消耗步数，棋盘保持不变。
   * 有效交换：交换 → 连续消除与下落补充 → 收集元素 → 棋盘自动反应 → 死局洗牌 → 目标判定。
   */
  trySwap(a: Pos, b: Pos): MoveResult {
    const rejected = (): MoveResult => ({
      valid: false,
      swapped: null,
      steps: [],
      reactions: [],
      chainLinks: 0,
      chainBonus: 0,
      scoreGained: 0,
      collected: {},
      reshuffled: false,
      finalGrid: cloneGrid(this.grid),
      movesLeft: this.movesLeft,
      outcome: this.outcome
    });

    if (this.outcome !== 'playing') return rejected();
    if (!inBounds(this.grid, a) || !inBounds(this.grid, b) || !isAdjacent(a, b)) return rejected();

    swapCells(this.grid, a, b);
    if (findMatches(this.grid).cells.length === 0) {
      swapCells(this.grid, a, b);
      return rejected();
    }

    // 1) 三消与级联
    const { steps, finalGrid } = resolveCascades(this.grid, this.rng, this.elements);
    this.grid = finalGrid;

    // 2) 元素资源入库（按实际消除数量）+ 本关收集计数
    const collected: Record<string, number> = {};
    for (const step of steps) {
      for (const tile of step.cleared) {
        collected[tile.symbol] = (collected[tile.symbol] ?? 0) + 1;
      }
    }
    for (const [symbol, qty] of Object.entries(collected)) {
      this.inventory.add(symbol, qty);
      this.counters.atoms[symbol] = (this.counters.atoms[symbol] ?? 0) + qty;
    }

    // 3) 得分（含连击倍率）
    let scoreGained = 0;
    steps.forEach((step, index) => {
      scoreGained += scoreCascadeStep(step, index);
    });

    // 4) 棋盘自动反应（数据驱动，条件/催化剂/允许列表由引擎校验）
    const reactions = this.engine.runAutoChain(this.inventory, this.getBoardContext());
    this.registerProduced(reactions);
    let chainLinks = 0;
    for (const ev of reactions) {
      if (ev.chained) chainLinks += 1;
      scoreGained += this.engine.getReaction(ev.reactionId)?.baseScore ?? 0;
    }
    const chainBonus = chainLinks * CHAIN_BONUS_PER_LINK;
    scoreGained += chainBonus;
    if (chainLinks > 0) this.counters.chains += 1;

    // 5) 消耗一步并更新得分
    this.movesLeft -= 1;
    this.counters.movesLeft = this.movesLeft;
    this.score += scoreGained;

    // 6) 死局检测与自动洗牌
    let reshuffled = false;
    if (!hasValidMove(this.grid)) {
      this.grid = shuffleBoard(this.grid, this.rng, this.elements);
      reshuffled = true;
    }

    // 7) 目标判定
    this.updateOutcome();

    return {
      valid: true,
      swapped: { a, b },
      steps,
      reactions,
      chainLinks,
      chainBonus,
      scoreGained,
      collected,
      reshuffled,
      finalGrid: cloneGrid(this.grid),
      movesLeft: this.movesLeft,
      outcome: this.outcome
    };
  }

  /**
   * 实验台反应：把选中的反应物从库存移入反应容器 → 引擎验证并执行 → 连锁检查 → 容器内剩余物（含产物）还回库存。
   * 反应不成立时不会消耗任何反应物。
   */
  runLabReaction(
    reactionId: string,
    selection: Record<string, number>,
    toggles: ConditionId[],
    useCatalyst: boolean
  ): LabRunResult {
    const ambient = Array.from(new Set<ConditionId>([...this.level.ambientConditions, ...toggles]));
    const ctx: RunContext = {
      trigger: 'lab',
      allowed: [...this.level.allowedReactions],
      ambient,
      catalysts: useCatalyst && this.inventory.count('Fe') > 0 ? { Fe: this.inventory.count('Fe') } : {}
    };

    const fail = (feasibility: Feasibility, error?: string): LabRunResult => ({
      ok: false,
      reactionId,
      events: [],
      feasibility,
      chainLinks: 0,
      chainBonus: 0,
      scoreGained: 0,
      outcome: this.outcome,
      error
    });

    if (this.outcome !== 'playing') {
      return fail(this.engine.evaluate(reactionId, new Pool(), ctx), '本关实验已经结束');
    }

    const clean: Record<string, number> = {};
    for (const [id, qty] of Object.entries(selection)) {
      if (Number.isInteger(qty) && qty > 0) clean[id] = qty;
    }
    if (Object.keys(clean).length === 0) {
      return fail(this.engine.evaluate(reactionId, new Pool(), ctx), '请先选择反应物');
    }
    for (const [id, qty] of Object.entries(clean)) {
      if (this.inventory.count(id) < qty) {
        return fail(this.engine.evaluate(reactionId, new Pool(), ctx), '库存不足，无法放入反应物槽');
      }
    }

    // 移入反应容器
    const pool = new Pool();
    for (const [id, qty] of Object.entries(clean)) {
      if (!this.inventory.remove(id, qty)) {
        // 回滚已移入的部分（理论上不会发生）
        for (const [backId, backQty] of pool.entries()) this.inventory.add(backId, backQty);
        pool.clear();
        return fail(this.engine.evaluate(reactionId, new Pool(), ctx), '库存不足，无法放入反应物槽');
      }
      pool.add(id, qty);
    }

    // 引擎验证与执行（含连锁）
    const outcome = this.engine.runLabReaction(reactionId, pool, ctx);
    // 容器中剩余的反应物与生成的产物全部回到库存
    for (const [id, qty] of pool.entries()) this.inventory.add(id, qty);
    pool.clear();

    if (!outcome.ok) return fail(outcome.feasibility);

    const events = outcome.events;
    this.registerProduced(events);
    let chainLinks = 0;
    let base = 0;
    for (const ev of events) {
      if (ev.chained) chainLinks += 1;
      base += this.engine.getReaction(ev.reactionId)?.baseScore ?? 0;
    }
    const chainBonus = chainLinks * CHAIN_BONUS_PER_LINK;
    const scoreGained = base + chainBonus;
    this.score += scoreGained;
    this.counters.labRuns += 1;
    if (chainLinks > 0) this.counters.chains += 1;
    this.updateOutcome();

    return {
      ok: true,
      reactionId,
      events,
      feasibility: outcome.feasibility,
      chainLinks,
      chainBonus,
      scoreGained,
      outcome: this.outcome
    };
  }

  getGoalProgress(): GoalProgress[] {
    return this.level.goals.map((goal) => evaluateGoal(this.counters, goal, this.engine));
  }

  getExtraProgress(): GoalProgress {
    return evaluateGoal(this.counters, this.level.extraChallenge.goal, this.engine);
  }

  /** 三星评价：1★ 完成全部实验目标；2★ 通关时剩余步数 ≥ 阈值；3★ 在 2★ 基础上完成额外挑战 */
  getStarStatus(): StarStatus {
    const main = this.getGoalProgress().every((g) => g.done);
    const twoStar = main && this.movesLeft >= this.level.twoStarMovesLeft;
    const extra = evaluateGoal(this.counters, this.level.extraChallenge.goal, this.engine).done;
    const stars = main ? 1 + (twoStar ? 1 : 0) + (twoStar && extra ? 1 : 0) : 0;
    return { main, twoStar, extra, stars };
  }

  private updateOutcome(): void {
    if (this.outcome !== 'playing') return;
    const status = this.getStarStatus();
    if (status.main) {
      this.outcome = 'cleared';
      this.stars = status.stars;
      return;
    }
    if (this.movesLeft <= 0) {
      this.outcome = 'failed';
      this.stars = 0;
    }
  }
}
