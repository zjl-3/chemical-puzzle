import type { ConditionId } from '../core/chemistry/types';

export type GoalType = 'collectAtom' | 'produce' | 'labRuns' | 'chains' | 'movesLeft';

export interface Goal {
  type: GoalType;
  /** collectAtom 时为元素符号；produce 时为物质 id */
  species?: string;
  count: number;
}

export interface ExtraChallenge {
  description: string;
  goal: Goal;
}

export interface LevelDef {
  id: number;
  name: string;
  nameEn: string;
  tag: string;
  /** 关卡教学说明（进入关卡 / 关卡信息中展示） */
  brief: string;
  /** 棋盘可用元素 */
  elements: string[];
  /** 步数限制 */
  moves: number;
  /** 本关实验台与棋盘允许发生的反应 */
  allowedReactions: string[];
  /** 本关自动满足的反应条件（棋盘自动反应与实验台环境条件） */
  ambientConditions: ConditionId[];
  goals: Goal[];
  /** 二星条件：通关时剩余步数不少于该值 */
  twoStarMovesLeft: number;
  extraChallenge: ExtraChallenge;
  /** 棋盘初始状态 / 生成规则说明 */
  boardRule: string;
  tip: string;
  /** 通关后解锁的催化剂（第 9 关通关获得 Fe） */
  unlockCatalyst?: string;
}

