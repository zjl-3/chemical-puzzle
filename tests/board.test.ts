import { describe, expect, it } from 'vitest';
import {
  collapseAndRefill,
  createBoard,
  findMatches,
  gridFromRows,
  hasValidMove,
  isAdjacent,
  mulberry32,
  resolveCascades,
  scoreCascadeStep,
  shuffleBoard,
  swapCells,
  wouldSwapCreateMatch,
  type NullableGrid
} from '../src/core/board';
import { seqRng } from './helpers';

const EL = ['H', 'O', 'C', 'N'];
const EL6 = ['H', 'O', 'C', 'N', 'Na', 'Cl'];

function fullBoard(grid: string[][]): NullableGrid {
  return grid.map((row) => row.map((cell) => cell));
}

describe('棋盘生成', () => {
  it('初始棋盘无任何三连，且至少存在一步有效交换', () => {
    for (const elements of [EL, EL6, ['H', 'O', 'C']]) {
      for (let seed = 1; seed <= 12; seed += 1) {
        const grid = createBoard(mulberry32(seed * 977), elements);
        expect(grid).toHaveLength(8);
        expect(grid.every((row) => row.length === 8)).toBe(true);
        expect(findMatches(grid).cells).toEqual([]);
        expect(hasValidMove(grid)).toBe(true);
        for (const row of grid) for (const cell of row) expect(elements).toContain(cell);
      }
    }
  });

  it('相同种子生成相同棋盘，不同种子不同', () => {
    const a = createBoard(mulberry32(42), EL);
    const b = createBoard(mulberry32(42), EL);
    const c = createBoard(mulberry32(43), EL);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('元素种类少于 3 时拒绝生成', () => {
    expect(() => createBoard(mulberry32(1), ['H', 'O'])).toThrow();
  });
});

describe('匹配检测', () => {
  it('识别横向三个相同元素', () => {
    const grid = gridFromRows(['H H H O', 'O C N H', 'N O C N', 'C H O C']);
    const result = findMatches(grid);
    expect(result.runs).toHaveLength(1);
    expect(result.cells).toEqual([{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }]);
    expect(result.runs[0].orientation).toBe('h');
  });

  it('识别纵向三个相同元素', () => {
    const grid = gridFromRows(['H O C N', 'H C O H', 'H O N C', 'O N C O']);
    const result = findMatches(grid);
    expect(result.runs).toHaveLength(1);
    expect(result.runs[0].orientation).toBe('v');
    expect(result.cells).toEqual([{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 2, c: 0 }]);
  });

  it('L / T 形交叉匹配的格子只计一次', () => {
    const grid = gridFromRows(['H C N C H', 'C N O N C', 'N O O O N', 'C N O N C', 'H C N C H']);
    const result = findMatches(grid);
    expect(result.runs).toHaveLength(2);
    expect(result.cells).toHaveLength(5);
  });

  it('4 连与 5 连会被完整识别', () => {
    const grid = gridFromRows(['H H H H O', 'O C N C O', 'N O C N C', 'C H O C N', 'O N C O H']);
    const result = findMatches(grid);
    expect(result.cells).toHaveLength(4);
    expect(result.runs[0].cells).toHaveLength(4);
  });

  it('无三连的棋盘返回空结果', () => {
    const grid = gridFromRows(['H O C N', 'O C N H', 'C N H O', 'N H O C']);
    expect(findMatches(grid).cells).toEqual([]);
  });
});

describe('交换规则', () => {
  it('相邻判定与交换', () => {
    expect(isAdjacent({ r: 1, c: 1 }, { r: 1, c: 2 })).toBe(true);
    expect(isAdjacent({ r: 1, c: 1 }, { r: 2, c: 1 })).toBe(true);
    expect(isAdjacent({ r: 1, c: 1 }, { r: 1, c: 1 })).toBe(false);
    expect(isAdjacent({ r: 1, c: 1 }, { r: 2, c: 2 })).toBe(false);

    const grid = gridFromRows(['H O', 'C N']);
    swapCells(grid, { r: 0, c: 0 }, { r: 0, c: 1 });
    expect(grid[0]).toEqual(['O', 'H']);
  });

  it('wouldSwapCreateMatch 判断交换后能否成三，且不改变原棋盘', () => {
    const grid = gridFromRows(['H H O H', 'O C N O', 'C N O C', 'N O C N']);
    const snapshot = grid.map((row) => row.slice());

    expect(wouldSwapCreateMatch(grid, { r: 0, c: 2 }, { r: 0, c: 3 })).toBe(true);
    expect(grid).toEqual(snapshot);

    // 交换两个相同的 H 不会产生新匹配
    expect(wouldSwapCreateMatch(grid, { r: 0, c: 0 }, { r: 0, c: 1 })).toBe(false);
    expect(grid).toEqual(snapshot);

    // 无效交换后回退
    swapCells(grid, { r: 0, c: 0 }, { r: 0, c: 1 });
    expect(grid).toEqual(snapshot);
  });
});

describe('下落与补充', () => {
  it('消除后元素向下压实、顶部补充新元素，并给出下落与生成记录', () => {
    const nullable: NullableGrid = [
      [null, null, 'O'],
      [null, 'C', null],
      ['H', null, null],
      ['N', 'O', null]
    ];
    const result = collapseAndRefill(nullable, seqRng([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]), EL);

    // 每列：col0 原有 N、H；col1 原有 O、C；col2 原有 O。
    // 下落后：col0 = [H, H, H, N]；col1 = [O, O, C, O]；col2 = [H, C, C, O]
    expect(result.grid).toEqual([
      ['H', 'O', 'H'],
      ['H', 'O', 'C'],
      ['H', 'C', 'C'],
      ['N', 'O', 'O']
    ]);

    // 原有元素（H、C、N、O、C、O 共 6 个）全部保留，且同列相对顺序不变
    expect(result.spawned).toHaveLength(7);
    for (const s of result.spawned) expect(EL).toContain(s.symbol);

    expect(result.falls).toEqual(
      expect.arrayContaining([
        { from: { r: 1, c: 1 }, to: { r: 2, c: 1 }, symbol: 'C' },
        { from: { r: 0, c: 2 }, to: { r: 3, c: 2 }, symbol: 'O' }
      ])
    );
    expect(result.falls).toHaveLength(2);
    // 所有下落源与目标不冲突
    for (const f of result.falls) {
      expect(f.to.r).toBeGreaterThan(f.from.r);
      expect(result.grid[f.to.r][f.to.c]).toBe(f.symbol);
    }
  });

  it('没有空洞时不下落也不生成', () => {
    const grid = gridFromRows(['H O C', 'O C H', 'C H O']);
    const result = collapseAndRefill(fullBoard(grid), mulberry32(1), EL);
    expect(result.falls).toEqual([]);
    expect(result.spawned).toEqual([]);
    expect(result.grid).toEqual(grid);
  });
});

describe('连续匹配（级联）', () => {
  it('消除后下落的元素会与新补充的元素形成新的匹配并继续消除', () => {
    // 初始仅第 3 行 c0-c2 有 H H H。
    // 用固定随机序列控制补充：第一步顶部补 N（形成新的 N N N），第二步补 C / O / N 后不再匹配。
    const grid = gridFromRows(['H H H O', 'O N C N', 'N C O C', 'C O N O']);
    const rng = seqRng([0, 0, 0, 0.8, 0.55, 0.1]);
    const { steps, finalGrid } = resolveCascades(grid, rng, ['N', 'H', 'O', 'C'], 10);

    expect(steps).toHaveLength(2);
    expect(steps[0].cleared.map((t) => t.symbol)).toEqual(['H', 'H', 'H']);
    expect(steps[1].cleared.map((t) => t.symbol)).toEqual(['N', 'N', 'N']);
    expect(steps[1].runs[0].orientation).toBe('h');

    expect(steps[0].grid[0]).toEqual(['N', 'N', 'N', 'O']);
    expect(finalGrid).toEqual([
      ['C', 'O', 'N', 'O'],
      ['O', 'N', 'C', 'N'],
      ['N', 'C', 'O', 'C'],
      ['C', 'O', 'N', 'O']
    ]);
    expect(findMatches(finalGrid).cells).toEqual([]);
  });

  it('级联次数受 maxSteps 上限保护（异常情况下不会死循环）', () => {
    const grid = gridFromRows(['H H H O', 'O N C N', 'N C O C', 'C O N O']);
    const { steps, finalGrid } = resolveCascades(grid, () => 0, ['N', 'H', 'O', 'C'], 5);
    expect(steps).toHaveLength(5);
    expect(findMatches(finalGrid).cells.length).toBeGreaterThan(0);
  });

  it('没有匹配时步骤为空且棋盘不变', () => {
    const grid = gridFromRows(['H O C N', 'O C N H', 'C N H O', 'N H O C']);
    const { steps, finalGrid } = resolveCascades(grid, mulberry32(3), EL);
    expect(steps).toEqual([]);
    expect(finalGrid).toEqual(grid);
  });

  it('消除步数越多连击倍率越高，长连线有额外加分', () => {
    const grid = gridFromRows(['H H H O', 'O N C N', 'N C O C', 'C O N O']);
    const { steps } = resolveCascades(grid, seqRng([0, 0, 0, 0.8, 0.55, 0.1]), ['N', 'H', 'O', 'C'], 10);
    expect(scoreCascadeStep(steps[0], 0)).toBe(30);
    expect(scoreCascadeStep(steps[1], 1)).toBe(45);
    expect(scoreCascadeStep(steps[1], 2)).toBe(60);

    const fourRun = { ...steps[0], cleared: [...steps[0].cleared, { r: 0, c: 3, symbol: 'H' }], runs: [{ orientation: 'h' as const, symbol: 'H', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }] }] };
    expect(scoreCascadeStep(fourRun, 0)).toBe(50);
  });
});

