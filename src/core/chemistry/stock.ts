/** 库存抽象：Inventory（全局库存）与 Pool（实验台反应容器）都实现该接口。 */
export interface Stock {
  count(id: string): number;
  add(id: string, qty: number): void;
  /** 数量不足时不做任何修改并返回 false */
  remove(id: string, qty: number): boolean;
}

/** 实验台用的临时反应容器，不直接触碰玩家库存。 */
export class Pool implements Stock {
  private items = new Map<string, number>();

  constructor(initial?: Record<string, number>) {
    if (initial) {
      for (const [id, qty] of Object.entries(initial)) {
        if (qty > 0) this.items.set(id, qty);
      }
    }
  }

  count(id: string): number {
    return this.items.get(id) ?? 0;
  }

  add(id: string, qty: number): void {
    if (!Number.isInteger(qty) || qty <= 0) throw new Error(`无效的数量: ${qty}`);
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

  entries(): Array<[string, number]> {
    return [...this.items.entries()].filter(([, qty]) => qty > 0);
  }

  total(): number {
    let sum = 0;
    for (const qty of this.items.values()) sum += qty;
    return sum;
  }

  clear(): void {
    this.items.clear();
  }
}
