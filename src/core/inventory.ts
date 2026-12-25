import type { Substance, SpeciesCategory } from './chemistry/types';
import type { Stock } from './chemistry/stock';

export interface InventoryEntry {
  substance: Substance;
  qty: number;
}

/**
 * 玩家库存：统一管理元素资源、简单分子、化合物与催化剂四类物质。
 * - 数量只能为非负整数，remove 数量不足时不做任何修改并返回 false（绝不出现负数或部分扣除）。
 * - 实现 Stock 接口，可直接作为 ChemistryEngine 的库存池。
 */
export class Inventory implements Stock {
  private readonly catalog = new Map<string, Substance>();
  private readonly order: Substance[];
  private readonly items = new Map<string, number>();

  constructor(substances: Substance[], initial?: Record<string, number>) {
    this.order = substances;
    for (const s of substances) this.catalog.set(s.id, s);
    if (initial) {
      for (const [id, qty] of Object.entries(initial)) {
        if (!this.catalog.has(id)) continue;
        const safe = Math.floor(qty);
        if (Number.isFinite(safe) && safe > 0) this.items.set(id, safe);
      }
    }
  }

  count(id: string): number {
    return this.items.get(id) ?? 0;
  }

  has(id: string, qty = 1): boolean {
    return this.count(id) >= qty;
  }

  add(id: string, qty: number): void {
    if (!this.catalog.has(id)) throw new Error(`库存中不存在物质: ${id}`);
    if (!Number.isInteger(qty) || qty <= 0) throw new Error(`无效的入库数量: ${qty}`);
    this.items.set(id, this.count(id) + qty);
  }

  remove(id: string, qty: number): boolean {
    if (!Number.isInteger(qty) || qty <= 0) return false;
    const have = this.count(id);
    if (have < qty) return false;
    const left = have - qty;
    if (left === 0) this.items.delete(id);
    else this.items.set(id, left);
    return true;
  }

  /** 按图鉴顺序返回所有数量大于 0 的物质 */
  entries(): InventoryEntry[] {
    const result: InventoryEntry[] = [];
    for (const s of this.order) {
      const qty = this.count(s.id);
      if (qty > 0) result.push({ substance: s, qty });
    }
    return result;
  }

  byCategory(category: SpeciesCategory): InventoryEntry[] {
    return this.entries().filter((e) => e.substance.category === category);
  }

  total(): number {
    let sum = 0;
    for (const qty of this.items.values()) sum += qty;
    return sum;
  }

  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, qty] of this.items.entries()) {
      if (qty > 0) out[id] = qty;
    }
    return out;
  }
}
