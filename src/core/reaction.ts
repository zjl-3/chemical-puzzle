/**
 * ReactionSystem —— 在棋盘上执行一次化学反应 / 核反应：
 * 按化学计量消耗反应物 → 施放放热 / 吸热、爆炸冲击、电子注入 → 在反应物原位置生成产物
 * → 消耗一次性条件道具 → 产出表现层效果事件。
 */
import type { Pos, Tile, TileGrid } from './chemistry/types';
import { cellsInRadius, posKey } from './board';
import type { ChemistryEngine } from './chemistry/engine';
import type { ReactionInstance } from './chemistry/engine';
import type { EnvironmentSystem } from './environment';
import type { EffectEvent } from './effects';

export interface ClearedTileInfo {
  species: string;
  pos: Pos;
}

export interface ReactionExecResult {
  reactionId: string;
  center: Pos;
  reactantCells: Pos[];
  productCells: Pos[];
  consumed: Record<string, number>;
  produced: Record<string, number>;
  clearedByBlast: ClearedTileInfo[];
  consumedProps: Pos[];
  chargedCells: Pos[];
  triggeredNuclei: Pos[];
  effects: EffectEvent[];
  heat: number;
}

export interface NuclearExecResult {
  kind: 'fission' | 'fusion';
  center: Pos;
  score: number;
  clearedByBlast: ClearedTileInfo[];
  triggeredNuclei: Pos[];
  effects: EffectEvent[];
  heat: number;
}

const KIND_PALETTE: Record<string, string> = {
  explosion: '#fb923c',
  combustion: '#f97316',
  violent: '#ef4444',
  corrosion: '#4ade80',
  neutralization: '#2dd4bf',
  disproportionation: '#facc15',
  synthesis: '#38bdf8',
  'nuclear-fission': '#fb923c',
  'nuclear-fusion': '#67e8f9'
};

function expandTerms(terms: Array<{ species: string; coeff: number }>): string[] {
  const list: string[] = [];
  for (const term of terms) {
    for (let i = 0; i < term.coeff; i += 1) list.push(term.species);
  }
  return list;
}

function orderByCenter(cells: Pos[], center: Pos): Pos[] {
  return cells.slice().sort((a, b) => {
    const da = Math.abs(a.r - center.r) + Math.abs(a.c - center.c);
    const db = Math.abs(b.r - center.r) + Math.abs(b.c - center.c);
    return da - db || a.r - b.r || a.c - b.c;
  });
}

export class ReactionSystem {
  constructor(
    private readonly engine: ChemistryEngine,
    private readonly env: EnvironmentSystem
  ) {}

  /** 爆炸冲击：清除半径内所有可匹配的普通物质棋子；返回被清除的棋子与范围内的核道具 */
  private blastClear(
    grid: TileGrid,
    center: Pos,
    radius: number,
    skip: Set<string>
  ): { cleared: ClearedTileInfo[]; nuclei: Pos[] } {
    const cleared: ClearedTileInfo[] = [];
    const nuclei: Pos[] = [];
    if (radius <= 0) return { cleared, nuclei };
    for (const p of cellsInRadius(grid, center, radius)) {
      const key = posKey(p);
      if (skip.has(key)) continue;
      const tile = grid[p.r][p.c];
      if (!tile) continue;
      const sub = this.engine.getSubstance(tile.species);
      if (!sub) continue;
      if (tile.species === 'fission') {
        nuclei.push(p);
        continue;
      }
      if (!sub.matchable) continue;
      cleared.push({ species: tile.species, pos: p });
      grid[p.r][p.c] = null;
    }
    return { cleared, nuclei };
  }

