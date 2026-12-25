/**
 * BoardSystem —— 棋盘实体与网格算法（纯函数，不依赖 Phaser / DOM）。
 * 棋盘上的每个格子存放 Tile（物质棋子，带唯一 uid 与电荷层数）或 null。
 * 负责：棋盘生成（无初始三连、保底有解）、匹配检测、相邻交换、
 * 重力下落与补充、快照生成、死局洗牌。
 */
import type { BoardSnapshot, Cell, Pos, Tile, TileGrid } from './chemistry/types';

export const SIZE = 8;
export type Rng = () => number;
export type IsMatchable = (species: string) => boolean;

let nextUid = 1;

export function createTile(species: string, charge = 0): Tile {
  return { uid: nextUid++, species, charge };
}

/** 测试辅助：重置 uid 计数器 */
export function resetTileUid(seed = 1): void {
  nextUid = seed;
}

export function posKey(p: Pos): string {
  return `${p.r},${p.c}`;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

export function inBounds(grid: unknown[][], p: Pos): boolean {
  return p.r >= 0 && p.r < grid.length && p.c >= 0 && p.c < (grid[0]?.length ?? 0);
}

export function isAdjacent(a: Pos, b: Pos): boolean {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
}

export function neighbors(grid: unknown[][], p: Pos): Pos[] {
  const out: Pos[] = [];
  const dirs: Pos[] = [
    { r: -1, c: 0 },
    { r: 1, c: 0 },
    { r: 0, c: -1 },
    { r: 0, c: 1 }
  ];
  for (const d of dirs) {
    const q = { r: p.r + d.r, c: p.c + d.c };
    if (inBounds(grid, q)) out.push(q);
  }
  return out;
}

/** 所有曼哈顿距离 ≤ radius 的格子（含中心） */
export function cellsInRadius(grid: unknown[][], center: Pos, radius: number): Pos[] {
  const out: Pos[] = [];
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  for (let r = Math.max(0, center.r - radius); r <= Math.min(rows - 1, center.r + radius); r += 1) {
    for (let c = Math.max(0, center.c - radius); c <= Math.min(cols - 1, center.c + radius); c += 1) {
      if (Math.abs(r - center.r) + Math.abs(c - center.c) <= radius) out.push({ r, c });
    }
  }
  return out;
}

/** 克隆棋盘（深拷贝 Tile 对象） */
export function cloneGrid(grid: TileGrid): TileGrid {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

/** 生成用于渲染差分与测试断言的只读快照 */
export function snapshotGrid(grid: TileGrid): BoardSnapshot {
  return grid.map((row) =>
    row.map((cell) => (cell ? { uid: cell.uid, species: cell.species, charge: cell.charge } : null))
  );
}

/** 统计棋盘上每种物质的数量（每个棋子按 1 计） */
export function countSpecies(grid: TileGrid): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of grid) {
    for (const cell of row) {
      if (!cell) continue;
      counts[cell.species] = (counts[cell.species] ?? 0) + 1;
    }
  }
  return counts;
}

/** 统计棋盘上元素原子的总数（按物质组成的原子数加权，用于守恒测试） */
export function countAtoms(grid: TileGrid, compositionOf: (species: string) => Record<string, number>): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const row of grid) {
    for (const cell of row) {
      if (!cell) continue;
      const comp = compositionOf(cell.species);
      for (const [el, n] of Object.entries(comp)) totals[el] = (totals[el] ?? 0) + n;
    }
  }
  return totals;
}

export function swapCells(grid: TileGrid, a: Pos, b: Pos): void {
  const tmp = grid[a.r][a.c];
  grid[a.r][a.c] = grid[b.r][b.c];
  grid[b.r][b.c] = tmp;
}

export interface Run {
  orientation: 'h' | 'v';
  species: string;
  cells: Pos[];
}

export interface MatchResult {
  runs: Run[];
  cells: Pos[];
}

/**
 * MatchSystem 基础检测：找出横向或纵向连续 3 个及以上相同且可匹配的物质棋子。
 */
