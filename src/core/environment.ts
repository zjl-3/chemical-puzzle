/**
 * EnvironmentSystem —— 棋盘物理/化学环境：局部温度场、电荷、道具触发、
 * 电荷传播与电链放电判定。
 * 温度与电荷都是独立于匹配逻辑的棋盘状态：放热反应升温、吸热反应降温、
 * 高温点燃可燃物、导体带电并在连通导体网络中形成电链。
 */
import {
  CONDUCTIVE_MIN,
  DEFAULT_TEMP,
  FUSION_TEMP,
  type Pos,
  type TileGrid
} from './chemistry/types';
import type { ChemistryEngine } from './chemistry/engine';
import { cellsInRadius, neighbors, posKey } from './board';
import type { EffectEvent } from './effects';

export interface PropActivation {
  propId: 'chargeseed' | 'coldpack';
  center: Pos;
  detail: string;
  effects: EffectEvent[];
  score: number;
}

export interface DischargedCluster {
  cells: Pos[];
  links: Array<[Pos, Pos]>;
}

export interface DischargeResult {
  clusters: DischargedCluster[];
  /** 被电链波及、即将触发核裂变的裂变核心位置 */
  triggeredNuclei: Pos[];
  /** 本次放电清除的棋子（物质 -> 数量） */
  cleared: Array<{ species: string; pos: Pos }>;
}

export class EnvironmentSystem {
  readonly size: number;
  temp: number[][];

  constructor(size: number, initialTemp = DEFAULT_TEMP) {
    this.size = size;
    this.temp = Array.from({ length: size }, () => new Array<number>(size).fill(initialTemp));
  }

  clone(): EnvironmentSystem {
    const copy = new EnvironmentSystem(this.size);
    copy.temp = this.temp.map((row) => row.slice());
    return copy;
  }

  tempAt(p: Pos): number {
    if (p.r < 0 || p.r >= this.size || p.c < 0 || p.c >= this.size) return DEFAULT_TEMP;
    return this.temp[p.r][p.c];
  }

  snapshot(): number[][] {
    return this.temp.map((row) => row.slice());
  }

  /**
   * 以 center 为中心升温 / 降温：中心获得完整 delta，向外按距离线性衰减。
   * 返回实际受影响的格子与实际增量（中心增量）。
   */
  addHeat(center: Pos, delta: number, radius: number): { cells: Pos[]; centerDelta: number } {
    if (center.r < 0 || center.r >= this.size || center.c < 0 || center.c >= this.size) {
      return { cells: [], centerDelta: 0 };
    }
    const cells = cellsInRadius(this.temp, center, Math.max(0, radius));
    for (const p of cells) {
      const dist = Math.abs(p.r - center.r) + Math.abs(p.c - center.c);
      const factor = (radius + 1 - dist) / (radius + 1);
      const step = Math.round(delta * factor);
      this.temp[p.r][p.c] = Math.max(-120, Math.min(1500, this.temp[p.r][p.c] + step));
    }
    return { cells, centerDelta: delta };
  }

  private isConductor(engine: ChemistryEngine, species: string): boolean {
    const sub = engine.getSubstance(species);
    return !!sub && sub.conductivity >= CONDUCTIVE_MIN;
  }

  /** 向 center 周围 radius 内的导体注入电荷（排除 exclude 中的格子） */
  injectCharge(
    grid: TileGrid,
    center: Pos,
    radius: number,
    amount: number,
    engine: ChemistryEngine,
    exclude?: Set<string>
  ): Pos[] {
    const charged: Pos[] = [];
    for (const p of cellsInRadius(grid, center, radius)) {
      if (exclude?.has(posKey(p))) continue;
      const tile = grid[p.r]?.[p.c];
      if (!tile || !this.isConductor(engine, tile.species)) continue;
      tile.charge = Math.min(3, tile.charge + amount);
      charged.push(p);
    }
    return charged;
  }

  /** 找出与 cells 任意一格四邻接的指定道具位置（行优先，确定性） */
  findAdjacentProp(grid: TileGrid, cells: Pos[], species: string): Pos | null {
    const candidates: Pos[] = [];
    const seen = new Set<string>();
    for (const cell of cells) {
      for (const q of neighbors(grid, cell)) {
        const key = posKey(q);
        if (seen.has(key)) continue;
        seen.add(key);
        if (grid[q.r][q.c]?.species === species) candidates.push(q);
      }
    }
    candidates.sort((a, b) => a.r - b.r || a.c - b.c);
    return candidates[0] ?? null;
  }

  /** 温度是否达到某阈值（用于融合核心 / 冷媒包 / 环境判定） */
  hottestFusionCell(grid: TileGrid): Pos | null {
    for (let r = 0; r < grid.length; r += 1) {
      for (let c = 0; c < grid[r].length; c += 1) {
        if (grid[r][c]?.species === 'fusion' && this.tempAt({ r, c }) >= FUSION_TEMP) return { r, c };
      }
    }
    return null;
  }

