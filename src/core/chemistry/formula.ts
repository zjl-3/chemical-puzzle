/**
 * 化学式解析器：把 ASCII 化学式解析为元素原子计数。
 * 支持元素符号（首字母大写 + 可选小写）、下标数字与圆括号分组，例如 Ca(OH)2。
 */
/** 元素周期表全部元素符号（用于化学式语法校验；摩尔质量只对已收录的元素计算） */
const ELEMENT_SYMBOLS = new Set(
  (
    'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
    'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
    'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr ' +
    'Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
  ).split(' ')
);

export function parseFormula(formula: string): Record<string, number> {
  const text = formula.trim();
  if (!text) throw new Error('化学式不能为空');
  let i = 0;

  const readNumber = (): number => {
    let digits = '';
    while (i < text.length && text[i] >= '0' && text[i] <= '9') {
      digits += text[i];
      i += 1;
    }
    if (!digits) return 1;
    const value = Number(digits);
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`化学式 "${formula}" 中的下标无效: ${digits}`);
    }
    return value;
  };

  const parseGroup = (nested: boolean): Record<string, number> => {
    const counts: Record<string, number> = {};
    let found = false;
    while (i < text.length) {
      const ch = text[i];
      if (ch === ')') {
        if (!nested) throw new Error(`化学式 "${formula}" 存在多余的右括号`);
        break;
      }
      if (ch === '(') {
        i += 1;
        const inner = parseGroup(true);
        if (text[i] !== ')') throw new Error(`化学式 "${formula}" 缺少右括号`);
        i += 1;
        const mult = readNumber();
        for (const [symbol, n] of Object.entries(inner)) {
          counts[symbol] = (counts[symbol] ?? 0) + n * mult;
        }
        found = true;
        continue;
      }
      if (ch >= 'A' && ch <= 'Z') {
        let symbol = ch;
        i += 1;
        while (i < text.length && text[i] >= 'a' && text[i] <= 'z') {
          symbol += text[i];
          i += 1;
        }
        if (!ELEMENT_SYMBOLS.has(symbol)) {
          throw new Error(`化学式 "${formula}" 含有未知元素符号: ${symbol}`);
        }
        const n = readNumber();
        counts[symbol] = (counts[symbol] ?? 0) + n;
        found = true;
        continue;
      }
      throw new Error(`化学式 "${formula}" 在位置 ${i} 处无法解析: "${ch}"`);
    }
    if (!found) throw new Error(`化学式 "${formula}" 不完整`);
    return counts;
  };

  const result = parseGroup(false);
  if (i !== text.length) throw new Error(`化学式 "${formula}" 解析未完成`);
  return result;
}

/** 比较两组元素组成是否相同（用于数据一致性校验）。 */
export function sameComposition(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if ((a[key] ?? 0) !== (b[key] ?? 0)) return false;
  }
  return true;
}
