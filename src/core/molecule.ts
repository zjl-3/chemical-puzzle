/**
 * MoleculeSystem —— 原子聚合与分子形成规则：
 * 相同元素的匹配组按各元素自己的成键规则（atomsPerProduct）聚合为分子，
 * 并严格遵守原子守恒：不足一个分子的剩余原子保留在棋盘上。
 * 产物优先落在匹配路径末端（玩家交换到达的格子），便于预判。
 */
import type { Pos, Substance } from './chemistry/types';

export interface BondPlacement {
  pos: Pos;
  species: string;
  kind: 'product' | 'leftover';
}

export interface BondPlan {
  /** 是否属于成键聚合（元素带 bond 规则） */
  bonded: boolean;
  productSpecies?: string;
  productCount: number;
  leftover: number;
  /** 需要变形的格子（产物 / 保留的剩余原子） */
  placements: BondPlacement[];
  /** 被清除腾空的格子 */
  freed: Pos[];
}

/** 把匹配组内的格子按「距末端格子的距离」排序：末端优先，其次行列序，保证放置完全确定 */
export function orderCellsByEnd(cells: Pos[], preferredEnd: Pos | null): Pos[] {
  return cells.slice().sort((a, b) => {
    if (preferredEnd) {
      const da = Math.abs(a.r - preferredEnd.r) + Math.abs(a.c - preferredEnd.c);
      const db = Math.abs(b.r - preferredEnd.r) + Math.abs(b.c - preferredEnd.c);
      if (da !== db) return da - db;
    }
    return a.r - b.r || a.c - b.c;
  });
}

/** 默认末端：组内 (r + c) 最大的格子（向右 / 向下的匹配路径末端） */
export function defaultEnd(cells: Pos[]): Pos {
  let best = cells[0];
  for (const p of cells) {
    if (p.r + p.c > best.r + best.c || (p.r + p.c === best.r + best.c && (p.r > best.r || (p.r === best.r && p.c > best.c)))) {
      best = p;
    }
  }
  return best;
}

/**
 * 为一次匹配组制定原子聚合 / 消除方案。
 * - 元素且带 bond：每 atomsPerProduct 个原子生成 1 个分子棋子；余数原子保留 1 个棋子；其余格子腾空。
 * - 元素但无 bond（金属 / 碳）：全部清除，以能量 / 电荷释放表现。
 * - 分子 / 化合物：整组清除（属于游戏匹配消除，不是化学反应）。
 */
export function planMatchGroup(substance: Substance, cells: Pos[], preferredEnd: Pos | null): BondPlan {
  const end = preferredEnd && cells.some((p) => p.r === preferredEnd.r && p.c === preferredEnd.c) ? preferredEnd : defaultEnd(cells);
  const ordered = orderCellsByEnd(cells, end);

  if (substance.category === 'element' && substance.bond) {
    const per = substance.bond.atomsPerProduct;
    const productCount = Math.floor(ordered.length / per);
    const leftover = ordered.length % per;
    const placements: BondPlacement[] = [];
    let index = 0;
    for (let i = 0; i < productCount; i += 1) {
      placements.push({ pos: ordered[index], species: substance.bond.product, kind: 'product' });
      index += 1;
    }
    for (let i = 0; i < leftover; i += 1) {
      placements.push({ pos: ordered[index], species: substance.id, kind: 'leftover' });
      index += 1;
    }
    const freed = ordered.slice(index);
    return {
      bonded: true,
      productSpecies: substance.bond.product,
      productCount,
      leftover,
      placements,
      freed
    };
  }

  return {
    bonded: false,
    productCount: 0,
    leftover: 0,
    placements: [],
    freed: ordered
  };
}

/** 原子守恒校验：匹配组内元素原子总数 == 产物原子总数 + 剩余原子数 */
export function verifyAtomConservation(substance: Substance, cells: Pos[], plan: BondPlan, compositionOf: (id: string) => Record<string, number>): boolean {
  if (!plan.bonded || !plan.productSpecies) return true;
  const before = cells.length * (compositionOf(substance.id)[substance.id] ?? 0);
  const afterProduct = plan.productCount * (compositionOf(plan.productSpecies)[substance.id] ?? 0);
  const afterLeftover = plan.leftover;
  return before === afterProduct + afterLeftover;
}