  /**
   * 激活下一个可控道具（每次调用只激活一个，保持动画与连锁顺序清晰）：
   *  - 电荷释放器：相邻存在导体时消耗，向相邻导体注入 1 层电荷；
   *  - 低温包：相邻格温度 ≥120 °C 时消耗，周围 2 格大幅降温。
   */
  activateNextProp(grid: TileGrid, engine: ChemistryEngine): PropActivation | null {
    for (let r = 0; r < grid.length; r += 1) {
      for (let c = 0; c < grid[r].length; c += 1) {
        const tile = grid[r][c];
        if (!tile) continue;
        const pos = { r, c };
        if (tile.species === 'chargeseed') {
          const targets = neighbors(grid, pos).filter((q) => {
            const t = grid[q.r][q.c];
            return !!t && this.isConductor(engine, t.species);
          });
          if (!targets.length) continue;
          grid[r][c] = null;
          for (const q of targets) {
            const t = grid[q.r][q.c]!;
            t.charge = Math.min(3, t.charge + 1);
          }
          return {
            propId: 'chargeseed',
            center: pos,
            detail: '电荷释放器向相邻导体注入电子',
            score: 60,
            effects: [{ type: 'prop', center: pos, cells: targets, icon: 'charge', label: '电荷注入' }]
          };
        }
        if (tile.species === 'coldpack') {
          const hotNeighbors = neighbors(grid, pos).filter((q) => this.tempAt(q) >= 120);
          if (!hotNeighbors.length) continue;
          grid[r][c] = null;
          this.addHeat(pos, -360, 2);
          return {
            propId: 'coldpack',
            center: pos,
            detail: '低温包吸热降温，抑制局部高温',
            score: 40,
            effects: [{ type: 'prop', center: pos, cells: cellsInRadius(grid, pos, 2), icon: 'cold', label: '急速降温' }]
          };
        }
      }
    }
    return null;
  }

  /** 是否存在可立即激活的道具（用于判断交换是否有效） */
  hasActivatableProp(grid: TileGrid, engine: ChemistryEngine): boolean {
    for (let r = 0; r < grid.length; r += 1) {
      for (let c = 0; c < grid[r].length; c += 1) {
        const tile = grid[r][c];
        if (!tile) continue;
        const pos = { r, c };
        if (tile.species === 'chargeseed') {
          if (neighbors(grid, pos).some((q) => {
            const t = grid[q.r][q.c];
            return !!t && this.isConductor(engine, t.species);
          })) {
            return true;
          }
        }
        if (tile.species === 'coldpack') {
          if (neighbors(grid, pos).some((q) => this.tempAt(q) >= 120)) return true;
        }
        if (tile.species === 'fusion' && this.tempAt(pos) >= FUSION_TEMP) return true;
      }
    }
    return false;
  }

  /**
   * 电荷传播与电链放电：
   * 1. 从所有带电棋子出发，沿四邻接导体洪泛传播电荷（绝缘体 block）；
   * 2. 每个含电的连通导体网络：规模 ≥2 则放电，清除网络中所有导体棋子，
   *    并记录放电路径；规模为 1 的孤立带电体保留电荷。
   * 3. 与放电格相邻的裂变核心会被电链触发（加入 triggeredNuclei）。
   */
  spreadAndDischarge(grid: TileGrid, engine: ChemistryEngine): DischargeResult {
    const rows = grid.length;
    const cols = rows ? grid[0].length : 0;
    const visited = new Set<string>();
    const queue: Pos[] = [];

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const tile = grid[r][c];
        if (tile && tile.charge > 0) {
          visited.add(posKey({ r, c }));
          queue.push({ r, c });
        }
      }
    }

    // 洪泛：沿导体传播电荷
    while (queue.length) {
      const p = queue.shift()!;
      for (const q of neighbors(grid, p)) {
        const key = posKey(q);
        if (visited.has(key)) continue;
        const t = grid[q.r][q.c];
        if (!t || !this.isConductor(engine, t.species)) continue;
        visited.add(key);
        t.charge = Math.max(1, t.charge);
        queue.push(q);
      }
    }

    // 连通分量
    const components: Pos[][] = [];
    const seen = new Set<string>();
    for (const key of visited) {
      if (seen.has(key)) continue;
      const [r, c] = key.split(',').map(Number);
      const comp: Pos[] = [];
      const stack: Pos[] = [{ r, c }];
      seen.add(key);
      while (stack.length) {
        const p = stack.pop()!;
        comp.push(p);
        for (const q of neighbors(grid, p)) {
          const k = posKey(q);
          if (visited.has(k) && !seen.has(k)) {
            seen.add(k);
            stack.push(q);
          }
        }
      }
      comp.sort((a, b) => a.r - b.r || a.c - b.c);
      components.push(comp);
    }

    const clusters: DischargedCluster[] = [];
    const triggered = new Set<string>();
    const triggeredNuclei: Pos[] = [];
    const cleared: Array<{ species: string; pos: Pos }> = [];

    for (const comp of components) {
      if (comp.length < 2) continue;
      const set = new Set(comp.map(posKey));
      const links: Array<[Pos, Pos]> = [];
      for (const p of comp) {
        for (const q of neighbors(grid, p)) {
          if (set.has(posKey(q)) && (p.r < q.r || (p.r === q.r && p.c < q.c))) links.push([p, q]);
        }
      }
      clusters.push({ cells: comp, links });
      for (const p of comp) {
        const tile = grid[p.r][p.c];
        if (tile) cleared.push({ species: tile.species, pos: p });
        for (const q of neighbors(grid, p)) {
          const other = grid[q.r][q.c];
          if (other?.species === 'fission' && !set.has(posKey(q)) && !triggered.has(posKey(q))) {
            triggered.add(posKey(q));
            triggeredNuclei.push(q);
          }
        }
      }
      for (const p of comp) grid[p.r][p.c] = null;
    }

    return { clusters, triggeredNuclei, cleared };
  }
}
