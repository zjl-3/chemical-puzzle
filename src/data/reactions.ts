import type { ReactionSpec } from '../core/chemistry/types';

/**
 * 化学反应数据库（首版 9 条：5 条核心反应 + 4 条双原子分子组装反应）。
 * - 所有反应均为数据驱动，经 ChemistryEngine 校验配平、原子守恒与电荷守恒。
 * - 氢气燃烧（2H₂ + O₂ → 2H₂O）是生成水的唯一注册反应，未重复注册。
 * - 数据顺序即棋盘自动反应与实验台预览的默认优先级。
 */
export const REACTIONS: ReactionSpec[] = [
  {
    id: 'h2_combustion',
    nameZh: '氢气燃烧',
    nameEn: 'Combustion of hydrogen',
    equation: '2H₂ + O₂ → 2H₂O',
    reactants: [
      { species: 'H2', coeff: 2 },
      { species: 'O2', coeff: 1 }
    ],
    products: [{ species: 'H2O', coeff: 2 }],
    reactionType: ['redox', 'exothermic', 'combination', 'combustion'],
    conditions: ['ignite'],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 300,
    explanation:
      '氢气在点燃条件下与氧气化合生成水，属于放热反应、氧化还原反应，同时也是化合反应。反应中 H 的化合价由 0 升高到 +1（被氧化），O 的化合价由 0 降低到 −2（被还原）。氢气燃烧的产物只有水，因此氢能被视为清洁能源。',
    abstraction:
      '真实燃烧是自由基链式反应，需要点火源；游戏中只要库存满足 2H₂ + 1O₂ 且“点燃”条件生效，就自动完成一次反应。'
  },
  {
    id: 'c_combustion',
    nameZh: '碳完全燃烧',
    nameEn: 'Complete combustion of carbon',
    equation: 'C + O₂ → CO₂',
    reactants: [
      { species: 'C', coeff: 1 },
      { species: 'O2', coeff: 1 }
    ],
    products: [{ species: 'CO2', coeff: 1 }],
    reactionType: ['redox', 'exothermic', 'combination', 'combustion'],
    conditions: ['ignite', 'excessO2'],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 280,
    explanation:
      '碳在氧气充足时完全燃烧生成二氧化碳，并放出热量。碳的化合价由 0 升高到 +4（被氧化），O 的化合价由 0 降低到 −2（被还原），属于放热的氧化还原反应。氧气不足时碳会发生不完全燃烧生成一氧化碳，本作只模拟完全燃烧。',
    abstraction:
      '“充足氧气”在游戏中量化为：反应容器中至少有 2 个 O₂ 分子，实际反应只消耗 1 个 O₂，多余的 O₂ 留在容器中。'
  },
  {
    id: 'nacl_formation',
    nameZh: '氯化钠形成',
    nameEn: 'Formation of sodium chloride',
    equation: '2Na + Cl₂ → 2NaCl',
    reactants: [
      { species: 'Na', coeff: 2 },
      { species: 'Cl2', coeff: 1 }
    ],
    products: [{ species: 'NaCl', coeff: 2 }],
    reactionType: ['redox', 'exothermic', 'combination'],
    conditions: ['heat'],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 320,
    explanation:
      '钠与氯气剧烈反应生成氯化钠。钠原子失去 1 个电子形成 Na⁺（被氧化，0 → +1 价），氯原子得到 1 个电子形成 Cl⁻（被还原，0 → −1 价），Na⁺ 与 Cl⁻ 通过离子键结合成氯化钠晶体，反应放出大量热。',
    abstraction:
      '需求中的“适当反应条件”在游戏中抽象为“加热”条件。真实反应中钠在氯气中常温即可剧烈反应，此处是为游戏化平衡而做的简化，请勿据此记忆实验条件。'
  },
  {
    id: 'haber_process',
    nameZh: '工业合成氨（哈伯法）',
    nameEn: 'Haber–Bosch ammonia synthesis',
    equation: 'N₂ + 3H₂ ⇌ 2NH₃',
    reactants: [
      { species: 'N2', coeff: 1 },
      { species: 'H2', coeff: 3 }
    ],
    products: [{ species: 'NH3', coeff: 2 }],
    reactionType: ['redox', 'exothermic', 'combination', 'reversible'],
    conditions: ['highTemp', 'highPressure'],
    catalyst: 'Fe',
    energy: 'exothermic',
    reversible: true,
    trigger: 'lab',
    baseScore: 600,
    explanation:
      '氮气与氢气在高温、高压和铁基催化剂作用下合成氨，是一个气体分子数减小、放热的可逆反应。工业上通常控制在约 400–500 ℃、10–30 MPa，并使用铁基催化剂；同时不断冷凝分离液氨、循环未反应的气体以提高原料利用率。反应中 N 由 0 价降低到 −3 价（被还原），H 由 0 价升高到 +1 价（被氧化）。',
    abstraction:
      '“高温 + 高压 + 铁基催化剂”是真实工业条件在游戏中的开关化表示。合成氨只能在实验台中手动完成，需要先解锁并启用 Fe 催化剂。'
  },
  {
    id: 'carbonic_acid',
    nameZh: '碳酸形成',
    nameEn: 'Formation of carbonic acid',
    equation: 'CO₂ + H₂O ⇌ H₂CO₃',
    reactants: [
      { species: 'CO2', coeff: 1 },
      { species: 'H2O', coeff: 1 }
    ],
    products: [{ species: 'H2CO3', coeff: 1 }],
    reactionType: ['combination', 'reversible', 'endothermic'],
    conditions: ['dissolve'],
    catalyst: null,
    energy: 'endothermic',
    reversible: true,
    trigger: 'auto',
    baseScore: 260,
    explanation:
      '二氧化碳溶于水后，部分 CO₂ 与水分子结合生成碳酸 H₂CO₃。该反应可逆，水合平衡常数很小（25 ℃ 时约 1.7×10⁻³），溶液中碳酸浓度很低，因此碳酸仅存在于水溶液中、很不稳定，容易分解为 CO₂ 和 H₂O。水合生成碳酸这一步骤为弱吸热过程。',
    abstraction:
      '游戏中以“溶于水”条件表示 CO₂ 与 H₂O 在水溶液环境中建立平衡，不模拟溶解平衡、电离平衡的定量计算。'
  },
  {
    id: 'h2_formation',
    nameZh: '氢分子形成',
    nameEn: 'Formation of hydrogen molecule',
    equation: '2H → H₂',
    reactants: [{ species: 'H', coeff: 2 }],
    products: [{ species: 'H2', coeff: 1 }],
    reactionType: ['combination', 'exothermic'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 80,
    explanation:
      '两个氢原子通过共用一对电子形成 H—H 单键，结合成氢分子并释放能量。真实化学中游离的氢原子很不稳定，会迅速两两结合为 H₂。',
    abstraction:
      '棋盘上的元素棋子表示“元素原子资源”，并非稳定的游离原子。两两结合为双原子分子是游戏对分子组装的抽象表达。'
  },
  {
    id: 'o2_formation',
    nameZh: '氧分子形成',
    nameEn: 'Formation of oxygen molecule',
    equation: '2O → O₂',
    reactants: [{ species: 'O', coeff: 2 }],
    products: [{ species: 'O2', coeff: 1 }],
    reactionType: ['combination', 'exothermic'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 80,
    explanation:
      '两个氧原子结合形成 O=O 双键，构成氧分子。氧分子是氧气在常温下的存在形式；游离氧原子同样很不稳定。',
    abstraction: '游戏抽象：将收集到的氧原子资源两两组装为 O₂ 分子。'
  },
  {
    id: 'n2_formation',
    nameZh: '氮分子形成',
    nameEn: 'Formation of nitrogen molecule',
    equation: '2N → N₂',
    reactants: [{ species: 'N', coeff: 2 }],
    products: [{ species: 'N2', coeff: 1 }],
    reactionType: ['combination', 'exothermic'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 80,
    explanation:
      '两个氮原子通过三键（N≡N）结合成非常稳定的氮分子。N≡N 键能高达约 946 kJ/mol，这正是氮气化学性质稳定、工业合成氨需要高温高压与催化剂的原因。',
    abstraction: '游戏抽象：将收集到的氮原子资源两两组装为 N₂ 分子。'
  },
  {
    id: 'cl2_formation',
    nameZh: '氯分子形成',
    nameEn: 'Formation of chlorine molecule',
    equation: '2Cl → Cl₂',
    reactants: [{ species: 'Cl', coeff: 2 }],
    products: [{ species: 'Cl2', coeff: 1 }],
    reactionType: ['combination', 'exothermic'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 80,
    explanation: '两个氯原子共用一对电子形成 Cl—Cl 单键，构成氯分子。常温下氯气以 Cl₂ 形式存在。',
    abstraction: '游戏抽象：将收集到的氯原子资源两两组装为 Cl₂ 分子。'
  }
];

export const REACTION_MAP: Record<string, ReactionSpec> = Object.fromEntries(
  REACTIONS.map((reaction) => [reaction.id, reaction])
);
