/**
 * 关卡系统数据（LevelSystem）：
 * 五个成长阶段、十二个关卡，从元素成键一路解锁到酸碱、电子转移、铯与水、核反应。
 * pool 为加权随机池（同一 id 重复出现即提高权重）；seeds 为开局额外投放的非匹配类特殊棋子。
 */
import type { ConditionId } from '../core/chemistry/types';
import type { ExtraChallenge, Goal } from '../core/goals';

export interface LevelDef {
  id: number;
  name: string;
  nameEn: string;
  tag: string;
  /** 所属成长阶段 1..5 */
  stage: number;
  brief: string;
  /** 本关首次进入时在开场导览中展示的新机制 / 新知识要点 */
  unlocks: string[];
  /** 棋盘随机池（含权重） */
  pool: string[];
  /** 开局额外放置的特殊棋子（点火器 / 核核心等非匹配道具） */
  seeds: Record<string, number>;
  moves: number;
  allowedReactions: string[];
  ambientConditions: ConditionId[];
  goals: Goal[];
  twoStarMovesLeft: number;
  extraChallenge: ExtraChallenge;
  boardRule: string;
  tip: string;
}

export const STAGES: Record<number, { name: string; nameEn: string }> = {
  1: { name: '基础元素与分子', nameEn: 'Atoms & Molecules' },
  2: { name: '金属与盐类', nameEn: 'Metals & Salts' },
  3: { name: '酸碱系统', nameEn: 'Acids & Bases' },
  4: { name: '氧化还原与电荷', nameEn: 'Redox & Charge' },
  5: { name: '特殊反应与核反应', nameEn: 'Extreme Reactions' }
};

