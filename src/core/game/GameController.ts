/**
 * GameController —— 单局游戏会话（棋盘 + 环境 + 连锁引擎 + 关卡目标 的编排层）。
 * 纯逻辑、可单元测试：不依赖 Phaser、DOM 与 LocalStorage。
 */
import {
  SIZE,
  cloneGrid,
  createBoard,
  createTile,
  findMatches,
  hasValidMatchMove,
  inBounds,
  isAdjacent,
  posKey,
  shuffleBoard,
  snapshotGrid,
  swapCells,
  type Rng
} from '../board';
import { ChemistryEngine } from '../chemistry/engine';
import { EnvironmentSystem } from '../environment';
import { ChainReactionSystem, type ChainConfig, type ChainOutcome, type ReactionRecord } from '../chain';
import { createCounters, evaluateGoal, type GoalProgress, type RunCounters } from '../goals';
import { createStatefulRng, randomSeed, type StatefulRng } from '../rng';
import { CONDUCTIVE_MIN, DEFAULT_TEMP, type BoardSnapshot, type Pos, type Tile, type TileGrid } from '../chemistry/types';
import type { LevelDef } from '../../data/levels';

export type GameOutcome = 'playing' | 'cleared' | 'failed';

export interface MoveStats {
  reactions: number;
  reactiveEvents: number;
  maxChain: number;
  combos: number;
  electricChains: number;
  electricCleared: number;
  nuclearFission: number;
  nuclearFusion: number;
  chainBonus: number;
}

export interface SwapPreview {
  valid: boolean;
  createsMatch: boolean;
  reactions: string[];
}

export interface MoveResult {
  valid: boolean;
  swapped: { a: Pos; b: Pos } | null;
  frames: ChainOutcome['frames'];
  finalGrid: BoardSnapshot;
  reactionRecords: ReactionRecord[];
  scoreGained: number;
  movesLeft: number;
  outcome: GameOutcome;
  reshuffled: boolean;
  stats: MoveStats;
  produced: Record<string, number>;
  cleared: Record<string, number>;
}

export interface StarStatus {
  main: boolean;
  twoStar: boolean;
  extra: boolean;
  stars: number;
}

export interface ControllerOptions {
  rng?: Rng;
  grid?: TileGrid;
  env?: EnvironmentSystem;
  /** 从存档快照恢复一局游戏（棋盘、环境、计数、随机数状态） */
  restore?: SessionSnapshot;
}

export interface SavedTile {
  species: string;
  charge: number;
}

/** 单局进行中的可序列化快照（用于刷新 / 关闭页面后继续同一局） */
export interface SessionSnapshot {
  levelId: number;
  grid: Array<Array<SavedTile | null>>;
  temp: number[][];
  movesLeft: number;
  score: number;
  outcome: GameOutcome;
  stars: number;
  counters: RunCounters;
  /** 逻辑随机数内部状态（仅默认随机源时存在） */
  rngState?: number;
  savedAt: number;
}

function cloneCounters(counters: RunCounters): RunCounters {
  return {
    ...counters,
    produced: { ...counters.produced },
    cleared: { ...counters.cleared },
    reactions: { ...counters.reactions }
  };
}

const EMPTY_STATS: MoveStats = {
  reactions: 0,
  reactiveEvents: 0,
  maxChain: 0,
  combos: 0,
  electricChains: 0,
  electricCleared: 0,
  nuclearFission: 0,
  nuclearFusion: 0,
  chainBonus: 0
};

export class GameController {
  readonly level: LevelDef;
  readonly engine: ChemistryEngine;
  readonly env: EnvironmentSystem;
  readonly counters: RunCounters;
  readonly rng: Rng;
  readonly chain: ChainReactionSystem;
  grid: TileGrid;
  score = 0;
  movesLeft: number;
  outcome: GameOutcome = 'playing';
  stars = 0;

  private readonly isMatchable = (species: string): boolean => this.engine.getSubstance(species)?.matchable ?? false;
  private readonly rngStateController: StatefulRng | null;