describe('死局检测与洗牌', () => {
  const dead = gridFromRows(['A A B B', 'A A B B', 'C C D D', 'C C D D']);

  it('没有任何有效交换的棋盘被识别为死局', () => {
    expect(findMatches(dead).cells).toEqual([]);
    expect(hasValidMove(dead)).toBe(false);
  });

  it('存在有效交换的棋盘不被判定为死局', () => {
    const alive = gridFromRows(['H H O H', 'O C N O', 'C N O C', 'N O C N']);
    expect(hasValidMove(alive)).toBe(true);
  });

  it('洗牌后无三连且保证有解', () => {
    const shuffled = shuffleBoard(dead, mulberry32(7), ['A', 'B', 'C', 'D']);
    expect(shuffled).toHaveLength(4);
    expect(shuffled.every((row) => row.length === 4)).toBe(true);
    expect(findMatches(shuffled).cells).toEqual([]);
    expect(hasValidMove(shuffled)).toBe(true);
    const count = (g: string[][]) => g.flat().sort().join('');
    expect(count(shuffled)).toBe(count(dead));
  });
});

describe('随机对局压力测试（棋盘始终可玩）', () => {
  it('3 个种子各模拟 40 步：每步都能消除、棋盘保持完整且结算后无残留三连', () => {
    for (const seed of [11, 2024, 98765]) {
      let grid = createBoard(mulberry32(seed), EL6);
      const rng = mulberry32(seed + 1);
      for (let move = 0; move < 40; move += 1) {
        if (!hasValidMove(grid)) grid = shuffleBoard(grid, rng, EL6);
        expect(hasValidMove(grid)).toBe(true);

        // 寻找一步有效交换
        let found: { r1: number; c1: number; r2: number; c2: number } | null = null;
        for (let r = 0; r < 8 && !found; r += 1) {
          for (let c = 0; c < 8 && !found; c += 1) {
            if (c + 1 < 8 && wouldSwapCreateMatch(grid, { r, c }, { r, c: c + 1 })) {
              found = { r1: r, c1: c, r2: r, c2: c + 1 };
            } else if (r + 1 < 8 && wouldSwapCreateMatch(grid, { r, c }, { r: r + 1, c })) {
              found = { r1: r, c1: c, r2: r + 1, c2: c };
            }
          }
        }
        expect(found).not.toBeNull();
        const working = grid.map((row) => row.slice());
        swapCells(working, { r: found!.r1, c: found!.c1 }, { r: found!.r2, c: found!.c2 });
        const { steps, finalGrid } = resolveCascades(working, rng, EL6);
        expect(steps.length).toBeGreaterThanOrEqual(1);
        expect(steps[0].cleared.length).toBeGreaterThanOrEqual(3);
        expect(finalGrid).toHaveLength(8);
        for (const row of finalGrid) {
          expect(row).toHaveLength(8);
          for (const cell of row) expect(EL6).toContain(cell);
        }
        expect(findMatches(finalGrid).cells).toEqual([]);
        grid = finalGrid;
      }
    }
  });
});