const H = 'H';
const O = 'O';
const C = 'C';
const N = 'N';
const Na = 'Na';
const Cl = 'Cl';
const Zn = 'Zn';

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: '元素初鸣',
    nameEn: 'First Bonds',
    tag: '原子聚合成分子',
    stage: 1,
    brief:
      '交换相邻棋子，让 3 个及以上相同原子连成一线。原子匹配不再只是消失：它们会按成键规则聚合为分子（每 2 个原子生成 1 个分子），多余的原子保留在棋盘上。让足够多的 H 与 O 各自成键。',
    unlocks: ['原子匹配成键：2 个 H → H₂、2 个 O → O₂', '原子守恒：多出的原子保留在棋盘上', '产物优先落在匹配路径末端'],
    pool: [H, H, H, H, O, O, O, H, O],
    seeds: {},
    moves: 18,
    allowedReactions: [],
    ambientConditions: [],
    goals: [
      { type: 'produce', species: 'H2', count: 2 },
      { type: 'produce', species: 'O2', count: 2 }
    ],
    twoStarMovesLeft: 8,
    extraChallenge: {
      description: '额外生成 1 个 H₂（累计 3 个 H₂）',
      goal: { type: 'produce', species: 'H2', count: 3 }
    },
    boardRule: '随机生成 8×8 棋盘：H / O 原子，无初始三连、保证存在有效三消。',
    tip: '匹配 3 个 O 原子会生成 1 个 O₂，剩下 1 个 O 原子留在原位；匹配 4 个则生成 2 个 O₂。产物优先落在匹配路径末端。'
  },
  {
    id: 2,
    name: '水的合成',
    nameEn: 'Birth of Water',
    tag: '点燃 · 爆炸 · 热量',
    stage: 1,
    brief:
      '本关环境持续提供「点燃」。当 2 个 H₂ 与 1 个 O₂ 相邻连通时，会立刻发生 2H₂ + O₂ → 2H₂O 的剧烈放热反应并引发爆炸冲击；爆炸释放的热量还会点燃附近的下一组氢氧。目标：生成 3 个 H₂O。',
    unlocks: ['点燃环境与放热爆炸', '热量向外扩散，点燃附近下一组可燃物', '单步连锁与 COMBO 连击'],
    pool: [H, H, H, H, H, O, O, O, O],
    seeds: {},
    moves: 20,
    allowedReactions: ['h2_combustion'],
    ambientConditions: ['ignite'],
    goals: [{ type: 'produce', species: 'H2O', count: 3 }],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '单步内连续触发 2 个反应事件（连锁 ≥2）',
      goal: { type: 'chain', count: 2 }
    },
    boardRule: '随机生成 8×8 棋盘：H / O 原子，无初始三连；环境条件：点燃。',
    tip: '先分别匹配 H 与 O 得到 H₂ 与 O₂，再把它们换到一起。氢气爆炸中心升温 220 °C（范围 2），足以点燃邻近的另一组 H₂ + O₂ 形成连锁。'
  },
  {
    id: 3,
    name: '碳火与二氧化碳',
    nameEn: 'Carbon Fire',
    tag: '点燃器与充足氧气',
    stage: 1,
    brief:
      '本关没有常驻点燃环境，需要把「点火器」换到反应物旁边提供一次点燃。碳完全燃烧还需要充足氧气：反应中心 2 格内至少有 2 个 O₂。C + O₂ → CO₂ 属于普通放热（升温 160 °C，无爆炸冲击），与氢氧爆炸的烈度不同。',
    unlocks: ['点火器：一次性提供点燃条件', '充足氧气：反应中心 2 格内 ≥2 个 O₂', '普通放热（无冲击）与爆炸的强度差异'],
    pool: [H, H, H, O, O, O, O, C, C, C, C, 'igniter'],
    seeds: { igniter: 2 },
    moves: 26,
    allowedReactions: ['h2_combustion', 'c_combustion'],
    ambientConditions: [],
    goals: [{ type: 'produce', species: 'CO2', count: 2 }],
    twoStarMovesLeft: 9,
    extraChallenge: {
      description: '单步内连续触发 2 个反应事件（连锁 ≥2）',
      goal: { type: 'chain', count: 2 }
    },
    boardRule: '随机生成 8×8 棋盘：H / O / C 原子与少量点火器，无初始三连；开局额外投放 2 个点火器。',
    tip: '点燃器只有 1 次机会。先凑出 2 个相邻的 O₂ 并让它们靠近 C，再把点火器换到 C 或 O₂ 旁；氢气爆炸也能点燃附近的碳。'
  },
  {
    id: 4,
    name: '氯与钠',
    nameEn: 'Chlorine & Sodium',
    tag: '氯气 · 离子化合物',
    stage: 2,
    brief:
      '氯原子匹配会聚合为 Cl₂。2 个 Na 与 1 个 Cl₂ 在加热条件下爆炸反应生成 2 个 NaCl（离子化合物）；H₂ 与 Cl₂ 在点燃条件下燃烧生成 HCl。两种反应都会放热，但强度不同。',
    unlocks: ['Cl 原子匹配聚合为 Cl₂', 'Na 没有双原子分子：匹配释放电荷并升温', '2Na + Cl₂ → 2NaCl 爆炸合成'],
    pool: [Na, Na, Na, Na, Cl, Cl, Cl, Cl, Cl, H, H, H, O, O],
    seeds: {},
    moves: 24,
    allowedReactions: ['na_cl2', 'h2_cl2'],
    ambientConditions: ['ignite', 'heat'],
    goals: [{ type: 'produce', species: 'NaCl', count: 2 }],
    twoStarMovesLeft: 8,
    extraChallenge: {
      description: '本关累计触发 3 次化学反应',
      goal: { type: 'react', count: 3 }
    },
    boardRule: '随机生成 8×8 棋盘：Na / Cl / H / O 原子，无初始三连；环境条件：点燃、加热。',
    tip: 'Na 没有双原子分子：匹配 Na 会释放电子给相邻导体并升温，但不会生成分子。让 2 个 Na 与 1 个 Cl₂ 连成一片即可爆炸生成 NaCl。'
  },
  {
    id: 5,
    name: '盐酸的诞生',
    nameEn: 'Acid Rain',
    tag: 'H₂ + Cl₂ 燃烧',
    stage: 3,
    brief:
      '本关常驻「点燃」。生成 H₂ 与 Cl₂ 后让它们相邻，即可发生 H₂ + Cl₂ → 2HCl（苍白色火焰的放热反应）。生成的 HCl 是强酸，会留在棋盘上，可被碱中和，也能腐蚀活泼金属。目标：生成 4 个 HCl。',
    unlocks: ['H₂ 在 Cl₂ 中燃烧生成 HCl', '酸留在棋盘上可继续参与反应'],
    pool: [H, H, H, H, H, H, Cl, Cl, Cl, Cl, Cl, O, O],
    seeds: {},
    moves: 22,
    allowedReactions: ['h2_cl2', 'h2_combustion'],
    ambientConditions: ['ignite'],
    goals: [{ type: 'produce', species: 'HCl', count: 4 }],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '本关累计触发 3 次化学反应',
      goal: { type: 'react', count: 3 }
    },
    boardRule: '随机生成 8×8 棋盘：H / Cl / O 原子，无初始三连；环境条件：点燃。',
    tip: 'H₂ + Cl₂ 一次生成 2 个 HCl，而且 2 个 HCl 占满原来 2 个格子的位置；多余的 H₂ 可能和 O₂ 抢先反应，注意棋盘上 O 的干扰。'
  },
  {
    id: 6,
    name: '酸碱中和',
    nameEn: 'Neutralization',
    tag: '盐与水',
    stage: 3,
    brief:
      '盐酸遇到氢氧化钠会发生中和反应：HCl + NaOH → NaCl + H₂O，生成盐和水并放热。反应只对数据中注册的酸碱对成立，不会腐蚀无关物质。本关棋盘上散布着 NaOH 与少量 HCl，也可以自己用 H + Cl 合成盐酸。',
    unlocks: ['酸碱中和：HCl + NaOH → NaCl + H₂O', 'NaOH 等碱与 HCl 等酸物质', '歧化反应：Cl₂ + 2NaOH → NaCl + NaClO + H₂O', '中和放热温和、无爆炸冲击'],
    pool: ['NaOH', 'NaOH', 'NaOH', 'NaOH', 'HCl', 'HCl', H, H, H, Cl, Cl, O, O, O],
    seeds: {},
    moves: 24,
    allowedReactions: ['neutralization_hcl', 'cl2_naoh', 'h2_cl2', 'h2_combustion'],
    ambientConditions: ['ignite'],
    goals: [{ type: 'produce', species: 'NaCl', count: 2 }],
    twoStarMovesLeft: 8,
    extraChallenge: {
      description: '累计生成 3 个 H₂O',
      goal: { type: 'produce', species: 'H2O', count: 3 }
    },
    boardRule: '随机生成 8×8 棋盘：NaOH / HCl 分子与 H / Cl / O 原子，无初始三连；环境条件：点燃。',
    tip: '中和需要 1 个 HCl 与 1 个 NaOH 相邻连通。本关还开放氯气与 NaOH 的歧化反应：1 个 Cl₂ 与 2 个 NaOH 生成 NaCl、NaClO 和 H₂O，同样能完成 NaCl 目标；中和放热温和无冲击。'
  },
  {
    id: 7,
    name: '金属与酸',
    nameEn: 'Metal & Acid',
    tag: '置换反应与电子转移',
    stage: 4,
    brief:
      '锌与盐酸发生置换反应：Zn + 2HCl → ZnCl₂ + H₂。反应放出氢气，同时释放电子注入周围 1 格内的导体（金属、酸、碱溶液都能导电；H₂O、CO₂、盐固体等绝缘体阻断电链）。当 2 个及以上相邻导体带电时形成电链放电。',
    unlocks: ['置换反应：Zn + 2HCl → ZnCl₂ + H₂', '电子转移：向周围导体注入电荷', '导体与绝缘体的区分'],
    pool: [Zn, Zn, Zn, Zn, Zn, 'HCl', 'HCl', 'HCl', 'HCl', H, H, Cl, Cl, O],
    seeds: {},
    moves: 26,
    allowedReactions: ['zn_hcl', 'h2_cl2', 'h2_combustion'],
    ambientConditions: ['ignite'],
    goals: [
      { type: 'produce', species: 'ZnCl2', count: 2 },
      { type: 'produce', species: 'H2', count: 2 }
    ],
    twoStarMovesLeft: 9,
    extraChallenge: {
      description: '形成 1 次电链放电',
      goal: { type: 'electric', count: 1 }
    },
    boardRule: '随机生成 8×8 棋盘：Zn / HCl / H / Cl / O，无初始三连；环境条件：点燃。',
    tip: '让 1 个 Zn 与 2 个 HCl 连在一起即发生腐蚀反应。Zn 与 HCl 都是导体：电子会把邻近导体一起带电，连通后立刻放电清除整片导体。'
  },
  {
    id: 8,
    name: '电链网络',
    nameEn: 'Electric Network',
    tag: '电荷传播',
    stage: 4,
    brief:
      '删繁就简，本关只开放锌与盐酸反应。利用「电荷释放器」或锌与盐酸释放的电子，让多个导体棋子连通带电，触发两次电链放电。绝缘体（如 H₂O、Cl₂、O₂）会切断电链。',
    unlocks: ['电荷释放器：邻接导体自动注入电子', '电荷沿连通导体传播形成电链放电', '绝缘体会阻断电链'],
    pool: [Zn, Zn, Zn, Zn, 'HCl', 'HCl', 'HCl', 'HCl', Na, Na, Na, Na, C, C, C, C, 'chargeseed', O, O],
    seeds: { chargeseed: 1 },
    moves: 24,
    allowedReactions: ['zn_hcl'],
    ambientConditions: [],
    goals: [
      { type: 'electric', count: 2 },
      { type: 'produce', species: 'H2', count: 2 }
    ],
    twoStarMovesLeft: 8,
    extraChallenge: {
      description: '单步内连续触发 3 个反应事件（连锁 ≥3）',
      goal: { type: 'chain', count: 3 }
    },
    boardRule: '随机生成 8×8 棋盘：Zn / HCl / Na / C / O 与电荷释放器，无初始三连。',
    tip: '电荷释放器相邻有导体时会自动消耗并给导体充电；锌与盐酸每次反应也会注入电子。匹配 Na / C 同样会放出电子并升温。把导体排成连通的一片，电链一次带走整片。'
  },
  {
    id: 9,
    name: '工业合成氨',
    nameEn: 'Haber Process',
    tag: '高温 · 高压 · 催化剂',
    stage: 4,
    brief:
      'N₂ + 3H₂ ⇌ 2NH₃ 需要三个条件：高压（本关环境已提供）、高温（局部 ≥250 °C 或相邻高温包）、铁催化剂 Fe（相邻棋盘上的 Fe 棋子，不被消耗）。原料需要 1 个 N₂ 与 3 个 H₂ 连成一片。',
    unlocks: ['高压环境由关卡提供', '高温包：一次性提供加热 / 高温并额外放热', 'Fe 铁催化剂：相邻生效且不消耗', '工业合成氨 N₂ + 3H₂ ⇌ 2NH₃'],
    pool: [N, N, N, N, N, H, H, H, H, H, H, H, 'heatpack', 'Fe', 'Fe'],
    seeds: { Fe: 2, heatpack: 2 },
    moves: 28,
    allowedReactions: ['haber'],
    ambientConditions: ['highPressure'],
    goals: [{ type: 'produce', species: 'NH3', count: 2 }],
    twoStarMovesLeft: 10,
    extraChallenge: {
      description: '累计生成 4 个 NH₃',
      goal: { type: 'produce', species: 'NH3', count: 4 }
    },
    boardRule: '随机生成 8×8 棋盘：N / H 原子与少量高温包、铁催化剂，无初始三连；环境条件：高压；开局额外投放 2 个 Fe 与 2 个高温包。',
    tip: 'N₂ 由 2 个 N 聚合得到，H₂ 由 2 个 H 聚合得到。把 N₂ 与 3 个 H₂ 摆成一片，再把 Fe 与高温包换到它们旁边，就会触发合成氨。高温包消耗时会额外放热。'
  },
  {
    id: 10,
    name: '铯的狂暴',
    nameEn: 'Caesium Fury',
    tag: '高危放热 · 抽象表现',
    stage: 5,
    brief:
      '稀有金属铯 Cs 不能三消。当 2 个 Cs 与 2 个 H₂O 相邻连通时，发生剧烈的 2Cs + 2H₂O → 2CsOH + H₂ 反应（抽象化游戏表现，不对应任何现实操作）。反应升温 520 °C、半径 2 的爆炸冲击，足以点燃附近的氢氧混合气。低温包可以在局部过热时自动吸热降温。',
    unlocks: ['铯 Cs：稀有高危棋子，不能三消', '2Cs + 2H₂O → 2CsOH + H₂ 剧烈放热爆炸', '低温包：相邻高温时自动吸热降温'],
    pool: ['H2O', 'H2O', 'H2O', 'H2O', 'H2O', 'Cs', H, H, O, O, 'coldpack'],
    seeds: { Cs: 2 },
    moves: 24,
    allowedReactions: ['cs_water', 'h2_combustion'],
    ambientConditions: [],
    goals: [{ type: 'produce', species: 'CsOH', count: 2 }],
    twoStarMovesLeft: 8,
    extraChallenge: {
      description: '单步内连续触发 3 个反应事件（连锁 ≥3）',
      goal: { type: 'chain', count: 3 }
    },
    boardRule: '随机生成 8×8 棋盘：H₂O 分子、少量 Cs 与 H / O 原子、低温包，无初始三连；开局额外投放 2 个 Cs。',
    tip: '先制造 H₂ 与 O₂ 并放在 Cs / H₂O 反应点附近；铯水反应的巨量放热会点燃它们形成连锁。注意：铯与 H+O 别无脑相邻，规划好再动手。'
  },
  {
    id: 11,
    name: '裂变冲击',
    nameEn: 'Fission Shock',
    tag: '抽象核反应',
    stage: 5,
    brief:
      '「裂变核心」是教学抽象化的稀有道具，不涉及任何现实核材料或参数。它本身不能三消；当爆炸冲击波扫到裂变核心、或电链经过它旁边时，会触发大范围裂变冲击（清除半径 3 内普通物质并释放 700 °C 高热）。本关：用氢氧爆炸或铯水爆炸触发 1 次裂变。',
    unlocks: ['裂变核心：被爆炸冲击或电链触及后大范围引爆', '放大热量与冲击波，可引爆相邻核心', '抽象核反应仅作玩法表现'],
    pool: [H, H, H, H, O, O, O, O, C, C, 'H2O', 'H2O', 'igniter', 'fission', 'fission'],
    seeds: { fission: 2, igniter: 2 },
    moves: 26,
    allowedReactions: ['h2_combustion', 'c_combustion'],
    ambientConditions: [],
    goals: [{ type: 'nuclear', count: 1 }],
    twoStarMovesLeft: 9,
    extraChallenge: {
      description: '累计触发 2 次核反应',
      goal: { type: 'nuclear', count: 2 }
    },
    boardRule: '随机生成 8×8 棋盘：H / O / C / H₂O 与点火器、裂变核心，无初始三连；开局额外投放 2 个裂变核心、2 个点火器。',
    tip: '把裂变核心放在 O₂ 旁边，再让 2 个 H₂ 贴上来构成一条连线，最后把点火器放过去：爆炸中心就在反应物中间，冲击波会扫到裂变核心。裂变冲击还能引爆范围内的其他裂变核心。'
  },
  {
    id: 12,
    name: '聚变之光 · 终极连锁',
    nameEn: 'Fusion Finale',
    tag: '终极连锁实验',
    stage: 5,
    brief:
      '最终实验：聚变核心所在格温度达到 350 °C 时触发超大范围聚变冲击（半径 4）。把铯与水反应的 520 °C 高温或裂变冲击送给聚变核心，再让冲击波连锁引爆其他核心，制造单步 4 连以上的终极连锁。所有关卡机制在此汇合。',
    unlocks: ['聚变核心：所在格 ≥350 °C 时触发超大范围冲击', '终极连锁：匹配 / 裂变 / 聚变 / 电链 / 反应混合结算', '考验你的布局规划能力'],
    pool: [
      'H2O', 'H2O', 'H2O', 'H2O', 'Cs', 'Cs', H, H, H, O, O, O, C, C, N, Cl, Na, Zn, 'HCl', 'NaOH',
      'chargeseed', 'heatpack', 'igniter', 'Fe', 'fission', 'fusion', 'fusion'
    ],
    seeds: { fusion: 2, fission: 1, Cs: 2 },
    moves: 32,
    allowedReactions: [
      'h2_combustion',
      'c_combustion',
      'h2_cl2',
      'na_cl2',
      'zn_hcl',
      'zn_h2so4',
      'neutralization_hcl',
      'neutralization_h2so4',
      'carbonic_acid',
      'haber',
      'cs_water'
    ],
    ambientConditions: ['highPressure'],
    goals: [
      { type: 'chain', count: 4 },
      { type: 'produce', species: 'H2O', count: 4 }
    ],
    twoStarMovesLeft: 12,
    extraChallenge: {
      description: '累计触发 2 次核反应',
      goal: { type: 'nuclear', count: 2 }
    },
    boardRule: '随机生成 8×8 棋盘：全物质池（含少量核核心与道具），无初始三连；环境条件：高压；开局额外投放 2 个聚变核心、1 个裂变核心、2 个 Cs。',
    tip: '推荐链条：让 Cs 与 H₂O 在聚变核心旁边反应（520 °C 足以点燃 350 °C 的聚变），聚变冲击把附近裂变核心一并引爆，再叠加氢氧燃烧或电链即可冲上 4 连以上。'
  }
];

export const LEVEL_MAP: Record<number, LevelDef> = Object.fromEntries(
  LEVELS.map((level) => [level.id, level])
);

export const TOTAL_LEVELS = LEVELS.length;

/** 阶段解锁说明（用于关卡选择页与图鉴） */
export function stageLevels(stage: number): LevelDef[] {
  return LEVELS.filter((l) => l.stage === stage);
}
