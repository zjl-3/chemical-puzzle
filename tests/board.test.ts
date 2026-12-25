import { describe, expect, it } from 'vitest';
import { createChemistryEngine } from '../src/data/index';
import { SUBSTANCE_MAP } from '../src/data/substances';
import {
  collapseAndRefill,
  countAtoms,
  createBoard,
  findMatches,
  hasValidMatchMove,
  shuffleBoard,
  snapshotGrid,
  swapCells,
  type IsMatchable
} from '../src/core/board';
import { findMatchGroups, resolveMatches } from '../src/core/match';
import { EnvironmentSystem } from '../src/core/environment';
import { inertGrid, makeGrid, seededRng, setCell } from './helpers';

const engine = createChemistryEngine();
const isMatchable: IsMatchable = (id) => engine.getSubstance(id)?.matchable ?? false;
const pH = (r: number, c: number) => ({ r, c });
const compositionOf = (id: string) => SUBSTANCE_MAP[id]?.composition ?? {};

describe('BoardSystem：棋盘生成、交换与洗牌', () => {
  it('随机棋盘无初始三连且至少存在一步有效三消（多种子）', () => {
    for (const seed of [1, 7, 42, 2024, 99991]) {
      const rng = seededRng(seed);
      const grid = createBoard(rng, ['H', 'H', 'O', 'O', 'C', 'N', 'Cl', 'Na'], isMatchable);
      expect(grid).toHaveLength(8);
      expect(findMatches(grid, isMatchable).cells).toHaveLength(0);
      expect(hasValidMatchMove(grid, isMatchable)).toBe(true);
      for (const row of grid) for (const cell of row) expect(cell).not.toBeNull();
    }
  });

  it('只有 2 种可匹配元素时也能生成合法棋盘', () => {
    const grid = createBoard(seededRng(5), ['H', 'O', 'igniter'], isMatchable);
    expect(findMatches(grid, isMatchable).cells).toHaveLength(0);
    const matchableCells = grid.flat().filter((c) => c && isMatchable(c.species));
    expect(matchableCells.length).toBeGreaterThan(20);
  });

  it('swapCells 精确交换两格棋子对象', () => {
    const grid = inertGrid(4);
    setCell(grid, 1, 1, 'H');
    setCell(grid, 1, 2, 'O');
    const h = grid[1][1];
    swapCells(grid, pH(1, 1), pH(1, 2));
    expect(grid[1][2]).toBe(h);
    expect(grid[1][1]?.species).toBe('O');
  });

  it('collapseAndRefill 保留棋子对象与电荷，填补顶部空位', () => {
    const grid = makeGrid([
      ['Zn', 'H2O'],
      ['.', 'H2O'],
      ['Zn', 'H2O'],
      ['.', 'H2O']
    ]);
    grid[0][0]!.charge = 2;
    const originalUid = grid[0][0]!.uid;
    const { spawned } = collapseAndRefill(grid, seededRng(3), ['H', 'O']);
    expect(grid[2][0]?.uid).toBe(originalUid);
    expect(grid[2][0]?.charge).toBe(2);
    expect(grid[3][0]?.species).toBe('Zn');
    expect(spawned).toHaveLength(2);
    for (const row of grid) for (const cell of row) expect(cell).not.toBeNull();
  });

  it('shuffleBoard 重排后依然无初始三连且有有效交换', () => {
    const grid = inertGrid(8);
    setCell(grid, 0, 0, 'H');
    setCell(grid, 0, 1, 'H');
    setCell(grid, 0, 2, 'H');
    const shuffled = shuffleBoard(grid, seededRng(11), ['H', 'O', 'H2O'], isMatchable);
    expect(findMatches(shuffled, isMatchable).cells).toHaveLength(0);
    expect(hasValidMatchMove(shuffled, isMatchable)).toBe(true);
    expect(shuffled.flat().filter(Boolean)).toHaveLength(64);
  });

  it('findMatches 忽略不可匹配的 Cs / 道具', () => {
    const grid = makeGrid([
      ['Cs', 'Cs', 'Cs', '.', 'igniter', 'igniter', 'igniter', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(findMatches(grid, isMatchable).cells).toHaveLength(0);
  });

  it('快照是只读副本：修改棋盘不影响已生成快照', () => {
    const grid = inertGrid(4);
    const snap = snapshotGrid(grid);
    setCell(grid, 0, 0, 'H2');
    expect(snap[0][0]?.species).toBe('NaCl');
  });
});

describe('MatchSystem + MoleculeSystem：原子守恒与匹配消除', () => {
  const env = new EnvironmentSystem(8);

  it('3 个 O 匹配 → 末端生成 O₂，剩余 1 个 O 留在棋盘，原子守恒', () => {
    const grid = inertGrid(8);
    setCell(grid, 2, 1, 'O');
    setCell(grid, 2, 2, 'O');
    setCell(grid, 2, 3, 'O');
    const before = countAtoms(grid, compositionOf);
    const res = resolveMatches(grid, engine, env, pH(2, 3), 0);
    expect(res.groups).toHaveLength(1);
    expect(res.produced.O2).toBe(1);
    expect(grid[2][3]?.species).toBe('O2');
    expect(grid[2][2]?.species).toBe('O');
    expect(grid[2][1]).toBeNull();
    expect(res.cleared).toEqual([{ species: 'O', pos: pH(2, 1) }]);
    expect(res.score).toBe(120);
    expect(res.effects.some((e) => e.type === 'bond')).toBe(true);
    expect(countAtoms(grid, compositionOf)).toEqual(before);
  });

  it('4 个 O 匹配 → 2 个 O₂，没有剩余原子', () => {
    const grid = inertGrid(8);
    for (let c = 1; c <= 4; c += 1) setCell(grid, 2, c, 'O');
    const before = countAtoms(grid, compositionOf);
    const res = resolveMatches(grid, engine, env, pH(2, 4), 0);
    expect(res.produced.O2).toBe(2);
    expect(grid[2][4]?.species).toBe('O2');
    expect(grid[2][3]?.species).toBe('O2');
    expect(grid[2][2]).toBeNull();
    expect(grid[2][1]).toBeNull();
    expect(res.groups[0].productCount).toBe(2);
    expect(res.groups[0].leftover).toBe(0);
    expect(countAtoms(grid, compositionOf)).toEqual(before);
  });

  it('5 个 N 在 L 形连成一组 → 2 个 N₂ + 1 个 N 剩余，原子守恒', () => {
    const grid = inertGrid(8);
    setCell(grid, 2, 2, 'N');
    setCell(grid, 2, 3, 'N');
    setCell(grid, 2, 4, 'N');
    setCell(grid, 3, 3, 'N');
    setCell(grid, 4, 3, 'N');
    const groups = findMatchGroups(grid, isMatchable);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(5);
    const before = countAtoms(grid, compositionOf);
    const res = resolveMatches(grid, engine, env, pH(3, 3), 0);
    expect(res.produced.N2).toBe(2);
    expect(grid.flat().filter((c) => c?.species === 'N')).toHaveLength(1);
    expect(countAtoms(grid, compositionOf)).toEqual(before);
  });

  it('3 个 H 匹配 → 1 个 H₂ + 1 个 H 剩余；同样遵守原子守恒', () => {
    const grid = inertGrid(8);
    setCell(grid, 1, 1, 'H');
    setCell(grid, 1, 2, 'H');
    setCell(grid, 1, 3, 'H');
    const before = countAtoms(grid, compositionOf);
    const res = resolveMatches(grid, engine, env, pH(1, 3), 0);
    expect(res.produced.H2).toBe(1);
    expect(grid[1][3]?.species).toBe('H2');
    expect(grid[1][2]?.species).toBe('H');
    expect(countAtoms(grid, compositionOf)).toEqual(before);
  });

  it('3 个 H₂O 匹配 → 整组清除，不产生新物质，得分并计入 cleared', () => {
    const grid = inertGrid(8);
    setCell(grid, 3, 1, 'H2O');
    setCell(grid, 3, 2, 'H2O');
    setCell(grid, 3, 3, 'H2O');
    const res = resolveMatches(grid, engine, env, pH(3, 3), 0);
    expect(res.produced).toEqual({});
    expect(res.cleared).toHaveLength(3);
    expect(res.cleared.every((c) => c.species === 'H2O')).toBe(true);
    expect(grid[3][1]).toBeNull();
    expect(grid[3][2]).toBeNull();
    expect(grid[3][3]).toBeNull();
    expect(res.score).toBe(90);
    expect(res.groups[0].productSpecies).toBeUndefined();
  });

  it('3 个 C 匹配：不生成分子，但释放热量并清除', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 2, 'C');
    setCell(grid, 4, 3, 'C');
    setCell(grid, 4, 4, 'C');
    const beforeTemp = env.tempAt(pH(4, 4));
    const res = resolveMatches(grid, engine, env, pH(4, 4), 0);
    expect(res.produced).toEqual({});
    expect(res.cleared).toHaveLength(3);
    expect(env.tempAt(pH(4, 4))).toBe(beforeTemp + 45);
    expect(res.groups[0].heat).toBe(45);
  });

  it('3 个 Na 匹配：向相邻导体（Zn）注入 1 层电荷，绝缘体不受影响', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 2, 'Na');
    setCell(grid, 4, 3, 'Na');
    setCell(grid, 4, 4, 'Na');
    setCell(grid, 5, 4, 'Zn');
    setCell(grid, 3, 4, 'CO2');
    resolveMatches(grid, engine, env, pH(4, 4), 0);
    expect(grid[5][4]?.charge).toBe(1);
    expect(grid[3][4]?.charge).toBe(0);
  });

  it('连击倍率：第二次匹配得分 ×1.5', () => {
    const grid = inertGrid(8);
    setCell(grid, 3, 1, 'H2O');
    setCell(grid, 3, 2, 'H2O');
    setCell(grid, 3, 3, 'H2O');
    const first = resolveMatches(grid, engine, env, pH(3, 3), 0);
    setCell(grid, 5, 1, 'H2O');
    setCell(grid, 5, 2, 'H2O');
    setCell(grid, 5, 3, 'H2O');
    const second = resolveMatches(grid, engine, env, pH(5, 3), 1);
    expect(second.score).toBe(Math.round(first.score * 1.5));
  });
});
