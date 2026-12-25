/**
 * ChainReactionSystem —— 反应队列与连锁执行器。
 * 每次有效操作后反复结算直到棋盘稳定（有明确终止保证）：
 *   1. 匹配消除 / 原子成键（连击 combo）
 *   2. 待触发核反应 / 过热聚变核心
 *   3. 道具激活（电荷释放器 / 低温包）
 *   4. 电荷传播与电链放电
 *   5. 化学反应队列（按 priority 排序、单反应次数上限、总反应次数上限、总 tick 上限）
 * 每完成一次原子操作都输出：操作帧（含效果事件）+ 重力补充帧，供渲染层做快照差分动画。
 */
import {
  FUSION_TEMP,
  MAX_CHAIN_TICKS,
  MAX_REACTIVE_EVENTS,
  type ConditionId,
  type Pos,
  type TileGrid
} from './chemistry/types';
import type { ChemistryEngine } from './chemistry/engine';
import type { EnvironmentSystem } from './environment';
import { ReactionSystem } from './reaction';
import { resolveMatches } from './match';
import { collapseAndRefill, snapshotGrid, type Rng } from './board';
import type { BoardFrame, EffectEvent, FrameAction } from './effects';

export interface ChainConfig {
  pool: string[];
  allowedReactions: string[];
  ambientConditions: ConditionId[];
}

export interface ReactionRecord {
  reactionId: string;
  nameZh: string;
  equation: string;
  round: number;
  chained: boolean;
  consumed: Record<string, number>;
  produced: Record<string, number>;
  score: number;
}

export interface ChainOutcome {
  frames: BoardFrame[];
  reactionRecords: ReactionRecord[];
  produced: Record<string, number>;
  cleared: Record<string, number>;
  nuclear: { fission: number; fusion: number };
  electricChains: number;
  electricCleared: number;
  reactionsTriggered: number;
  reactiveEvents: number;
  maxChain: number;
  combos: number;
  chainBonus: number;
  score: number;
  hitTickLimit: boolean;
}

/** 连锁上限常量（同时导出供测试断言） */
export const CHAIN_BONUS_PER_LINK = 150;
export const SCORE_CHAIN_STEP = 0.25;
/** 单步内各类事件的硬上限：防止补充生成 / 特殊道具造成无限循环 */
export const MAX_NUCLEAR_PER_MOVE = 5;
export const MAX_ELECTRIC_PER_MOVE = 5;
export const MAX_PROP_ACTIVATIONS_PER_MOVE = 6;

export class ChainReactionSystem {
  private readonly reactionSys: ReactionSystem;

  constructor(
    private readonly engine: ChemistryEngine,
    private readonly env: EnvironmentSystem
  ) {
    this.reactionSys = new ReactionSystem(engine, env);
  }

  get reactor(): ReactionSystem {
    return this.reactionSys;
  }