  constructor(level: LevelDef, engine: ChemistryEngine, options: ControllerOptions = {}) {
    this.level = level;
    this.engine = engine;
    if (options.rng) {
      this.rng = options.rng;
      this.rngStateController = null;
    } else {
      const stateful = createStatefulRng(options.restore?.rngState ?? randomSeed());
      this.rngStateController = stateful;
      this.rng = () => stateful.next();
    }

    const restore = options.restore;
    if (restore) {
      const size = restore.grid.length || SIZE;
      this.grid = restore.grid.map((row) => row.map((cell) => (cell ? createTile(cell.species, cell.charge) : null)));
      this.env = options.env ?? new EnvironmentSystem(size);
      this.env.temp = restore.temp.map((row) => row.slice());
      this.movesLeft = restore.movesLeft;
      this.score = restore.score;
      this.outcome = restore.outcome;
      this.stars = restore.stars;
      this.counters = cloneCounters(restore.counters);
      this.counters.movesLeft = this.movesLeft;
      this.chain = new ChainReactionSystem(this.engine, this.env);
      return;
    }

    this.movesLeft = level.moves;
    this.counters = createCounters(this.movesLeft);
    const size = options.grid ? options.grid.length : SIZE;
    this.env = options.env ?? new EnvironmentSystem(size);
    this.chain = new ChainReactionSystem(this.engine, this.env);
    this.grid = options.grid ? cloneGrid(options.grid) : this.buildInitialBoard();
  }

  /** 导出当前对局的可序列化快照（用于存档 / 刷新恢复） */
  serializeSession(): SessionSnapshot {
    return {
      levelId: this.level.id,
      grid: this.grid.map((row) =>
        row.map((cell) => (cell ? { species: cell.species, charge: cell.charge } : null))
      ),
      temp: this.env.snapshot(),
      movesLeft: this.movesLeft,
      score: this.score,
      outcome: this.outcome,
      stars: this.stars,
      counters: cloneCounters(this.counters),
      ...(this.rngStateController ? { rngState: this.rngStateController.getState() } : {}),
      savedAt: Date.now()
    };
  }

  /** 从快照恢复一局游戏 */
  static restore(level: LevelDef, engine: ChemistryEngine, snapshot: SessionSnapshot, options: ControllerOptions = {}): GameController {
    return new GameController(level, engine, { ...options, restore: snapshot });
  }

  get chainConfig(): ChainConfig {
    return {
      pool: this.level.pool,
      allowedReactions: this.level.allowedReactions,
      ambientConditions: this.level.ambientConditions
    };
  }

  get runContext(): { allowed: string[]; ambient: LevelDef['ambientConditions'] } {
    return { allowed: this.level.allowedReactions, ambient: this.level.ambientConditions };
  }

  getSnapshot(): BoardSnapshot {
    return snapshotGrid(this.grid);
  }

  // -------------------------------------------------------------------------
  // 棋盘初始化（随机棋盘 + 开局投放特殊道具）
  // -------------------------------------------------------------------------