  executeReaction(instance: ReactionInstance, grid: TileGrid): ReactionExecResult {
    const spec = instance.reaction;
    const effect = spec.effect;
    const center = instance.center;
    const reactantCells = orderByCenter(instance.reactantCells, center);

    // 1) 捕获并移除反应物棋子
    const consumedTiles: Array<{ pos: Pos; tile: Tile }> = [];
    const consumed: Record<string, number> = {};
    for (const p of reactantCells) {
      const tile = grid[p.r][p.c];
      if (!tile) throw new Error(`反应 ${spec.id} 的反应物格子为空`);
      consumedTiles.push({ pos: p, tile });
      consumed[tile.species] = (consumed[tile.species] ?? 0) + 1;
      grid[p.r][p.c] = null;
    }

    const skip = new Set(reactantCells.map(posKey));
    const effects: EffectEvent[] = [];

    // 2) 热效应
    const heatRes = this.env.addHeat(center, effect.heat, effect.heatRadius);
    effects.push({
      type: 'heatwave',
      center,
      cells: heatRes.cells,
      delta: effect.heat
    });

    // 3) 爆炸 / 燃烧冲击（先冲击，再放置产物，保证产物不被自己炸掉）
    const blast = this.blastClear(grid, center, effect.blastRadius, skip);
    const blastCells = blast.cleared.map((c) => c.pos);
    effects.unshift({
      type: effect.kind,
      center,
      cells: blastCells.length ? blastCells : [center],
      radius: effect.blastRadius,
      palette: KIND_PALETTE[effect.kind] ?? '#fb923c',
      label: spec.nameZh
    });

    // 4) 产物原位生成（复用反应物棋子对象，保留 uid 让渲染层平滑变形）
    const productList = expandTerms(spec.products);
    if (productList.length > consumedTiles.length) {
      throw new Error(`反应 ${spec.id} 的产物数量超过反应物格子数`);
    }
    const productCells: Pos[] = [];
    const produced: Record<string, number> = {};
    for (let i = 0; i < consumedTiles.length; i += 1) {
      const { pos, tile } = consumedTiles[i];
      if (i < productList.length) {
        const species = productList[i];
        tile.species = species;
        tile.charge = 0;
        grid[pos.r][pos.c] = tile;
        productCells.push(pos);
        produced[species] = (produced[species] ?? 0) + 1;
      } else {
        grid[pos.r][pos.c] = null;
      }
    }

    // 5) 消耗一次性条件道具（点火器 / 高温包）
    const consumedProps: Pos[] = [];
    for (const p of instance.usedProps) {
      const tile = grid[p.r][p.c];
      if (!tile) continue;
      const sub = this.engine.getSubstance(tile.species);
      if (!sub?.consumable) continue;
      grid[p.r][p.c] = null;
      consumedProps.push(p);
      if (tile.species === 'heatpack') {
        // 高温包额外放热
        const extra = this.env.addHeat(p, 120, 1);
        effects.push({ type: 'heatwave', center: p, cells: extra.cells, delta: 120 });
      }
      effects.push({
        type: 'prop',
        center: p,
        cells: [p],
        icon: tile.species === 'igniter' ? 'flame' : 'heat',
        label: tile.species === 'igniter' ? '点火器消耗' : '高温包消耗'
      });
    }

    // 6) 电子注入：向周围导体注电荷
    let chargedCells: Pos[] = [];
    if (effect.emitsElectrons > 0) {
      chargedCells = this.env.injectCharge(grid, center, effect.chargeRadius, effect.emitsElectrons, this.engine);
      effects.push({
        type: 'charge',
        center,
        cells: chargedCells.length ? chargedCells : [center],
        delta: effect.emitsElectrons
      });
    }

    return {
      reactionId: spec.id,
      center,
      reactantCells,
      productCells,
      consumed,
      produced,
      clearedByBlast: blast.cleared,
      consumedProps,
      chargedCells,
      triggeredNuclei: blast.nuclei,
      effects,
      heat: effect.heat
    };
  }

  /**
   * 触发抽象核反应道具（裂变 / 聚变）：不涉及现实核工程参数，仅作为游戏化的范围冲击与放热。
   */
  detonateNuclear(grid: TileGrid, pos: Pos): NuclearExecResult | null {
    const tile = grid[pos.r][pos.c];
    if (!tile || (tile.species !== 'fission' && tile.species !== 'fusion')) return null;
    const kind = tile.species;
    const isFusion = kind === 'fusion';
    grid[pos.r][pos.c] = null;

    const heat = isFusion ? 1200 : 700;
    const heatRadius = isFusion ? 4 : 3;
    const blastRadius = isFusion ? 4 : 3;
    const score = isFusion ? 3000 : 1500;

    const heatRes = this.env.addHeat(pos, heat, heatRadius);
    const blast = this.blastClear(grid, pos, blastRadius, new Set([posKey(pos)]));

    const effects: EffectEvent[] = [
      {
        type: isFusion ? 'nuclear-fusion' : 'nuclear-fission',
        center: pos,
        cells: blast.cleared.map((c) => c.pos),
        radius: blastRadius,
        palette: isFusion ? '#67e8f9' : '#fb923c',
        label: isFusion ? '聚变冲击' : '裂变冲击'
      },
      { type: 'heatwave', center: pos, cells: heatRes.cells, delta: heat }
    ];

    return {
      kind: isFusion ? 'fusion' : 'fission',
      center: pos,
      score,
      clearedByBlast: blast.cleared,
      triggeredNuclei: blast.nuclei,
      effects,
      heat
    };
  }
}
