import { describe, expect, it } from 'vitest';
import { createChemistryEngine } from '../src/data/index';
import { SUBSTANCE_MAP } from '../src/data/substances';
import { MAX_CHAIN_TICKS } from '../src/core/chemistry/types';
import { countAtoms, snapshotGrid } from '../src/core/board';
import { ChainReactionSystem } from '../src/core/chain';
import { EnvironmentSystem } from '../src/core/environment';
import { ReactionSystem } from '../src/core/reaction';
import { inertGrid, makeGrid, seededRng, setCell } from './helpers';

const engine = createChemistryEngine();
const compositionOf = (id: string) => SUBSTANCE_MAP[id]?.composition ?? {};
const ALL = engine.reactions.map((r) => r.id);

function emptyGrid(): string[][] {
  return Array.from({ length: 8 }, () => new Array<string>(8).fill('.'));
}

describe('ReactionSystem：反应执行、配比消耗、产物原位生成', () => {
  it('2H₂ + O₂ → 2H₂O：消耗 3 个反应物棋子、原位生成 2 个 H₂O、原子守恒、升温 220°C', () => {
    const grid = makeGrid([
      ['H2', 'O2', 'H2', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const before = countAtoms(grid, compositionOf);
    const inst = engine.findNextReaction(grid, env, { allowed: ALL, ambient: ['ignite'] });
    expect(inst?.reaction.id).toBe('h2_combustion');
    const exec = reactor.executeReaction(inst!, grid);

    expect(exec.consumed).toEqual({ H2: 2, O2: 1 });
    expect(exec.produced).toEqual({ H2O: 2 });
    expect(exec.reactantCells).toHaveLength(3);
    expect(exec.productCells).toHaveLength(2);

    const tiles = grid.flat().filter(Boolean).map((t) => t!.species);
    expect(tiles.filter((s) => s === 'H2O')).toHaveLength(2);
    expect(tiles.filter((s) => s === 'H2' || s === 'O2')).toHaveLength(0);
    expect(tiles).toHaveLength(2); // 3 个反应物格子中 2 个放产物，1 个腾空
    expect(countAtoms(grid, compositionOf)).toEqual(before);
    expect(env.tempAt(exec.center)).toBe(240);
    expect(exec.effects.some((e) => e.type === 'explosion')).toBe(true);
    expect(exec.effects.some((e) => e.type === 'heatwave')).toBe(true);
  });

  it('爆炸冲击会清除中心 1 格范围内的普通物质，但不会炸掉刚生成的产物', () => {
    const grid = inertGrid(8);
    setCell(grid, 3, 2, 'H2');
    setCell(grid, 3, 3, 'O2');
    setCell(grid, 3, 4, 'H2');
    setCell(grid, 2, 3, 'H2O');
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const inst = engine.findNextReaction(grid, env, { allowed: ALL, ambient: ['ignite'] });
    const exec = reactor.executeReaction(inst!, grid);
    expect(inst!.center).toEqual({ r: 3, c: 3 });
    expect(exec.clearedByBlast.some((c) => c.pos.r === 2 && c.pos.c === 3)).toBe(true);
    expect(grid[2][3]).toBeNull();
    expect(exec.produced.H2O).toBe(2);
    expect(grid.flat().filter((c) => c?.species === 'H2O')).toHaveLength(2);
  });

  it('Zn + 2HCl → ZnCl₂ + H₂：放热并释放电子，周围导体带电而绝缘体不带电', () => {
    const rows = emptyGrid();
    rows[3][3] = 'Zn';
    rows[3][2] = 'HCl';
    rows[3][4] = 'HCl';
    rows[4][3] = 'Na'; // 导体，位于中心 1 格内
    rows[2][3] = 'O2'; // 绝缘体
    const grid = makeGrid(rows);
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const before = countAtoms(grid, compositionOf);
    const inst = engine.findNextReaction(grid, env, { allowed: ALL, ambient: [] });
    expect(inst?.reaction.id).toBe('zn_hcl');
    const exec = reactor.executeReaction(inst!, grid);
    expect(exec.consumed).toEqual({ Zn: 1, HCl: 2 });
    expect(exec.produced).toEqual({ ZnCl2: 1, H2: 1 });
    expect(grid[4][3]?.charge).toBe(1);
    expect(grid[2][3]?.charge).toBe(0);
    expect(exec.chargedCells).toContainEqual({ r: 4, c: 3 });
    expect(countAtoms(grid, compositionOf)).toEqual(before);
    // 放热：腐蚀类反应升温小于爆炸
    expect(env.tempAt(exec.center)).toBe(110);
  });

  it('酸碱中和：HCl + NaOH → NaCl + H₂O，无爆炸清除，按 1:1 消耗', () => {
    const rows = emptyGrid();
    rows[4][2] = 'HCl';
    rows[4][3] = 'NaOH';
    rows[4][1] = 'H2O'; // 相邻普通物质不应被清除
    const grid = makeGrid(rows);
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const before = countAtoms(grid, compositionOf);
    const inst = engine.findNextReaction(grid, env, { allowed: ALL, ambient: [] });
    expect(inst?.reaction.id).toBe('neutralization_hcl');
    const exec = reactor.executeReaction(inst!, grid);
    expect(exec.consumed).toEqual({ HCl: 1, NaOH: 1 });
    expect(exec.produced).toEqual({ NaCl: 1, H2O: 1 });
    expect(exec.clearedByBlast).toHaveLength(0);
    expect(grid[4][1]?.species).toBe('H2O');
    expect(grid.flat().filter((c) => c?.species === 'NaCl')).toHaveLength(1);
    expect(grid.flat().filter((c) => c?.species === 'H2O')).toHaveLength(2);
    expect(countAtoms(grid, compositionOf)).toEqual(before);
    expect(env.tempAt(exec.center)).toBe(90);
  });

  it('Cl₂ + 2NaOH → NaCl + NaClO + H₂O：歧化反应 3 个棋子原位生成 3 个产物，原子守恒', () => {
    const rows = emptyGrid();
    rows[3][2] = 'Cl2';
    rows[3][3] = 'NaOH';
    rows[3][4] = 'NaOH';
    const grid = makeGrid(rows);
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const before = countAtoms(grid, compositionOf);
    const inst = engine.findNextReaction(grid, env, { allowed: ['cl2_naoh'], ambient: [] });
    expect(inst?.reaction.id).toBe('cl2_naoh');
    const exec = reactor.executeReaction(inst!, grid);
    expect(exec.consumed).toEqual({ Cl2: 1, NaOH: 2 });
    expect(exec.produced).toEqual({ NaCl: 1, NaClO: 1, H2O: 1 });
    expect(exec.productCells).toHaveLength(3);
    expect(exec.clearedByBlast).toHaveLength(0);
    expect(exec.effects.some((e) => e.type === 'disproportionation')).toBe(true);
    expect(env.tempAt(exec.center)).toBe(130);
    expect(countAtoms(grid, compositionOf)).toEqual(before);
    const species = grid.flat().filter(Boolean).map((t) => t!.species).sort();
    expect(species).toEqual(['H2O', 'NaCl', 'NaClO']);
  });

  it('H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O：严格按 1:2 化学计量消耗 3 个棋子生成 3 个棋子', () => {
    const rows = emptyGrid();
    rows[2][2] = 'H2SO4';
    rows[2][3] = 'NaOH';
    rows[3][2] = 'NaOH';
    const grid = makeGrid(rows);
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const before = countAtoms(grid, compositionOf);
    const inst = engine.findNextReaction(grid, env, { allowed: ALL, ambient: [] });
    expect(inst?.reaction.id).toBe('neutralization_h2so4');
    const exec = reactor.executeReaction(inst!, grid);
    expect(exec.consumed).toEqual({ H2SO4: 1, NaOH: 2 });
    expect(exec.produced).toEqual({ Na2SO4: 1, H2O: 2 });
    expect(exec.productCells).toHaveLength(3);
    expect(exec.clearedByBlast).toHaveLength(0);
    expect(countAtoms(grid, compositionOf)).toEqual(before);
  });

  it('核裂变道具：大范围清除普通物质并释放大量热', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 4, 'fission');
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const exec = reactor.detonateNuclear(grid, { r: 4, c: 4 });
    expect(exec?.kind).toBe('fission');
    expect(exec?.score).toBe(1500);
    expect(exec!.clearedByBlast.length).toBeGreaterThan(15);
    expect(grid[4][4]).toBeNull();
    expect(env.tempAt({ r: 4, c: 4 })).toBe(720);
    expect(exec!.effects.some((e) => e.type === 'nuclear-fission')).toBe(true);
  });

  it('核聚变道具：范围更大、升温更高，并引爆范围内的裂变核心', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 4, 'fusion');
    setCell(grid, 4, 6, 'fission'); // 距离 2，在聚变半径 4 内
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const exec = reactor.detonateNuclear(grid, { r: 4, c: 4 });
    expect(exec?.kind).toBe('fusion');
    expect(exec?.score).toBe(3000);
    expect(exec!.triggeredNuclei).toContainEqual({ r: 4, c: 6 });
    expect(env.tempAt({ r: 4, c: 4 })).toBe(1220);
    expect(grid[4][6]?.species).toBe('fission'); // 触发队列由连锁系统处理，本身暂留
  });
});