export function findMatches(grid: TileGrid, isMatchable: IsMatchable): MatchResult {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const runs: Run[] = [];
  const allowed = (cell: Cell): cell is Tile => !!cell && isMatchable(cell.species);

  for (let r = 0; r < rows; r += 1) {
    let c = 0;
    while (c < cols) {
      const cell = grid[r][c];
      if (!allowed(cell)) {
        c += 1;
        continue;
      }
      const species = cell.species;
      let end = c;
      while (end + 1 < cols && allowed(grid[r][end + 1]) && grid[r][end + 1]!.species === species) end += 1;
      if (end - c + 1 >= 3) {
        const cells: Pos[] = [];
        for (let k = c; k <= end; k += 1) cells.push({ r, c: k });
        runs.push({ orientation: 'h', species, cells });
      }
      c = end + 1;
    }
  }

  for (let c = 0; c < cols; c += 1) {
    let r = 0;
    while (r < rows) {
      const cell = grid[r][c];
      if (!allowed(cell)) {
        r += 1;
        continue;
      }
      const species = cell.species;
      let end = r;
      while (end + 1 < rows && allowed(grid[end + 1][c]) && grid[end + 1][c]!.species === species) end += 1;
      if (end - r + 1 >= 3) {
        const cells: Pos[] = [];
        for (let k = r; k <= end; k += 1) cells.push({ r: k, c });
        runs.push({ orientation: 'v', species, cells });
      }
      r = end + 1;
    }
  }

  const seen = new Set<string>();
  const cells: Pos[] = [];
  for (const run of runs) {
    for (const cell of run.cells) {
      const key = posKey(cell);
      if (!seen.has(key)) {
        seen.add(key);
        cells.push(cell);
      }
    }
  }
  cells.sort((a, b) => a.r - b.r || a.c - b.c);
  return { runs, cells };
}

/** 交换 a、b 后是否立即产生匹配（会还原棋盘） */
export function wouldSwapCreateMatch(grid: TileGrid, a: Pos, b: Pos, isMatchable: IsMatchable): boolean {
  if (!inBounds(grid, a) || !inBounds(grid, b)) return false;
  const ta = grid[a.r][a.c];
  const tb = grid[b.r][b.c];
  if (!ta || !tb || ta.species === tb.species) return false;
  swapCells(grid, a, b);
  const matched = findMatches(grid, isMatchable).cells.length > 0;
  swapCells(grid, a, b);
  return matched;
}

/** 是否存在至少一步能产生三消的交换 */
export function hasValidMatchMove(grid: TileGrid, isMatchable: IsMatchable): boolean {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (c + 1 < cols && wouldSwapCreateMatch(grid, { r, c }, { r, c: c + 1 }, isMatchable)) return true;
      if (r + 1 < rows && wouldSwapCreateMatch(grid, { r, c }, { r: r + 1, c }, isMatchable)) return true;
    }
  }
  return false;
}

function createsMatchAt(grid: TileGrid, r: number, c: number, species: string, isMatchable: IsMatchable): boolean {
  if (!isMatchable(species)) return false;
  const same = (cell: Cell): boolean => !!cell && cell.species === species;
  if (c >= 2 && same(grid[r][c - 1]) && same(grid[r][c - 2])) return true;
  if (r >= 2 && same(grid[r - 1][c]) && same(grid[r - 2][c])) return true;
  return false;
}

function pick(rng: Rng, list: string[]): string {
  const index = Math.min(list.length - 1, Math.floor(rng() * list.length));
  return list[index];
}

/**
 * 生成 8×8 棋盘：无初始三连，且存在至少一步有效三消交换（若池中可匹配物质不足 3 种则尽量保证）。
 */
