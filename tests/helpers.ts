import { createTile, resetTileUid } from '../src/core/board';
import type { TileGrid } from '../src/core/chemistry/types';
import type { StorageLike } from '../src/core/progress';

export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  has(key: string): boolean {
    return this.map.has(key);
  }
}

export interface GridOptions {
  /** 以 "r,c:charge" 形式指定初始电荷 */
  charged?: Array<[number, number, number]>;
}

/** 用二维物种数组快速构建棋盘（'.' 或 '' 表示空格） */
export function makeGrid(rows: string[][], options: GridOptions = {}): TileGrid {
  resetTileUid(1000);
  const grid: TileGrid = rows.map((row) =>
    row.map((symbol) => (symbol === '.' || symbol === '' ? null : createTile(symbol)))
  );
  for (const [r, c, charge] of options.charged ?? []) {
    if (grid[r]?.[c]) grid[r][c]!.charge = charge;
  }
  return grid;
}

/** 生成 size×size 的惰性填充棋盘：NaCl / CO₂ 棋盘格交替，不产生三连、不互相反应 */
export function inertGrid(size = 8): TileGrid {
  const rows: string[][] = [];
  for (let r = 0; r < size; r += 1) {
    const row: string[] = [];
    for (let c = 0; c < size; c += 1) row.push((r + c) % 2 === 0 ? 'NaCl' : 'CO2');
    rows.push(row);
  }
  return makeGrid(rows);
}

export function setCell(grid: TileGrid, r: number, c: number, species: string | null, charge = 0): void {
  grid[r][c] = species === null ? null : createTile(species, charge);
}

export function findBySpecies(grid: TileGrid, species: string): Array<{ r: number; c: number }> {
  const out: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < grid.length; r += 1) {
    for (let c = 0; c < grid[r].length; c += 1) {
      if (grid[r][c]?.species === species) out.push({ r, c });
    }
  }
  return out;
}

/** 确定性伪随机序列：依次返回给定值，用尽后返回 fallback */
export function seqRng(values: number[], fallback = 0): () => number {
  let i = 0;
  return () => (i < values.length ? values[i++] : fallback);
}

/** 简单的可复现 PRNG（测试中代替 Math.random） */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gridRows(grid: TileGrid): string[][] {
  return grid.map((row) => row.map((cell) => cell?.species ?? '.'));
}
