/** 化学系统的核心类型定义（数据层与引擎共用，不依赖任何界面代码）。 */

export type SpeciesCategory = 'element' | 'molecule' | 'compound' | 'catalyst';

export interface Substance {
  /** 唯一标识，使用 ASCII 化学式，如 H2O */
  id: string;
  nameZh: string;
  nameEn: string;
  /** ASCII 化学式，如 H2O */
  formula: string;
  /** 带下标字符的展示化学式，如 H₂O */
  displayFormula: string;
  /** 每个分子中各元素的原子个数，如 { H: 2, O: 1 } */
  composition: Record<string, number>;
  /** 净电荷（单质/中性分子为 0） */
  charge: number;
  /** 摩尔质量 g/mol */
  molarMass: number;
  category: SpeciesCategory;
  /** 分子结构描述 */
  structure: string;
  /** 基础性质 */
  properties: string[];
  /** 卡片摘要 */
  summary: string;
  /** 元素专属：原子序数 */
  atomicNumber?: number;
  /** 强调色（界面展示用） */
  accent: string;
}

export type ConditionId = 'ignite' | 'heat' | 'highTemp' | 'highPressure' | 'dissolve' | 'excessO2';

export interface ConditionInfo {
  id: ConditionId;
  nameZh: string;
  nameEn: string;
  description: string;
  /** 是否可在实验台作为开关手动设置（excessO2 由容器中 O₂ 数量推导） */
  toggleable: boolean;
}

export type ReactionTrigger = 'auto' | 'lab';
export type EnergyChange = 'exothermic' | 'endothermic';

export interface ReactionTerm {
  species: string;
  coeff: number;
}

export interface ReactionSpec {
  id: string;
  nameZh: string;
  nameEn: string;
  /** 带下标的展示方程式，如 2H₂ + O₂ → 2H₂O */
  equation: string;
  reactants: ReactionTerm[];
  products: ReactionTerm[];
  /** 反应类型 id 列表，引用 reactionTypes 数据 */
  reactionType: string[];
  conditions: ConditionId[];
  /** 所需催化剂物质 id；无催化剂为 null */
  catalyst: string | null;
  energy: EnergyChange;
  reversible: boolean;
  /** auto：可在棋盘自动触发（也可在实验台手动）；lab：仅实验台 */
  trigger: ReactionTrigger;
  baseScore: number;
  /** 科学说明 */
  explanation: string;
  /** 游戏化抽象说明（如有） */
  abstraction?: string;
}

export interface ReactionTypeInfo {
  id: string;
  nameZh: string;
  nameEn: string;
  description: string;
}

export interface ChemistryDataset {
  substances: Substance[];
  reactions: ReactionSpec[];
  reactionTypes: ReactionTypeInfo[];
}

export const REACTION_CONDITIONS: Record<ConditionId, ConditionInfo> = {
  ignite: {
    id: 'ignite',
    nameZh: '点燃',
    nameEn: 'Ignition',
    description: '提供点火源，使可燃物开始反应。',
    toggleable: true
  },
  heat: {
    id: 'heat',
    nameZh: '加热',
    nameEn: 'Heating',
    description: '提供反应所需的热量（游戏中对“适当反应条件”的抽象）。',
    toggleable: true
  },
  highTemp: {
    id: 'highTemp',
    nameZh: '高温',
    nameEn: 'High temperature',
    description: '较高温度环境（合成氨工业条件之一）。',
    toggleable: true
  },
  highPressure: {
    id: 'highPressure',
    nameZh: '高压',
    nameEn: 'High pressure',
    description: '较高压强环境（合成氨工业条件之一）。',
    toggleable: true
  },
  dissolve: {
    id: 'dissolve',
    nameZh: '溶于水',
    nameEn: 'Aqueous dissolution',
    description: '反应物溶解于水形成水溶液环境。',
    toggleable: true
  },
  excessO2: {
    id: 'excessO2',
    nameZh: '充足氧气',
    nameEn: 'Excess oxygen',
    description: '容器中氧气充足（游戏化定义：容器内至少含有 2 个 O₂ 分子）。',
    toggleable: false
  }
};

export const CONDITION_ORDER: ConditionId[] = [
  'ignite',
  'heat',
  'highTemp',
  'highPressure',
  'dissolve',
  'excessO2'
];

/** 实验台可手动切换的条件 */
export const LAB_TOGGLE_CONDITIONS: ConditionId[] = CONDITION_ORDER.filter(
  (id) => REACTION_CONDITIONS[id].toggleable
);

export const MAX_CHAIN_ROUNDS = 6;
