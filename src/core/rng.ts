/**
 * 可序列化的确定性伪随机数发生器（mulberry32）。
 * 用于单局逻辑随机（棋盘生成 / 补充），状态可写入存档以支持刷新后继续同一局。
 * 视觉层粒子等表现随机仍使用 Math.random，与逻辑随机分离。
 */
export interface StatefulRng {
  /** 返回 [0, 1) 随机数 */
  next(): number;
  /** 当前内部状态（uint32），可保存到存档 */
  getState(): number;
  /** 恢复内部状态 */
  setState(state: number): void;
}

export function randomSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export function createStatefulRng(seed: number = randomSeed()): StatefulRng {
  let a = (seed >>> 0) || 1;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    getState: () => a >>> 0,
    setState: (state: number) => {
      a = (state >>> 0) || 1;
    }
  };
}
