/**
 * 标准原子量（IUPAC 常用值，保留 3~4 位小数）。
 * 仅收录本作出现的元素，用于计算摩尔质量与守恒校验。
 */
export const ATOMIC_MASSES: Record<string, number> = {
  H: 1.008,
  C: 12.011,
  N: 14.007,
  O: 15.999,
  Na: 22.99,
  S: 32.06,
  Cl: 35.45,
  Fe: 55.845,
  Zn: 65.38,
  Cs: 132.905
};

/** 按化学式组成计算摩尔质量（g/mol），保留 3 位小数。 */
export function molarMassOf(composition: Record<string, number>): number {
  let total = 0;
  for (const [element, count] of Object.entries(composition)) {
    const mass = ATOMIC_MASSES[element];
    if (mass === undefined) throw new Error(`未知元素: ${element}`);
    total += mass * count;
  }
  return Math.round(total * 1000) / 1000;
}