const ALL = ['H', 'O', 'C', 'N', 'Na', 'Cl'];

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: '基础元素消除',
    nameEn: 'First Contact',
    tag: '认识棋盘',
    brief:
      '交换相邻的两个元素棋子，让横向或纵向 3 个及以上相同元素连成一线即可消除。消除得到的元素会进入右侧的“元素库存”。本关先熟悉三消：收集 12 个 H 原子。',
    elements: ['H', 'O', 'C', 'N'],
    moves: 20,
    allowedReactions: [],
    ambientConditions: [],
    goals: [{ type: 'collectAtom', species: 'H', count: 12 }],
    twoStarMovesLeft: 6,
    extraChallenge: {
      description: '同时额外收集 12 个 O 原子',
      goal: { type: 'collectAtom', species: 'O', count: 12 }
    },
    boardRule: '随机生成 8×8 棋盘：无初始三连、保证存在至少一步有效交换。',
    tip: '点击一个元素，再点击相邻元素即可交换；也可以直接滑动棋子。无效交换不会消耗步数。'
  },
  {
    id: 2,
    name: '元素资源收集',
    nameEn: 'Element Stockpile',
    tag: '积累原料',
    brief:
      '三消消除的每个元素都会计入库存：3 个 H 消除就获得 3 个 H 原子资源。本关棋盘上有 6 种元素，按实验目标收集足够的 H、O、C 原料，为后面的分子合成做准备。',
    elements: [...ALL],
    moves: 24,
    allowedReactions: [],
    ambientConditions: [],
    goals: [
      { type: 'collectAtom', species: 'H', count: 10 },
      { type: 'collectAtom', species: 'O', count: 10 },
      { type: 'collectAtom', species: 'C', count: 8 }
    ],
    twoStarMovesLeft: 6,
    extraChallenge: {
      description: '同时额外收集 8 个 Cl 原子',
      goal: { type: 'collectAtom', species: 'Cl', count: 8 }
    },
    boardRule: '随机生成 8×8 棋盘：6 种元素等概率出现，无初始三连、保证有解。',
    tip: '优先寻找能同时消除 4 个以上元素的位置，或在同一步制造连续消除，可以更快完成收集。'
  },
  {
    id: 3,
    name: '分子形成',
    nameEn: 'Diatomic Assembly',
    tag: '原子两两结合',
    brief:
      '每收集 2 个同种原子，就会自动结合成 1 个双原子分子：2H → H₂、2O → O₂、2N → N₂、2Cl → Cl₂。这是游戏对“分子组装”的抽象表达。本关目标：生成 2 个 H₂ 和 2 个 O₂。',
    elements: ['H', 'O', 'C', 'N'],
    moves: 24,
    allowedReactions: ['h2_formation', 'o2_formation'],
    ambientConditions: [],
    goals: [
      { type: 'produce', species: 'H2', count: 2 },
      { type: 'produce', species: 'O2', count: 2 }
    ],
    twoStarMovesLeft: 6,
    extraChallenge: {
      description: '速战速决：通关时剩余步数不少于 18',
      goal: { type: 'movesLeft', count: 18 }
    },
    boardRule: '随机生成 8×8 棋盘：元素 H / O / C / N，无初始三连、保证有解。',
    tip: '生成分子会自动消耗库存中的原子。“反应记录”会显示刚刚发生的分子形成反应。额外挑战：尽量少用步数通关。'
  },
  {
    id: 4,
    name: '水的合成',
    nameEn: 'Synthesis of Water',
    tag: '首次自动反应',
    brief:
      '本关环境已提供“点燃”条件。收集原子会自动形成 H₂ 与 O₂；当库存中同时有 2 个 H₂ 和 1 个 O₂ 时，会自动发生 2H₂ + O₂ → 2H₂O（氢气燃烧）。目标：生成 2 个 H₂O。',
    elements: ['H', 'O', 'C'],
    moves: 26,
    allowedReactions: ['h2_formation', 'o2_formation', 'h2_combustion'],
    ambientConditions: ['ignite'],
    goals: [{ type: 'produce', species: 'H2O', count: 2 }],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '速战速决：通关时剩余步数不少于 14',
      goal: { type: 'movesLeft', count: 14 }
    },
    boardRule: '随机生成 8×8 棋盘：元素 H / O / C，无初始三连、保证有解；环境条件：点燃。',
    tip: '生成 2 个 H₂O 需要 4 个 H 和 2 个 O：2 个 H → 1 个 H₂，2 个 O → 1 个 O₂，2H₂ + O₂ 点燃生成 2H₂O。若上一关留下了 H₂ 与 O₂，第一步就会直接燃烧！'
  },
  {
    id: 5,
    name: '碳元素收集',
    nameEn: 'Carbon Gathering',
    tag: '走进实验台',
    brief:
      '碳是重要的燃料与还原剂。本关先收集足够的 C 与 O 原子，再打开“实验台”：把反应物放入反应物槽、设置条件，亲手点燃碳（C + O₂ → CO₂）。实验台中的每一步都由 ChemistryEngine 校验。',
    elements: ['C', 'O', 'H', 'Na'],
    moves: 24,
    allowedReactions: ['h2_formation', 'o2_formation', 'c_combustion'],
    ambientConditions: [],
    goals: [
      { type: 'collectAtom', species: 'C', count: 14 },
      { type: 'collectAtom', species: 'O', count: 10 }
    ],
    twoStarMovesLeft: 6,
    extraChallenge: {
      description: '在实验台完成 1 次反应（建议先点燃 C + O₂）',
      goal: { type: 'labRuns', count: 1 }
    },
    boardRule: '随机生成 8×8 棋盘：元素 C / O / H / Na，无初始三连、保证有解。',
    tip: '实验台需要“充足氧气”：在反应物槽放入 C×1 与 O₂×2，开启“点燃”，即可预览并执行 C + O₂ → CO₂。额外挑战：请在完成收集目标之前先去一次实验台。'
  },
  {
    id: 6,
    name: '二氧化碳生成',
    nameEn: 'Carbon Dioxide',
    tag: '碳完全燃烧',
    brief:
      '本关环境提供“点燃”条件。氧气充足时，C 与 O₂ 会自动完全燃烧生成 CO₂。回顾反应条件：碳完全燃烧需要“点燃”和“充足氧气”（游戏中要求库存至少有 2 个 O₂）。目标：生成 2 个 CO₂。',
    elements: ['C', 'O', 'H', 'N'],
    moves: 26,
    allowedReactions: ['h2_formation', 'o2_formation', 'c_combustion'],
    ambientConditions: ['ignite'],
    goals: [{ type: 'produce', species: 'CO2', count: 2 }],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '速战速决：通关时剩余步数不少于 17',
      goal: { type: 'movesLeft', count: 17 }
    },
    boardRule: '随机生成 8×8 棋盘：元素 C / O / H / N，无初始三连、保证有解；环境条件：点燃。',
    tip: '先让 4 个 O 组成 2 个 O₂，再收集 C，就会自动触发 C + O₂ → CO₂，并留下 1 个 O₂。额外挑战：尽量少用步数完成 2 个 CO₂。'
  },
  {
    id: 7,
    name: '钠和氯元素',
    nameEn: 'Sodium & Chlorine',
    tag: '活泼的金属与非金属',
    brief:
      '钠是活泼金属，氯是活泼非金属。本关收集 Na 与 Cl 原子；每 2 个 Cl 原子会自动结合为 1 个 Cl₂ 分子。目标：收集 12 个 Na 原子与 12 个 Cl 原子。',
    elements: [...ALL],
    moves: 28,
    allowedReactions: ['cl2_formation'],
    ambientConditions: [],
    goals: [
      { type: 'collectAtom', species: 'Na', count: 12 },
      { type: 'collectAtom', species: 'Cl', count: 12 }
    ],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '本关累计收集 18 个 Na 原子',
      goal: { type: 'collectAtom', species: 'Na', count: 18 }
    },
    boardRule: '随机生成 8×8 棋盘：6 种元素，无初始三连、保证有解。',
    tip: '收集到的 Cl 原子会立刻两两结合成 Cl₂，但“收集原子”进度仍按消除到的 Cl 原子总数计算。额外挑战：先把 Na 收集到 18 个，再补足 Cl。'
  },
  {
    id: 8,
    name: '氯化钠合成',
    nameEn: 'Table Salt',
    tag: '离子化合物的诞生',
    brief:
      '本关环境提供“加热”条件。Cl 原子自动组成 Cl₂ 后，2 个 Na 与 1 个 Cl₂ 会发生 2Na + Cl₂ → 2NaCl。目标：生成 2 个 NaCl。',
    elements: [...ALL],
    moves: 28,
    allowedReactions: ['cl2_formation', 'nacl_formation'],
    ambientConditions: ['heat'],
    goals: [{ type: 'produce', species: 'NaCl', count: 2 }],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '速战速决：通关时剩余步数不少于 18',
      goal: { type: 'movesLeft', count: 18 }
    },
    boardRule: '随机生成 8×8 棋盘：6 种元素，无初始三连、保证有解；环境条件：加热。',
    tip: '每生成 2 个 NaCl 需要 2 个 Na 与 1 个 Cl₂（即 2 个 Cl 原子）。只要 Na 与 Cl₂ 同时在库存中，下一次消除后就会自动生成 NaCl。额外挑战：尽量快速地完成反应。'
  },
  {
    id: 9,
    name: '氮气和氢气',
    nameEn: 'Nitrogen & Hydrogen',
    tag: '合成氨的原料',
    brief:
      '氮气（N₂）与氢气（H₂）是工业合成氨的两大原料。本关收集 N、H 原子并生成 N₂ 与 H₂：生成 2 个 N₂ 与 3 个 H₂。通关后将获得铁催化剂 Fe，下一关即可挑战合成氨。',
    elements: [...ALL],
    moves: 26,
    allowedReactions: ['n2_formation', 'h2_formation'],
    ambientConditions: [],
    goals: [
      { type: 'produce', species: 'N2', count: 2 },
      { type: 'produce', species: 'H2', count: 3 }
    ],
    twoStarMovesLeft: 7,
    extraChallenge: {
      description: '本关累计收集 10 个 Cl 原子',
      goal: { type: 'collectAtom', species: 'Cl', count: 10 }
    },
    boardRule: '随机生成 8×8 棋盘：6 种元素，无初始三连、保证有解。',
    tip: 'N₂ 的 N≡N 三键非常稳定，所以合成氨需要高温、高压与催化剂。额外挑战：先额外收集 10 个 Cl 原子，再完成 N₂ / H₂ 目标。',
    unlockCatalyst: 'Fe'
  },
  {
    id: 10,
    name: '合成氨实验',
    nameEn: 'Ammonia Synthesis',
    tag: '终极实验',
    brief:
      '本关获得铁催化剂 Fe，并开放全部反应。在实验台完成工业合成氨：N₂ + 3H₂ ⇌ 2NH₃（高温 + 高压 + Fe 催化剂）。同时利用连锁反应合成 1 个碳酸 H₂CO₃：先让 H₂ 与 O₂ 点燃生成 H₂O，新生成的 H₂O 会立刻与 CO₂ 结合。目标：生成 4 个 NH₃ 和 1 个 H₂CO₃。',
    elements: [...ALL],
    moves: 30,
    allowedReactions: [
      'h2_combustion',
      'c_combustion',
      'nacl_formation',
      'haber_process',
      'carbonic_acid',
      'h2_formation',
      'o2_formation',
      'n2_formation',
      'cl2_formation'
    ],
    ambientConditions: [],
    goals: [
      { type: 'produce', species: 'NH3', count: 4 },
      { type: 'produce', species: 'H2CO3', count: 1 }
    ],
    twoStarMovesLeft: 8,
    extraChallenge: {
      description: '触发 1 次连锁反应',
      goal: { type: 'chains', count: 1 }
    },
    boardRule: '随机生成 8×8 棋盘：6 种元素，无初始三连、保证有解。',
    tip: '合成氨：实验台放入 N₂×1、H₂×3，开启“高温”“高压”并启用 Fe 催化剂。连锁反应：放入 2H₂ + 1O₂ + 1CO₂，开启“点燃”和“溶于水”，先点燃氢气生成水，新生成的水会继续与 CO₂ 反应生成碳酸。'
  }
];

export const LEVEL_MAP: Record<number, LevelDef> = Object.fromEntries(
  LEVELS.map((level) => [level.id, level])
);

export const TOTAL_LEVELS = LEVELS.length;
