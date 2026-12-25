/**
 * 棋盘核心逻辑（纯函数，不依赖 Phaser / DOM）。
 * 8×8 三消棋盘：生成（无初始三连、保底有解）、匹配检测、相邻交换、无效交换回退、
 * 消除、下落补充、连续匹配（级联）、死局检测与洗牌。
 */
export type Grid = string[][];
export type NullableGrid = (string | null)[][];
export type Rng = () => number;

export interface Pos {
  r: number;
  c: number;
}

export interface Run {
  orientation: 'h' | 'v';
  symbol: string;
  cells: Pos[];
}

export interface MatchResult {
  runs: Run[];
  cells: Pos[];
}

export interface Fall {
  from: Pos;
  to: Pos;
  symbol: string;
}

export interface Spawn {
  r: number;
  c: number;
  symbol: string;
}

export interface CollapseResult {
  grid: Grid;
  falls: Fall[];
  spawned: Spawn[];
}

export interface ClearedTile extends Pos {
  symbol: string;
}

export interface CascadeStep {
  cleared: ClearedTile[];
  falls: Fall[];
  spawned: Spawn[];
  runs: Run[];
  /** 本步补充完成后的棋盘 */
  grid: Grid;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export function posKey(p: Pos): string {
  return `${p.r},${p.c}`;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

export function inBounds(grid: Grid, p: Pos): boolean {
  return p.r >= 0 && p.r < grid.length && p.c >= 0 && p.c < (grid[0]?.length ?? 0);
}

export function isAdjacent(a: Pos, b: Pos): boolean {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice());
}

export function swapCells(grid: Grid, a: Pos, b: Pos): void {
  const tmp = grid[a.r][a.c];
  grid[a.r][a.c] = grid[b.r][b.c];
  grid[b.r][b.c] = tmp;
}

/** 找出横向或纵向连续 3 个及以上的同种元素 */
export function findMatches(grid: Grid): MatchResult {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const runs: Run[] = [];

  for (let r = 0; r < rows; r += 1) {
    let c = 0;
    while (c < cols) {
      const symbol = grid[r][c];
      if (!symbol) {
        c += 1;
        continue;
      }
      let end = c;
      while (end + 1 < cols && grid[r][end + 1] === symbol) end += 1;
      if (end - c + 1 >= 3) {
        const cells: Pos[] = [];
        for (let k = c; k <= end; k += 1) cells.push({ r, c: k });
        runs.push({ orientation: 'h', symbol, cells });
      }
      c = end + 1;
    }
  }

  for (let c = 0; c < cols; c += 1) {
    let r = 0;
    while (r < rows) {
      const symbol = grid[r][c];
      if (!symbol) {
        r += 1;
        continue;
      }
      let end = r;
      while (end + 1 < rows && grid[end + 1][c] === symbol) end += 1;
      if (end - r + 1 >= 3) {
        const cells: Pos[] = [];
        for (let k = r; k <= end; k += 1) cells.push({ r: k, c });
        runs.push({ orientation: 'v', symbol, cells });
      }
      r = end + 1;
    }
  }

  const seen = new Set<number>();
  const cells: Pos[] = [];
  for (const run of runs) {
    for (const cell of run.cells) {
      const key = cell.r * cols + cell.c;
      if (!seen.has(key)) {
        seen.add(key);
        cells.push(cell);
      }
    }
  }
  cells.sort((a, b) => a.r - b.r || a.c - b.c);
  return { runs, cells };
}

/** 交换 a、b 后是否会产生三连（会立即还原棋盘，不改变原状态） */
export function wouldSwapCreateMatch(grid: Grid, a: Pos, b: Pos): boolean {
  if (!inBounds(grid, a) || !inBounds(grid, b)) return false;
  swapCells(grid, a, b);
  const matched = findMatches(grid).cells.length > 0;
  swapCells(grid, a, b);
  return matched;
}

/** 是否存在至少一步有效交换（死局检测） */
export function hasValidMove(grid: Grid): boolean {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (c + 1 < cols) {
        if (grid[r][c] !== grid[r][c + 1] && wouldSwapCreateMatch(grid, { r, c }, { r, c: c + 1 })) {
          return true;
        }
      }
      if (r + 1 < rows) {
        if (grid[r][c] !== grid[r + 1][c] && wouldSwapCreateMatch(grid, { r, c }, { r: r + 1, c })) {
          return true;
        }
      }
    }
  }
  return false;
}

function createsMatchAt(grid: Grid, r: number, c: number, symbol: string): boolean {
  if (c >= 2 && grid[r][c - 1] === symbol && grid[r][c - 2] === symbol) return true;
  if (r >= 2 && grid[r - 1][c] === symbol && grid[r - 2][c] === symbol) return true;
  return false;
}

