import type { Pos, Grid } from '../src/core/board';
import { wouldSwapCreateMatch } from '../src/core/board';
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

export function findValidSwap(grid: Grid): { a: Pos; b: Pos } | null {
  const rows = grid.length;
  const cols = grid[0].length;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (c + 1 < cols && wouldSwapCreateMatch(grid, { r, c }, { r, c: c + 1 })) {
        return { a: { r, c }, b: { r, c: c + 1 } };
      }
      if (r + 1 < rows && wouldSwapCreateMatch(grid, { r, c }, { r: r + 1, c })) {
        return { a: { r, c }, b: { r: r + 1, c } };
      }
    }
  }
  return null;
}

export function findInvalidSwap(grid: Grid): { a: Pos; b: Pos } | null {
  const rows = grid.length;
  const cols = grid[0].length;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (c + 1 < cols && grid[r][c] !== grid[r][c + 1] && !wouldSwapCreateMatch(grid, { r, c }, { r, c: c + 1 })) {
        return { a: { r, c }, b: { r, c: c + 1 } };
      }
      if (r + 1 < rows && grid[r][c] !== grid[r + 1][c] && !wouldSwapCreateMatch(grid, { r, c }, { r: r + 1, c })) {
        return { a: { r, c }, b: { r: r + 1, c } };
      }
    }
  }
  return null;
}

/** 确定性伪随机序列：依次返回给定值，用尽后返回 fallback */
export function seqRng(values: number[], fallback = 0): () => number {
  let i = 0;
  return () => (i < values.length ? values[i++] : fallback);
}