  /**
   * 生成初始棋盘：避免初始三连、保证存在有效操作，并尽量保证「开局静态」——
   * 不出现一开局就已经满足条件的反应 / 道具激活，让玩家通过操作主动创造反应。
   */
  private buildInitialBoard(): TileGrid {
    const env20 = { tempAt: () => DEFAULT_TEMP };
    const ctx = this.runContext;
    const canPlace = (grid: TileGrid, r: number, c: number, species: string): boolean => {
      const prev = grid[r][c];
      grid[r][c] = { uid: -1, species, charge: 0 } as Tile;
      const ok = this.engine.findReadyHints(grid, env20, ctx).length === 0;
      grid[r][c] = prev;
      return ok;
    };
    let grid: TileGrid;
    try {
      grid = createBoard(this.rng, this.level.pool, this.isMatchable, SIZE, canPlace, 140);
    } catch {
      // 极少数物质池无法同时满足静态与有解：退回只保证无三连与有解
      grid = createBoard(this.rng, this.level.pool, this.isMatchable, SIZE);
    }

    const seeds = this.level.seeds ?? {};
    const allCells: Pos[] = [];
    for (let r = 0; r < SIZE; r += 1) for (let c = 0; c < SIZE; c += 1) allCells.push({ r, c });
    const seedAllowed = (gridRef: TileGrid, p: Pos, species: string): boolean => {
      const cell = gridRef[p.r][p.c];
      if (!cell || !this.isMatchable(cell.species)) return false;
      if (species === 'chargeseed') {
        // 电荷释放器不要与导体相邻，避免开局自动消耗
        for (const q of [
          { r: p.r - 1, c: p.c },
          { r: p.r + 1, c: p.c },
          { r: p.r, c: p.c - 1 },
          { r: p.r, c: p.c + 1 }
        ]) {
          const t = gridRef[q.r]?.[q.c];
          const sub = t ? this.engine.getSubstance(t.species) : undefined;
          if (sub && sub.conductivity >= CONDUCTIVE_MIN) return false;
        }
      }
      return canPlace(gridRef, p.r, p.c, species);
    };
    for (const [species, count] of Object.entries(seeds)) {
      let placed = 0;
      let guard = 0;
      while (placed < count && guard < 300) {
        guard += 1;
        const p = allCells[Math.min(allCells.length - 1, Math.floor(this.rng() * allCells.length))];
        if (!seedAllowed(grid, p, species)) continue;
        grid[p.r][p.c] = createTile(species);
        placed += 1;
      }
    }
    if (!hasValidMatchMove(grid, this.isMatchable)) {
      return shuffleBoard(grid, this.rng, this.level.pool, this.isMatchable);
    }
    return grid;
  }

  // -------------------------------------------------------------------------
  // 触发状态（用于交换有效性判定 / 死局检测）
  // -------------------------------------------------------------------------

  private triggerState(grid: TileGrid, env: EnvironmentSystem): { hasMatch: boolean; sig: string; hints: number } {
    const hasMatch = findMatches(grid, this.isMatchable).cells.length > 0;
    const hints = this.engine.findReadyHints(grid, env, this.runContext);
    const hintSig = hints
      .map((h) => `${h.reactionId}:${h.cells.map(posKey).sort().join(';')}`)
      .sort()
      .join('|');
    const propActive = env.hasActivatableProp(grid, this.engine);
    const electric = env.clone().spreadAndDischarge(cloneGrid(grid), this.engine).clusters.length > 0;
    const hotFusion = env.hottestFusionCell(grid) !== null;
    return {
      hasMatch,
      sig: `${hintSig}#${propActive ? 1 : 0}#${electric ? 1 : 0}#${hotFusion ? 1 : 0}`,
      hints: hints.length
    };
  }

  /** 仅对 clonable 棋盘使用：是否还有任何可操作触发（用于死局洗牌） */
  private hasAnyPlay(grid: TileGrid): boolean {
    if (hasValidMatchMove(grid, this.isMatchable)) return true;
    const state = this.triggerState(grid, this.env);
    if (state.hasMatch) return true;
    return state.hints > 0 || state.sig.split('#').slice(1).some((x) => x === '1');
  }

  // -------------------------------------------------------------------------
  // 交换与连锁结算
  // -------------------------------------------------------------------------