export function createBoard(
  rng: Rng,
  pool: string[],
  isMatchable: IsMatchable,
  size = SIZE,
  canPlace?: (grid: TileGrid, r: number, c: number, species: string) => boolean,
  attempts = 260
): TileGrid {
  if (!pool.length) throw new Error('棋盘生成池不能为空');
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const grid: TileGrid = Array.from({ length: size }, () => new Array<Cell>(size).fill(null));
    let placed = true;
    for (let r = 0; r < size && placed; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const options = pool.filter((species) => !createsMatchAt(grid, r, c, species, isMatchable));
        if (!options.length) {
          // 当前位置放置任何池中物质都会立刻形成三连：放弃本次生成并重试
          placed = false;
          break;
        }
        // 随机顺序尝试候选物质，跳过会立刻让棋盘出现可触发反应 / 道具效果的候选
        let chosen: string | null = null;
        const start = Math.floor(rng() * options.length);
        for (let k = 0; k < options.length; k += 1) {
          const species = options[(start + k) % options.length];
          if (!canPlace || canPlace(grid, r, c, species)) {
            chosen = species;
            break;
          }
        }
        if (chosen === null) {
          placed = false;
          break;
        }
        grid[r][c] = createTile(chosen);
      }
    }
    if (!placed) continue;
    if (hasValidMatchMove(grid, isMatchable) || !pool.some(isMatchable)) return grid;
  }
  throw new Error('无法生成有效棋盘');
}

function wouldSpawnMatch(grid: TileGrid, r: number, c: number, species: string): boolean {
  // 仅检查已经确定的邻格：左侧两格（列从左到右填充）与下方两格（列内自下而上填充）
  if (c >= 2 && grid[r][c - 1]?.species === species && grid[r][c - 2]?.species === species) return true;
  if (r + 2 < grid.length && grid[r + 1]?.[c]?.species === species && grid[r + 2]?.[c]?.species === species) return true;
  return false;
}

/**
 * 重力下落与补充（原地修改 grid）：
 * 每列保留原有棋子对象（含电荷）并向下压实，顶部空位从 pool 中随机生成新棋子。
 * 传入 isMatchable 时，补充棋子会尽量避免直接生成三连，让连锁主要来自玩家操作与反应，
 * 避免无意义的随机自动连锁拖慢节奏。
 */
export function collapseAndRefill(
  grid: TileGrid,
  rng: Rng,
  pool: string[],
  isMatchable: IsMatchable = () => false
): { spawned: Tile[] } {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const spawned: Tile[] = [];
  const effectivePool = pool.length ? pool : ['H'];
  for (let c = 0; c < cols; c += 1) {
    const existing: Tile[] = [];
    for (let r = rows - 1; r >= 0; r -= 1) {
      const cell = grid[r][c];
      if (cell) existing.push(cell);
    }
    let target = rows - 1;
    for (const tile of existing) {
      grid[target][c] = tile;
      target -= 1;
    }
    for (let r = target; r >= 0; r -= 1) {
      let species = pick(rng, effectivePool);
      if (isMatchable(species)) {
        for (let attempt = 0; attempt < 12; attempt += 1) {
          if (!wouldSpawnMatch(grid, r, c, species)) break;
          species = pick(rng, effectivePool);
          if (!isMatchable(species)) break;
        }
      }
      const tile = createTile(species);
      grid[r][c] = tile;
      spawned.push(tile);
    }
  }
  return { spawned };
}

/**
 * 洗牌：保留棋盘上所有棋子对象（uid / 电荷 / 物质），随机重排位置，
 * 直到无初始三连且存在有效三消交换；失败则按 pool 重新生成。
 */
export function shuffleBoard(grid: TileGrid, rng: Rng, pool: string[], isMatchable: IsMatchable): TileGrid {
  const rows = grid.length;
  const cols = rows ? grid[0].length : 0;
  const tiles: Tile[] = [];
  for (const row of grid) for (const cell of row) if (cell) tiles.push(cell);

  for (let attempt = 0; attempt < 300; attempt += 1) {
    const copy = tiles.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    let idx = 0;
    const candidate: TileGrid = Array.from({ length: rows }, () => new Array<Cell>(cols).fill(null));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        candidate[r][c] = idx < copy.length ? copy[idx++] : null;
      }
    }
    // 若棋盘棋子不足以填满（异常情况），补齐以避免空洞
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (!candidate[r][c]) candidate[r][c] = createTile(pick(rng, pool.length ? pool : ['H']));
      }
    }
    if (findMatches(candidate, isMatchable).cells.length === 0 && hasValidMatchMove(candidate, isMatchable)) {
      return candidate;
    }
  }
  return createBoard(rng, pool.length ? pool : tiles.map((t) => t.species), isMatchable, rows || SIZE);
}
