/**
 * 化学系统核心类型定义（数据层 / 规则引擎 / 棋盘共用，不依赖界面与 Phaser）。
 * v2 重构：物质直接作为棋盘实体存在，反应在棋盘上按化学计量发生。
 */

export type SpeciesCategory = 'element' | 'molecule' | 'compound' | 'catalyst' | 'special';

export type AcidBase = 'acid' | 'base' | 'neutral' | 'metal' | 'nonmetal' | 'special';

export type MatterState = 'solid' | 'liquid' | 'gas' | 'abstract';

/** 元素匹配成键规则：每 atomsPerProduct 个原子聚合成 1 个 product 分子 */
export interface BondRule {
  product: string;
  atomsPerProduct: number;
}

/** 无法形成双原子分子的元素匹配时的效果（能量 / 电荷释放） */
export interface MatchEffectSpec {
  heat?: number;
  charge?: number;
}

export type TileLayout = 'single' | 'linear' | 'bent' | 'triangular' | 'hub' | 'icon';

export interface SubstanceVisual {
  layout?: TileLayout;
  /** 分子绘制的中心原子元素符号（如 H2O 的中心 O、CO2 的中心 C） */
  hub?: string;
  /** 道具图标类型 */
  icon?: 'flame' | 'heat' | 'cold' | 'catalyst' | 'bolt' | 'fission' | 'fusion' | 'charge' | 'default';
}

export interface Substance {
  /** 唯一标识，使用 ASCII 化学式，如 H2O；道具使用小写英文 id */
  id: string;
  nameZh: string;
  nameEn: string;
  /** ASCII 化学式 */
  formula: string;
  /** 带下标字符的展示化学式 */
  displayFormula: string;
  /** 每个分子 / 单元中各元素的原子个数 */
  composition: Record<string, number>;
  /** 净电荷 */
  charge: number;
  /** 摩尔质量 g/mol */
  molarMass: number;
  category: SpeciesCategory;
  structure: string;
  properties: string[];
  summary: string;
  atomicNumber?: number;
  accent: string;
  /** 是否可作为三消/成键的棋子（特殊道具、Cs 为 false） */
  matchable: boolean;
  /** 导电性 0..1，>= CONDUCTIVE_MIN 视为导体 */
  conductivity: number;
  acidBase: AcidBase;
  state: MatterState;
  /** 元素匹配成键规则（仅元素） */
  bond?: BondRule;
  /** 无成键规则的元素匹配时的效果 */
  matchEffect?: MatchEffectSpec;
  /** 是否为一次性消耗道具（如点火器 / 高温包） */
  consumable?: boolean;
  /** 归属阶段（用于关卡成长展示） */
  stage?: number;
  tags?: string[];
  visual?: SubstanceVisual;
}

export type ConditionId = 'ignite' | 'heat' | 'highTemp' | 'highPressure' | 'dissolve' | 'excessO2';

export interface ConditionInfo {
  id: ConditionId;
  nameZh: string;
  nameEn: string;
  description: string;
}

export type EnergyChange = 'exothermic' | 'endothermic';

export type ReactionKind =
  | 'explosion'
  | 'combustion'
  | 'violent'
  | 'corrosion'
  | 'neutralization'
  | 'disproportionation'
  | 'synthesis'
  | 'nuclear-fission'
  | 'nuclear-fusion';

export interface ReactionTerm {
  species: string;
  coeff: number;
}

/** 反应对环境与周围棋子的影响（由 ReactionSystem 执行） */
export interface ReactionEffectSpec {
  kind: ReactionKind;
  /** 反应中心升温（°C），负值为吸热降温 */
  heat: number;
  /** 热扩散半径（曼哈顿距离） */
  heatRadius: number;
  /** 爆炸冲击清除半径（曼哈顿距离），0 表示无冲击清除 */
  blastRadius: number;
  /** 释放电子数（>0 时向周围导体注入电荷） */
  emitsElectrons: number;
  /** 电荷注入半径 */
  chargeRadius: number;
  /** 镜头震动强度（0 表示不震动） */
  shake: number;
}

export interface ReactionSpec {
  id: string;
  nameZh: string;
  nameEn: string;
  equation: string;
  reactants: ReactionTerm[];
  products: ReactionTerm[];
  reactionType: string[];
  conditions: ConditionId[];
  catalyst: string | null;
  energy: EnergyChange;
  reversible: boolean;
  /** 自动反应队列优先级，越大越先执行 */
  priority: number;
  /** 单步连锁中同一反应最多触发次数（防止无限重复） */
  maxPerMove: number;
  baseScore: number;
  effect: ReactionEffectSpec;
  explanation: string;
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
    description: '需要点火源：关卡环境点燃、相邻点火器，或局部温度达到燃点（≥120 °C）。'
  },
  heat: {
    id: 'heat',
    nameZh: '加热',
    nameEn: 'Heating',
    description: '需要局部加热：局部温度达到 50 °C，或相邻高温包。'
  },
  highTemp: {
    id: 'highTemp',
    nameZh: '高温',
    nameEn: 'High temperature',
    description: '需要高温环境：局部温度达到 250 °C，或相邻高温包。'
  },
  highPressure: {
    id: 'highPressure',
    nameZh: '高压',
    nameEn: 'High pressure',
    description: '需要高压环境（由关卡环境提供，工业合成条件之一）。'
  },
  dissolve: {
    id: 'dissolve',
    nameZh: '溶于水',
    nameEn: 'Aqueous dissolution',
    description: '需要水溶液环境：反应物或相邻格存在水分子 H₂O。'
  },
  excessO2: {
    id: 'excessO2',
    nameZh: '充足氧气',
    nameEn: 'Excess oxygen',
    description: '需要氧气充足：反应中心 2 格范围内至少有 2 个 O₂ 分子。'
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

/** 环境与连锁常量 */
export const DEFAULT_TEMP = 20;
export const IGNITE_TEMP = 120;
export const HEAT_TEMP = 50;
export const HIGH_TEMP = 250;
export const FUSION_TEMP = 350;
export const CONDUCTIVE_MIN = 0.35;
/** 「充足氧气」条件检查：反应中心 2 格范围内 O₂ 数量 */
export const EXCESS_O2_RANGE = 2;
export const MAX_CHAIN_TICKS = 60;
export const MAX_REACTIVE_EVENTS = 24;

export interface Pos {
  r: number;
  c: number;
}

/** 棋盘实体：一个带唯一 uid 的物质棋子 */
export interface Tile {
  uid: number;
  species: string;
  /** 带电层数（0 = 中性）；只有导体可带电 */
  charge: number;
}

export type Cell = Tile | null;
export type TileGrid = Cell[][];

/** 渲染层快照（每帧生成，供棋盘动画做快照差分） */
export interface TileSnapshot {
  uid: number;
  species: string;
  charge: number;
}

export type BoardSnapshot = (TileSnapshot | null)[][];