  trySwap(a: Pos, b: Pos): MoveResult {
    const rejected = (): MoveResult => ({
      valid: false,
      swapped: null,
      frames: [],
      finalGrid: snapshotGrid(this.grid),
      reactionRecords: [],
      scoreGained: 0,
      movesLeft: this.movesLeft,
      outcome: this.outcome,
      reshuffled: false,
      stats: { ...EMPTY_STATS },
      produced: {},
      cleared: {}
    });

    if (this.outcome !== 'playing') return rejected();
    if (!inBounds(this.grid, a) || !inBounds(this.grid, b) || !isAdjacent(a, b)) return rejected();
    if (!this.grid[a.r][a.c] || !this.grid[b.r][b.c]) return rejected();

    const before = this.triggerState(this.grid, this.env);
    swapCells(this.grid, a, b);
    const after = this.triggerState(this.grid, this.env);
    const valid = after.hasMatch || after.sig !== before.sig;
    if (!valid) {
      swapCells(this.grid, a, b);
      return rejected();
    }

    this.movesLeft -= 1;
    this.counters.movesLeft = this.movesLeft;

    const chainOutcome = this.chain.run(this.grid, this.chainConfig, this.rng, b);

    // 汇总计数
    for (const [id, qty] of Object.entries(chainOutcome.produced)) {
      this.counters.produced[id] = (this.counters.produced[id] ?? 0) + qty;
    }
    for (const [id, qty] of Object.entries(chainOutcome.cleared)) {
      this.counters.cleared[id] = (this.counters.cleared[id] ?? 0) + qty;
    }
    for (const rec of chainOutcome.reactionRecords) {
      this.counters.reactions[rec.reactionId] = (this.counters.reactions[rec.reactionId] ?? 0) + 1;
    }
    this.counters.reactionsTotal += chainOutcome.reactionRecords.length;
    this.counters.electricChains += chainOutcome.electricChains;
    this.counters.electricCleared += chainOutcome.electricCleared;
    this.counters.fissionCount += chainOutcome.nuclear.fission;
    this.counters.fusionCount += chainOutcome.nuclear.fusion;
    this.counters.nuclear += chainOutcome.nuclear.fission + chainOutcome.nuclear.fusion;
    this.counters.combos += chainOutcome.combos;
    this.counters.bestChain = Math.max(this.counters.bestChain, chainOutcome.maxChain);
    if (chainOutcome.maxChain > 1) this.counters.chains += 1;
    this.score += chainOutcome.score;

    // 死局检测与自动洗牌
    let reshuffled = false;
    if (!this.hasAnyPlay(this.grid)) {
      this.grid = shuffleBoard(this.grid, this.rng, this.level.pool, this.isMatchable);
      reshuffled = true;
    }

    this.updateOutcome();

    return {
      valid: true,
      swapped: { a, b },
      frames: chainOutcome.frames,
      finalGrid: snapshotGrid(this.grid),
      reactionRecords: chainOutcome.reactionRecords,
      scoreGained: chainOutcome.score,
      movesLeft: this.movesLeft,
      outcome: this.outcome,
      reshuffled,
      stats: {
        reactions: chainOutcome.reactionsTriggered,
        reactiveEvents: chainOutcome.reactiveEvents,
        maxChain: chainOutcome.maxChain,
        combos: chainOutcome.combos,
        electricChains: chainOutcome.electricChains,
        electricCleared: chainOutcome.electricCleared,
        nuclearFission: chainOutcome.nuclear.fission,
        nuclearFusion: chainOutcome.nuclear.fusion,
        chainBonus: chainOutcome.chainBonus
      },
      produced: chainOutcome.produced,
      cleared: chainOutcome.cleared
    };
  }

  /** 交换预览（不改变任何状态）：用于选中棋子后高亮可交换目标与将触发的反应 */
  previewSwap(a: Pos, b: Pos): SwapPreview {
    if (this.outcome !== 'playing') return { valid: false, createsMatch: false, reactions: [] };
    if (!inBounds(this.grid, a) || !inBounds(this.grid, b) || !isAdjacent(a, b)) {
      return { valid: false, createsMatch: false, reactions: [] };
    }
    const grid = cloneGrid(this.grid);
    const env = this.env.clone();
    const before = this.triggerState(grid, env);
    swapCells(grid, a, b);
    const after = this.triggerState(grid, env);
    const createsMatch = after.hasMatch;
    const valid = createsMatch || after.sig !== before.sig;
    const reactions = valid ? this.engine.findReadyHints(grid, env, this.runContext).map((h) => h.reactionId) : [];
    return { valid, createsMatch, reactions };
  }

  /** 当前棋盘上已经满足条件、可立即发生的反应提示 */
  getReadyHints(): Array<{ reactionId: string; cells: Pos[] }> {
    return this.engine.findReadyHints(this.grid, this.env, this.runContext);
  }

  // -------------------------------------------------------------------------
  // 目标与评价
  // -------------------------------------------------------------------------

  getGoalProgress(): GoalProgress[] {
    return this.level.goals.map((goal) => evaluateGoal(this.counters, goal, this.engine));
  }

  getExtraProgress(): GoalProgress {
    return evaluateGoal(this.counters, this.level.extraChallenge.goal, this.engine);
  }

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