  run(grid: TileGrid, config: ChainConfig, rng: Rng, preferredEnd: Pos | null): ChainOutcome {
    const frames: BoardFrame[] = [];
    const reactionRecords: ReactionRecord[] = [];
    const produced: Record<string, number> = {};
    const cleared: Record<string, number> = {};
    const outcome: ChainOutcome = {
      frames,
      reactionRecords,
      produced,
      cleared,
      nuclear: { fission: 0, fusion: 0 },
      electricChains: 0,
      electricCleared: 0,
      reactionsTriggered: 0,
      reactiveEvents: 0,
      maxChain: 0,
      combos: 0,
      chainBonus: 0,
      score: 0,
      hitTickLimit: false
    };

    let score = 0;
    let comboCount = 0;
    let reactiveEvents = 0;
    let reactionRunsCount = 0;
    let finished = false;
    const reactionRuns = new Map<string, number>();
    // 补充池不再生成核核心（核核心仅来自关卡初始棋盘 / 种子投放），避免核链无限扩散
    const refillPool = config.pool.filter((id) => id !== 'fission' && id !== 'fusion');
    let propActivations = 0;
    // 待触发核道具用 uid 追踪：重力/补充后位置会变化，uid 不变
    const pendingNuclear: number[] = [];
    const posOfUid = (uid: number): Pos | null => {
      for (let r = 0; r < grid.length; r += 1) {
        for (let c = 0; c < grid[r].length; c += 1) {
          if (grid[r][c]?.uid === uid) return { r, c };
        }
      }
      return null;
    };
    const queueNuclei = (cells: Pos[]) => {
      for (const p of cells) {
        const t = grid[p.r]?.[p.c];
        if (t && (t.species === 'fission' || t.species === 'fusion')) pendingNuclear.push(t.uid);
      }
    };

    const isMatchable = (id: string) => this.engine.getSubstance(id)?.matchable ?? false;
    const addProduced = (record: Record<string, number>) => {
      for (const [id, qty] of Object.entries(record)) produced[id] = (produced[id] ?? 0) + qty;
    };
    const addCleared = (speciesList: Array<{ species: string }>) => {
      for (const item of speciesList) cleared[item.species] = (cleared[item.species] ?? 0) + 1;
    };
    const pushFrame = (action: FrameAction) => {
      frames.push({ grid: snapshotGrid(grid), temp: this.env.snapshot(), action });
    };
    const settle = () => {
      collapseAndRefill(grid, rng, refillPool, isMatchable);
      pushFrame({ kind: 'settle', reason: 'gravity' });
    };

    const ctx = { allowed: config.allowedReactions, ambient: config.ambientConditions };

    for (let tick = 0; tick < MAX_CHAIN_TICKS; tick += 1) {
      // 1) 匹配结算（元素成键 / 分子消除）
      const matchRes = resolveMatches(grid, this.engine, this.env, preferredEnd, comboCount);
      if (matchRes.groups.length) {
        comboCount += 1;
        score += matchRes.score;
        addProduced(matchRes.produced);
        addCleared(matchRes.cleared);
        pushFrame({ kind: 'match', groups: matchRes.groups, effects: matchRes.effects, score: matchRes.score, combo: comboCount });
        settle();
        continue;
      }

      // 2) 核反应：待触发队列优先，其次检查过热聚变核心
      if (!pendingNuclear.length) {
        const hotFusion = this.env.hottestFusionCell(grid);
        if (hotFusion) {
          const t = grid[hotFusion.r]?.[hotFusion.c];
          if (t) pendingNuclear.push(t.uid);
        }
      }
      let detonated = false;
      if (outcome.nuclear.fission + outcome.nuclear.fusion >= MAX_NUCLEAR_PER_MOVE) {
        pendingNuclear.length = 0;
      }
      while (pendingNuclear.length && !detonated) {
        const uid = pendingNuclear.shift()!;
        const pos = posOfUid(uid);
        if (!pos) continue;
        const tile = grid[pos.r][pos.c];
        if (!tile || (tile.species !== 'fission' && tile.species !== 'fusion')) continue;
        if (tile.species === 'fusion' && this.env.tempAt(pos) < FUSION_TEMP) {
          // 温度已经回落，聚变窗口关闭（仍保留核心）
          continue;
        }
        const exec = this.reactionSys.detonateNuclear(grid, pos);
        if (!exec) continue;
        detonated = true;
        reactiveEvents += 1;
        if (exec.kind === 'fission') outcome.nuclear.fission += 1;
        else outcome.nuclear.fusion += 1;
        score += exec.score;
        addCleared(exec.clearedByBlast);
        queueNuclei(exec.triggeredNuclei);
        pushFrame({
          kind: 'nuclear',
          nuclear: exec.kind,
          center: pos,
          effects: exec.effects,
          score: exec.score,
          round: reactiveEvents,
          chained: reactiveEvents > 1
        });
        settle();
      }
      if (detonated) continue;

      // 3) 一次道具激活（设单步上限，避免补充道具反复触发）
      const propAct = propActivations < MAX_PROP_ACTIVATIONS_PER_MOVE ? this.env.activateNextProp(grid, this.engine) : null;
      if (propAct) {
        propActivations += 1;
        score += propAct.score;
        pushFrame({
          kind: 'prop',
          propId: propAct.propId,
          center: propAct.center,
          detail: propAct.detail,
          effects: propAct.effects,
          score: propAct.score
        });
        settle();
        continue;
      }

      // 4) 电荷传播与电链放电（单步上限）
      const discharge =
        outcome.electricChains < MAX_ELECTRIC_PER_MOVE
          ? this.env.spreadAndDischarge(grid, this.engine)
          : { clusters: [], triggeredNuclei: [], cleared: [] as Array<{ species: string; pos: Pos }> };
      if (discharge.clusters.length) {
        reactiveEvents += 1;
        outcome.electricChains += 1;
        const linkBonus = discharge.clusters.reduce((sum, c) => sum + Math.max(0, c.cells.length - 1) * 30, 0);
        const gain = discharge.cleared.length * 70 + linkBonus;
        score += gain;
        addCleared(discharge.cleared);
        outcome.electricCleared += discharge.cleared.length;
        queueNuclei(discharge.triggeredNuclei);
        const effects: EffectEvent[] = discharge.clusters.map((c) => ({
          type: 'lightning',
          center: c.cells[0],
          cells: c.cells,
          paths: c.links,
          palette: '#fde047',
          label: `电链 ×${c.cells.length}`
        }));
        pushFrame({
          kind: 'electric',
          components: discharge.clusters,
          triggeredNuclei: discharge.triggeredNuclei,
          effects,
          score: gain,
          round: reactiveEvents,
          chained: reactiveEvents > 1
        });
        settle();
        continue;
      }

      // 5) 化学反应队列
      if (reactiveEvents < MAX_REACTIVE_EVENTS) {
        const skip = new Set<string>();
        for (const [id, runs] of reactionRuns) {
          const spec = this.engine.getReaction(id);
          if (spec && runs >= spec.maxPerMove) skip.add(id);
        }
        const inst = this.engine.findNextReaction(grid, this.env, ctx, skip);
        if (inst) {
          const spec = inst.reaction;
          reactionRuns.set(spec.id, (reactionRuns.get(spec.id) ?? 0) + 1);
          reactionRunsCount += 1;
          reactiveEvents += 1;
          const exec = this.reactionSys.executeReaction(inst, grid);
          const multiplier = 1 + SCORE_CHAIN_STEP * (reactiveEvents - 1);
          const gain = Math.round(spec.baseScore * multiplier);
          score += gain;
          addProduced(exec.produced);
          addCleared(exec.clearedByBlast);
          queueNuclei(exec.triggeredNuclei);
          reactionRecords.push({
            reactionId: spec.id,
            nameZh: spec.nameZh,
            equation: spec.equation,
            round: reactiveEvents,
            chained: reactiveEvents > 1,
            consumed: exec.consumed,
            produced: exec.produced,
            score: gain
          });
          pushFrame({
            kind: 'reaction',
            reactionId: spec.id,
            nameZh: spec.nameZh,
            equation: spec.equation,
            reactants: exec.reactantCells,
            products: exec.productCells,
            effects: exec.effects,
            score: gain,
            round: reactiveEvents,
            chained: reactiveEvents > 1
          });
          settle();
          continue;
        }
      }

      finished = true;
      break;
    }

    if (!finished && frames.length > 0) {
      outcome.hitTickLimit = true;
    }

    const chainBonus = reactiveEvents > 1 ? (reactiveEvents - 1) * CHAIN_BONUS_PER_LINK : 0;
    score += chainBonus;
    outcome.score = score;
    outcome.combos = comboCount;
    outcome.reactionsTriggered = reactionRunsCount;
    outcome.reactiveEvents = reactiveEvents;
    outcome.maxChain = reactiveEvents;
    outcome.chainBonus = chainBonus;
    return outcome;
  }
}