describe('EnvironmentSystem：电荷传播与电链', () => {
  it('电荷沿连通导体传播并放电清除整片导体，绝缘体中断电链且不带电', () => {
    const rows = emptyGrid();
    rows[2][2] = 'Na'; // 初始带电
    rows[2][3] = 'Zn';
    rows[2][4] = 'HCl';
    rows[1][3] = 'O2'; // 绝缘体，即使邻接带电导体也不参与
    rows[3][3] = 'H2O'; // 绝缘体
    const grid = makeGrid(rows, { charged: [[2, 2, 1]] });
    const env = new EnvironmentSystem(8);
    const res = env.spreadAndDischarge(grid, engine);
    expect(res.clusters).toHaveLength(1);
    expect(res.clusters[0].cells).toHaveLength(3);
    expect(res.cleared.map((c) => c.species).sort()).toEqual(['HCl', 'Na', 'Zn']);
    expect(grid[1][3]?.species).toBe('O2');
    expect(grid[1][3]?.charge).toBe(0);
    expect(grid[3][3]?.species).toBe('H2O');
    expect(grid[2][2]).toBeNull();
    expect(res.clusters[0].links.length).toBeGreaterThanOrEqual(2);
  });

  it('孤立的带电导体周围只有绝缘体时不放电，电荷保留', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 4, 'Zn', 1);
    const env = new EnvironmentSystem(8);
    const res = env.spreadAndDischarge(grid, engine);
    expect(res.clusters).toHaveLength(0);
    expect(grid[4][4]?.charge).toBe(1);
  });

  it('电荷释放器：相邻导体时自动消耗，并给相邻导体充电', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 4, 'chargeseed');
    setCell(grid, 4, 5, 'Zn');
    setCell(grid, 3, 4, 'O2');
    const env = new EnvironmentSystem(8);
    const act = env.activateNextProp(grid, engine);
    expect(act?.propId).toBe('chargeseed');
    expect(grid[4][4]).toBeNull();
    expect(grid[4][5]?.charge).toBe(1);
    expect(grid[3][4]?.charge).toBe(0);
  });

  it('低温包：相邻温度 ≥120°C 时消耗并大幅降温', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 4, 'coldpack');
    const env = new EnvironmentSystem(8);
    env.addHeat({ r: 4, c: 5 }, 300, 1);
    const before = env.tempAt({ r: 4, c: 5 });
    expect(before).toBeGreaterThanOrEqual(120);
    const act = env.activateNextProp(grid, engine);
    expect(act?.propId).toBe('coldpack');
    expect(grid[4][4]).toBeNull();
    expect(env.tempAt({ r: 4, c: 5 })).toBeLessThan(before);
    expect(env.tempAt({ r: 4, c: 5 })).toBeLessThan(120);
  });
});

