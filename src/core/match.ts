/**
 * MatchSystem —— 相同元素 / 分子的三消匹配结算：
 * - 元素匹配：交给 MoleculeSystem 聚合成分子（多余原子保留）；无成键规则的元素释放能量 / 电荷；
 * - 分子 / 化合物匹配：整组清除得分（游戏匹配机制，与“化学反应”严格区分）。
 */
import type { MatchGroupInfo } from './effects';
import type { EffectEvent } from './effects';
import type { Pos, TileGrid } from './chemistry/types';
import type { ChemistryEngine } from './chemistry/engine';
import type { EnvironmentSystem } from './environment';
import { findMatches, neighbors, posKey, type IsMatchable } from './board';
import { planMatchGroup } from './molecule';

export interface MatchResolution {
  groups: MatchGroupInfo[];
  effects: EffectEvent[];
  produced: Record<string, number>;
  cleared: Array<{ species: string; pos: Pos }>;
  score: number;
}

/** 把被匹配的格子按“同种物质 + 四邻接”聚成互不相交的匹配组（L / T 形会合并为一组） */
export function findMatchGroups(grid: TileGrid, isMatchable: IsMatchable): Pos[][] {
  const matches = findMatches(grid, isMatchable);
  if (!matches.cells.length) return [];
  const matched = new Map<string, string>();
  for (const p of matches.cells) {
    const tile = grid[p.r][p.c];
    if (tile) matched.set(posKey(p), tile.species);
  }
  const visited = new Set<string>();
  const groups: Pos[][] = [];
  for (const p of matches.cells) {
    const startKey = posKey(p);
    if (visited.has(startKey)) continue;
    const species = matched.get(startKey)!;
    const group: Pos[] = [];
    const stack: Pos[] = [p];
    visited.add(startKey);
    while (stack.length) {
      const cur = stack.pop()!;
      group.push(cur);
      for (const q of neighbors(grid, cur)) {
        const key = posKey(q);
        if (visited.has(key)) continue;
        if (matched.get(key) !== species) continue;
        visited.add(key);
        stack.push(q);
      }
    }
    group.sort((a, b) => a.r - b.r || a.c - b.c);
    if (group.length >= 3) groups.push(group);
  }
  groups.sort((a, b) => a[0].r - b[0].r || a[0].c - b[0].c);
  return groups;
}

/**
 * 结算当前棋盘上的全部匹配组（原地修改 grid，不负责下落补充）。
 * @param preferredEnd 玩家交换到达的格子，优先作为成键产物落点
 * @param comboIndex 本步内第几次匹配（从 0 起），用于连击倍率
 */
export function resolveMatches(
  grid: TileGrid,
  engine: ChemistryEngine,
  env: EnvironmentSystem,
  preferredEnd: Pos | null,
  comboIndex: number
): MatchResolution {
  const isMatchable: IsMatchable = (id) => engine.getSubstance(id)?.matchable ?? false;
  const groups = findMatchGroups(grid, isMatchable);
  const result: MatchResolution = { groups: [], effects: [], produced: {}, cleared: [], score: 0 };
  if (!groups.length) return result;

  for (const cells of groups) {
    const species = grid[cells[0].r][cells[0].c]!.species;
    const substance = engine.getSubstance(species);
    if (!substance) continue;
    const preferred = preferredEnd && cells.some((p) => p.r === preferredEnd.r && p.c === preferredEnd.c) ? preferredEnd : null;
    const plan = planMatchGroup(substance, cells, preferred);
    const cleared: Array<{ species: string; pos: Pos }> = [];

    // 应用产物 / 剩余原子变形
    for (const placement of plan.placements) {
      const tile = grid[placement.pos.r][placement.pos.c]!;
      if (placement.kind === 'product') {
        tile.species = placement.species;
        tile.charge = 0;
        result.produced[placement.species] = (result.produced[placement.species] ?? 0) + 1;
      }
    }
    // 清除其余格子
    for (const p of plan.freed) {
      grid[p.r][p.c] = null;
      cleared.push({ species, pos: p });
      result.cleared.push({ species, pos: p });
    }

    // 表现事件与效果
    const centerCell = plan.placements[0]?.pos ?? plan.freed[0] ?? cells[0];
    const groupInfo: MatchGroupInfo = {
      species,
      cells,
      productSpecies: plan.bonded ? plan.productSpecies : undefined,
      productCount: plan.productCount,
      leftover: plan.leftover,
      cleared
    };

    if (plan.bonded && plan.productSpecies) {
      const productSub = engine.getSubstance(plan.productSpecies);
      result.score += plan.productCount * 120;
      result.effects.push({
        type: 'bond',
        center: centerCell,
        cells,
        label: `${productSub?.displayFormula ?? plan.productSpecies} 分子形成`,
        palette: productSub?.accent ?? substance.accent
      });
      groupInfo.productCount = plan.productCount;
      groupInfo.leftover = plan.leftover;
    } else if (substance.category === 'element') {
      // 无成键规则的元素（碳 / 金属）：原子活化释放能量与电荷
      result.score += plan.freed.length * 60;
      const heat = substance.matchEffect?.heat ?? 0;
      const charge = substance.matchEffect?.charge ?? 0;
      groupInfo.heat = heat;
      groupInfo.charge = charge;
      const groupKeys = new Set(cells.map(posKey));
      if (heat !== 0) {
        const heatRes = env.addHeat(centerCell, heat, 1);
        result.effects.push({ type: 'heatwave', center: centerCell, cells: heatRes.cells, delta: heat });
      }
      if (charge > 0) {
        const charged: Pos[] = env.injectCharge(grid, centerCell, 1, charge, engine, groupKeys);
        result.effects.push({
          type: 'charge',
          center: centerCell,
          cells: charged.length ? charged : [centerCell],
          delta: charge,
          label: '释放电子'
        });
      }
    } else {
      // 分子 / 化合物匹配消除
      result.score += plan.freed.length * 30;
      result.effects.push({
        type: 'prop',
        center: centerCell,
        cells,
        label: `${substance.nameZh} 匹配消除`
      });
    }

    result.groups.push(groupInfo);
  }

  // 连击倍率：第 comboIndex+1 次匹配得分提高 50%
  const multiplier = 1 + comboIndex * 0.5;
  result.score = Math.round(result.score * multiplier);
  return result;
}