function pick(rng: Rng, list: string[]): string {
  const index = Math.min(list.length - 1, Math.floor(rng() * list.length));
  return list[index];
}

/** 生成一个无初始三连、且至少存在一步有效交换的棋盘 */
export function createBoard(rng: Rng, elements: string[], size = 8): Grid {
  if (elements.length < 3) throw new Error('棋盘至少需要 3 种元素');
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const grid: Grid = Array.from({ length: size }, () => new Array<string>(size).fill(''));
    let placed = true;
    for (let r = 0; r < size && placed; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const options = elements.filter((el) => !createsMatchAt(grid, r, c, el));
        if (!options.length) {
          placed = false;
          break;
        }
        grid[r][c] = pick(rng, options);
      }
    }
    if (placed && hasValidMove(grid)) return grid;
  }
  throw new Error('无法生成有效棋盘');
}

/**
 * 消除后下落并补充新元素：
 * 每列保留原有元素并向下压实，空出的顶部用新随机元素补齐。
 */
export function collapseAndRefill(nullable: NullableGrid, rng: Rng, elements: string[]): CollapseResult {
  const rows = nullable.length;
  const cols = rows ? nullable[0].length : 0;
  const grid: Grid = Array.from({ length: rows }, () => new Array<string>(cols).fill(''));
  const falls: Fall[] = [];
  const spawned: Spawn[] = [];
  for (let c = 0; c < cols; c += 1) {
    const existing: Array<{ from: number; symbol: string }> = [];
    for (let r = rows - 1; r >= 0; r -= 1) {
      const symbol = nullable[r][c];
      if (symbol !== null && symbol !== undefined) existing.push({ from: r, symbol });
    }
    let target = rows - 1;
    for (const item of existing) {
      grid[target][c] = item.symbol;
      if (item.from !== target) {
        falls.push({ from: { r: item.from, c }, to: { r: target, c }, symbol: item.symbol });
      }
      target -= 1;
    }
    for (let r = target; r >= 0; r -= 1) {
      const symbol = pick(rng, elements);
      grid[r][c] = symbol;
      spawned.push({ r, c, symbol });
    }
  }
  return { grid, falls, spawned };
}

/** 洗牌：尽量保留现有元素的多重集合，重排到“无三连且有解”的布局 */
export function shuffleBoard(grid: Grid, rng: Rng, elements: string[]): Grid {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const flat: string[] = [];
  for (const row of grid) for (const cell of row) flat.push(cell);

  for (let attempt = 0; attempt < 300; attempt += 1) {
    for (let i = flat.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [flat[i], flat[j]] = [flat[j], flat[i]];
    }
    const candidate: Grid = [];
    for (let r = 0; r < rows; r += 1) candidate.push(flat.slice(r * cols, (r + 1) * cols));
    if (findMatches(candidate).cells.length === 0 && hasValidMove(candidate)) return candidate;
  }
  return createBoard(rng, elements, rows);
}

/**
 * 连续匹配解算：反复“消除 → 下落补充 → 再检测”，返回每一步的动画数据与最终棋盘。
 */
export function resolveCascades(
  startGrid: Grid,
  rng: Rng,
  elements: string[],
  maxSteps = 30
): { steps: CascadeStep[]; finalGrid: Grid } {
  let current = cloneGrid(startGrid);
  const steps: CascadeStep[] = [];
  for (let i = 0; i < maxSteps; i += 1) {
    const matches = findMatches(current);
    if (!matches.cells.length) break;
    const cleared: ClearedTile[] = matches.cells.map((p) => ({
      r: p.r,
      c: p.c,
      symbol: current[p.r][p.c]
    }));
    const nullable: NullableGrid = current.map((row) => row.slice());
    for (const tile of cleared) nullable[tile.r][tile.c] = null;
    const { grid, falls, spawned } = collapseAndRefill(nullable, rng, elements);
    steps.push({ cleared, falls, spawned, runs: matches.runs, grid });
    current = grid;
  }
  return { steps, finalGrid: current };
}

/** 单步消除得分：基础 10 分/格；超过 3 个的连线每多 1 个 +10；连击步数带来 50% 递增倍率 */
export function scoreCascadeStep(step: CascadeStep, stepIndex: number): number {
  const extra = step.runs.reduce((sum, run) => sum + Math.max(0, run.cells.length - 3) * 10, 0);
  const base = step.cleared.length * 10 + extra;
  const multiplier = 1 + stepIndex * 0.5;
  return Math.round(base * multiplier);
}

/** 供测试/调试使用：把按空格分隔的字符串数组转换为棋盘 */
export function gridFromRows(rows: string[]): Grid {
  return rows.map((row) => row.trim().split(/\s+/));
}