describe('ChainReactionSystem：连锁、顺序、电链与终止', () => {
  // 使用不可匹配、不会自动反应的道具作为补充池，避免随机补充把测试命中在额外连锁上
  const pool = ['igniter'];

  it('氢气燃烧触发热量连锁，并引爆附近裂变核心、再触发聚变（完整反应链）', () => {
    const grid = inertGrid(8);
    // 铯 + 水反应簇：Cs(3,2) Cs(3,3) H2O(3,4) H2O(4,4)
    setCell(grid, 3, 2, 'Cs');
    setCell(grid, 3, 3, 'Cs');
    setCell(grid, 3, 4, 'H2O');
    setCell(grid, 4, 4, 'H2O');
    setCell(grid, 2, 3, 'fusion'); // 距中心 1 格：吸热后 ≥350°C
    setCell(grid, 2, 4, 'fission');
    const env = new EnvironmentSystem(8);
    const chain = new ChainReactionSystem(engine, env);
    const outcome = chain.run(grid, { pool, allowedReactions: ['cs_water'], ambientConditions: [] }, seededRng(7), null);

    expect(outcome.reactionRecords[0].reactionId).toBe('cs_water');
    expect(outcome.reactionRecords[0].chained).toBe(false);
    expect(outcome.nuclear.fission).toBeGreaterThanOrEqual(1);
    expect(outcome.nuclear.fusion).toBeGreaterThanOrEqual(1);
    expect(outcome.maxChain).toBeGreaterThanOrEqual(3);
    expect(outcome.frames.length).toBeGreaterThan(0);
    expect(outcome.frames[outcome.frames.length - 1].action.kind).toBe('settle');
    // 结束后的棋盘已补满，没有残留空洞
    for (const row of grid) for (const cell of row) expect(cell).not.toBeNull();
  });

  it('氢气爆炸的冲击波可以引爆 1 格内的裂变核心形成连锁', () => {
    const grid = inertGrid(8);
    setCell(grid, 3, 2, 'H2');
    setCell(grid, 3, 3, 'O2');
    setCell(grid, 3, 4, 'H2');
    setCell(grid, 2, 3, 'fission');
    const env = new EnvironmentSystem(8);
    const chain = new ChainReactionSystem(engine, env);
    const outcome = chain.run(
      grid,
      { pool, allowedReactions: ['h2_combustion'], ambientConditions: ['ignite'] },
      seededRng(3),
      { r: 3, c: 4 }
    );
    expect(outcome.reactionRecords.some((r) => r.reactionId === 'h2_combustion')).toBe(true);
    expect(outcome.nuclear.fission).toBeGreaterThanOrEqual(1);
    expect(outcome.maxChain).toBeGreaterThanOrEqual(2);
    expect(outcome.frames.some((f) => f.action.kind === 'nuclear')).toBe(true);
  });

  it('锌与盐酸释放电子后，相邻导体被电链一起清除', () => {
    const grid = inertGrid(8);
    setCell(grid, 3, 2, 'HCl');
    setCell(grid, 3, 3, 'Zn');
    setCell(grid, 3, 4, 'HCl');
    setCell(grid, 2, 3, 'Na'); // 与反应中心相邻，被注入电荷
    setCell(grid, 1, 3, 'Zn'); // 与 Na 相邻的导体：电荷洪泛后形成 2 格电链
    setCell(grid, 4, 3, 'C'); // 另一个被注入电荷的孤立导体
    const env = new EnvironmentSystem(8);
    const chain = new ChainReactionSystem(engine, env);
    const outcome = chain.run(grid, { pool, allowedReactions: ['zn_hcl'], ambientConditions: [] }, seededRng(5), null);
    expect(outcome.reactionRecords.some((r) => r.reactionId === 'zn_hcl')).toBe(true);
    expect(outcome.electricChains).toBeGreaterThanOrEqual(1);
    expect(outcome.frames.some((f) => f.action.kind === 'electric')).toBe(true);
    expect(outcome.maxChain).toBeGreaterThanOrEqual(2);
    expect(outcome.cleared.Na).toBeGreaterThanOrEqual(1);
  });

  it('连锁有明确终止：同一反应单步最多触发 maxPerMove 次，帧序列有限且以 settle 结束', () => {
    const rows: string[][] = [];
    for (let r = 0; r < 8; r += 1) {
      const row: string[] = [];
      for (let c = 0; c < 8; c += 1) {
        if (r % 2 === 0) row.push(['H2', 'O2', 'H2', 'O2'][c % 4]);
        else row.push(['NaCl', 'CO2'][c % 2]);
      }
      rows.push(row);
    }
    const grid = makeGrid(rows);
    const env = new EnvironmentSystem(8);
    const chain = new ChainReactionSystem(engine, env);
    const outcome = chain.run(
      grid,
      { pool, allowedReactions: ['h2_combustion'], ambientConditions: ['ignite'] },
      seededRng(13),
      null
    );
    const h2Runs = outcome.reactionRecords.filter((r) => r.reactionId === 'h2_combustion').length;
    expect(h2Runs).toBeGreaterThan(0);
    expect(h2Runs).toBeLessThanOrEqual(engine.getReaction('h2_combustion')!.maxPerMove);
    expect(outcome.frames.length).toBeLessThan(MAX_CHAIN_TICKS * 2);
    expect(outcome.frames[outcome.frames.length - 1].action.kind).toBe('settle');
    expect(outcome.hitTickLimit).toBe(false);
    for (const row of grid) for (const cell of row) expect(cell).not.toBeNull();
    // 帧中的棋盘快照是独立副本
    const firstFrame = outcome.frames[0].grid;
    expect(JSON.stringify(snapshotGrid(grid))).not.toBe(JSON.stringify(firstFrame));
  });

  it('核反应单步上限：即使周围堆满裂变核心，也不会无限核爆', () => {
    const grid = inertGrid(8);
    setCell(grid, 3, 2, 'H2');
    setCell(grid, 3, 3, 'O2');
    setCell(grid, 3, 4, 'H2');
    for (let r = 1; r <= 5; r += 1) {
      for (let c = 1; c <= 5; c += 1) {
        if (grid[r][c] && !(r === 3 && c >= 2 && c <= 4)) {
          setCell(grid, r, c, 'fission');
        }
      }
    }
    const env = new EnvironmentSystem(8);
    const chain = new ChainReactionSystem(engine, env);
    const outcome = chain.run(
      grid,
      { pool: ['fission', 'fusion', 'igniter'], allowedReactions: ['h2_combustion'], ambientConditions: ['ignite'] },
      seededRng(17),
      null
    );
    expect(outcome.nuclear.fission + outcome.nuclear.fusion).toBeLessThanOrEqual(5);
    expect(outcome.frames.length).toBeLessThan(MAX_CHAIN_TICKS * 2);
    expect(outcome.frames[outcome.frames.length - 1].action.kind).toBe('settle');
  });

  it('电链触发范围：爆炸中心旁边的裂变核心被加入触发队列并继续连锁', () => {
    const grid = inertGrid(8);
    setCell(grid, 4, 3, 'fission'); // 第一个核心
    setCell(grid, 4, 5, 'fission'); // 距离 2，在裂变半径 3 内
    const env = new EnvironmentSystem(8);
    const reactor = new ReactionSystem(engine, env);
    const exec = reactor.detonateNuclear(grid, { r: 4, c: 3 });
    expect(exec?.triggeredNuclei).toContainEqual({ r: 4, c: 5 });
    const second = reactor.detonateNuclear(grid, { r: 4, c: 5 });
    expect(second?.kind).toBe('fission');
  });
});
