import type { ReactionSpec } from '../core/chemistry/types';

/**
 * 棋盘化学反应数据库（v2：全部反应直接在棋盘上发生）。
 * - 数据驱动：每条反应由 ChemistryEngine 校验配平、原子守恒与电荷守恒。
 * - 反应发生条件：反应物棋子按化学计量系数在棋盘上相邻连通，且满足反应条件 / 催化剂。
 * - 每个反应必须满足「产物棋子数 ≤ 反应物棋子数」，才能直接放回反应物所占据的格子。
 * - 数据顺序与 priority 共同决定自动反应队列优先级（priority 大者先执行）。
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
    priority: 80,
    maxPerMove: 3,
    baseScore: 300,
    effect: { kind: 'explosion', heat: 220, heatRadius: 2, blastRadius: 1, emitsElectrons: 0, chargeRadius: 0, shake: 0.008 },
    explanation:
      '氢气在点燃条件下与氧气化合生成水，属于放热反应、氧化还原反应与化合反应。H 的化合价由 0 升高到 +1（被氧化），O 的化合价由 0 降低到 −2（被还原）。',
    abstraction:
      '燃烧是剧烈的放热反应。游戏中 1 个 H₂ 棋子代表 1 个氢分子，必须凑齐 2 个 H₂ 与 1 个 O₂ 才能生成 2 个 H₂O；爆炸热量会向周围扩散并可能点燃附近的下一组反应物。'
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
    priority: 70,
    maxPerMove: 3,
    baseScore: 260,
    effect: { kind: 'combustion', heat: 160, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0.004 },
    explanation:
      '碳在氧气充足时完全燃烧生成二氧化碳并放出热量。碳的化合价由 0 升高到 +4（被氧化），O 由 0 降低到 −2（被还原）。氧气不足时会发生不完全燃烧，本作只模拟完全燃烧。',
    abstraction:
      '「充足氧气」量化为：反应中心 2 格范围内至少有 2 个 O₂ 分子。实际反应只消耗 1 个 O₂，多余的氧气留在棋盘上。'
  },
  {
    id: 'h2_cl2',
    nameZh: '氢气在氯气中燃烧',
    nameEn: 'Combustion of hydrogen in chlorine',
    equation: 'H₂ + Cl₂ → 2HCl',
    reactants: [
      { species: 'H2', coeff: 1 },
      { species: 'Cl2', coeff: 1 }
    ],
    products: [{ species: 'HCl', coeff: 2 }],
    reactionType: ['redox', 'exothermic', 'combination', 'combustion'],
    conditions: ['ignite'],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 75,
    maxPerMove: 3,
    baseScore: 280,
    effect: { kind: 'combustion', heat: 140, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0.004 },
    explanation:
      '氢气在氯气中燃烧，发出苍白色火焰，生成氯化氢气体。H 由 0 价升高到 +1 价，Cl 由 0 价降低到 −1 价，属于放热的氧化还原反应。',
    abstraction: '1 个 H₂ 与 1 个 Cl₂ 相邻并满足点燃条件，即生成 2 个 HCl 棋子。HCl 在本作中以盐酸（水溶液）形式表现。'
  },
  {
    id: 'cl2_naoh',
    nameZh: '氯气与氢氧化钠（歧化）',
    nameEn: 'Disproportionation of chlorine in alkali',
    equation: 'Cl₂ + 2NaOH → NaCl + NaClO + H₂O',
    reactants: [
      { species: 'Cl2', coeff: 1 },
      { species: 'NaOH', coeff: 2 }
    ],
    products: [
      { species: 'NaCl', coeff: 1 },
      { species: 'NaClO', coeff: 1 },
      { species: 'H2O', coeff: 1 }
    ],
    reactionType: ['redox', 'exothermic', 'disproportionation'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 72,
    maxPerMove: 3,
    baseScore: 380,
    effect: { kind: 'disproportionation', heat: 110, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0.003 },
    explanation:
      '氯气与氢氧化钠溶液反应生成氯化钠、次氯酸钠和水：Cl₂ + 2NaOH → NaCl + NaClO + H₂O。氯元素在同一反应中由 0 价一部分降低到 −1 价（被还原为 Cl⁻），一部分升高到 +1 价（被氧化为 ClO⁻），属于歧化反应；次氯酸钠是漂白剂与消毒剂的有效成分。',
    abstraction:
      'Cl₂ 与 2 个 NaOH 相邻连通即可反应，1:2 化学计量比严格校验。生成的 NaCl、NaClO 与 H₂O 都留在棋盘上，可继续参与中和等后续反应。'
  },
  {
    id: 'na_cl2',
    nameZh: '钠在氯气中燃烧',
    nameEn: 'Combustion of sodium in chlorine',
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
    priority: 78,
    maxPerMove: 3,
    baseScore: 320,
    effect: { kind: 'explosion', heat: 260, heatRadius: 2, blastRadius: 1, emitsElectrons: 0, chargeRadius: 0, shake: 0.007 },
    explanation:
      '钠与氯气剧烈反应生成氯化钠。钠原子失去 1 个电子形成 Na⁺（0 → +1 价，被氧化），氯原子得到 1 个电子形成 Cl⁻（0 → −1 价，被还原），Na⁺ 与 Cl⁻ 通过离子键结合成氯化钠，反应放出大量热。',
    abstraction:
      '真实反应中钠在氯气中常温即可剧烈进行；游戏中为便于平衡，抽象为需要「加热」（局部温度 ≥50 °C 或邻近高温包）。请勿据此记忆实验条件。'
  },
  {
    id: 'zn_hcl',
    nameZh: '锌与盐酸反应',
    nameEn: 'Zinc with hydrochloric acid',
    equation: 'Zn + 2HCl → ZnCl₂ + H₂',
    reactants: [
      { species: 'Zn', coeff: 1 },
      { species: 'HCl', coeff: 2 }
    ],
    products: [
      { species: 'ZnCl2', coeff: 1 },
      { species: 'H2', coeff: 1 }
    ],
    reactionType: ['redox', 'exothermic', 'displacement', 'electrochemistry'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 85,
    maxPerMove: 3,
    baseScore: 340,
    effect: { kind: 'corrosion', heat: 90, heatRadius: 1, blastRadius: 0, emitsElectrons: 1, chargeRadius: 1, shake: 0.003 },
    explanation:
      '锌是比较活泼的金属，能与稀盐酸发生置换反应：Zn + 2HCl → ZnCl₂ + H₂↑。Zn 失去 2 个电子被氧化为 Zn²⁺，H⁺ 得到电子被还原为 H₂。反应放热，并伴随电子转移。',
    abstraction:
      '1 个 Zn 棋子和 2 个 HCl 棋子相邻即可反应。反应释放的电子会注入周围 1 格内的导体，使导体带电；当 2 个及以上相邻带电导体连通时形成电链放电。'
  },
  {
    id: 'zn_h2so4',
    nameZh: '锌与稀硫酸反应',
    nameEn: 'Zinc with dilute sulfuric acid',
    equation: 'Zn + H₂SO₄ → ZnSO₄ + H₂',
    reactants: [
      { species: 'Zn', coeff: 1 },
      { species: 'H2SO4', coeff: 1 }
    ],
    products: [
      { species: 'ZnSO4', coeff: 1 },
      { species: 'H2', coeff: 1 }
    ],
    reactionType: ['redox', 'exothermic', 'displacement', 'electrochemistry'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 85,
    maxPerMove: 3,
    baseScore: 360,
    effect: { kind: 'corrosion', heat: 100, heatRadius: 1, blastRadius: 0, emitsElectrons: 1, chargeRadius: 1, shake: 0.003 },
    explanation:
      '锌与稀硫酸发生置换反应生成硫酸锌和氢气：Zn + H₂SO₄ → ZnSO₄ + H₂↑。Zn 由 0 价升高到 +2 价，H 由 +1 价降低到 0 价，反应放热并伴随电子转移。',
    abstraction: '游戏以稀硫酸的化学式 H₂SO₄ 直接作为棋盘物质；电子同样注入周围导体形成电荷。'
  },
  {
    id: 'neutralization_hcl',
    nameZh: '盐酸与氢氧化钠中和',
    nameEn: 'Neutralization of hydrochloric acid',
    equation: 'HCl + NaOH → NaCl + H₂O',
    reactants: [
      { species: 'HCl', coeff: 1 },
      { species: 'NaOH', coeff: 1 }
    ],
    products: [
      { species: 'NaCl', coeff: 1 },
      { species: 'H2O', coeff: 1 }
    ],
    reactionType: ['acidbase', 'exothermic', 'neutralization'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 80,
    maxPerMove: 3,
    baseScore: 260,
    effect: { kind: 'neutralization', heat: 70, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0.002 },
    explanation:
      '盐酸与氢氧化钠发生中和反应：HCl + NaOH → NaCl + H₂O。实质是 H⁺ + OH⁻ → H₂O，属于放热的复分解反应，生成盐和水。',
    abstraction: '酸碱中和只对数据中注册的酸碱对成立；酸不会腐蚀玻璃、非金属等不适用物质。'
  },
  {
    id: 'neutralization_h2so4',
    nameZh: '硫酸与氢氧化钠中和',
    nameEn: 'Neutralization of sulfuric acid',
    equation: 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O',
    reactants: [
      { species: 'H2SO4', coeff: 1 },
      { species: 'NaOH', coeff: 2 }
    ],
    products: [
      { species: 'Na2SO4', coeff: 1 },
      { species: 'H2O', coeff: 2 }
    ],
    reactionType: ['acidbase', 'exothermic', 'neutralization'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 80,
    maxPerMove: 3,
    baseScore: 360,
    effect: { kind: 'neutralization', heat: 120, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0.002 },
    explanation:
      '硫酸与氢氧化钠按 1:2 的化学计量比中和：H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O。硫酸是二元酸，两个 H⁺ 分别与 OH⁻ 结合生成水。',
    abstraction: '需要 1 个 H₂SO₄ 棋子与相邻连通的 2 个 NaOH 棋子同时参与，严格遵循 1:2 配比。'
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
    reactionType: ['combination', 'reversible', 'endothermic', 'acidbase'],
    conditions: ['dissolve'],
    catalyst: null,
    energy: 'endothermic',
    reversible: true,
    priority: 40,
    maxPerMove: 2,
    baseScore: 200,
    effect: { kind: 'synthesis', heat: -20, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0 },
    explanation:
      '二氧化碳溶于水后，部分 CO₂ 与水分子结合生成碳酸 H₂CO₃。该反应可逆，平衡常数很小，碳酸仅存在于水溶液中且不稳定。',
    abstraction:
      '以「溶于水」条件（反应物或相邻存在 H₂O）表示水溶液环境，不模拟溶解平衡与电离平衡的定量计算，也不模拟逆反应速率。'
  },
  {
    id: 'haber',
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
    priority: 60,
    maxPerMove: 2,
    baseScore: 600,
    effect: { kind: 'synthesis', heat: 80, heatRadius: 1, blastRadius: 0, emitsElectrons: 0, chargeRadius: 0, shake: 0.003 },
    explanation:
      '氮气与氢气在高温、高压和铁基催化剂作用下合成氨：N₂ + 3H₂ ⇌ 2NH₃。这是气体分子数减小的放热可逆反应。工业上通常控制在约 400–500 ℃、10–30 MPa 并使用铁基催化剂。N 由 0 价降低到 −3 价（被还原），H 由 0 价升高到 +1 价（被氧化）。',
    abstraction:
      '「高温 + 高压 + 铁基催化剂」是真实工业条件的开关化表示：高压由关卡环境提供，高温需要局部温度 ≥250 °C 或相邻高温包，催化剂需要 Fe 棋子相邻。不模拟真实反应器参数。'
  },
  {
    id: 'cs_water',
    nameZh: '铯与水剧烈反应',
    nameEn: 'Violent reaction of caesium with water',
    equation: '2Cs + 2H₂O → 2CsOH + H₂',
    reactants: [
      { species: 'Cs', coeff: 2 },
      { species: 'H2O', coeff: 2 }
    ],
    products: [
      { species: 'CsOH', coeff: 2 },
      { species: 'H2', coeff: 1 }
    ],
    reactionType: ['redox', 'exothermic', 'violent'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    priority: 95,
    maxPerMove: 2,
    baseScore: 700,
    effect: { kind: 'violent', heat: 520, heatRadius: 3, blastRadius: 2, emitsElectrons: 0, chargeRadius: 0, shake: 0.012 },
    explanation:
      '铯是极活泼的碱金属，遇水剧烈反应生成氢氧化铯和氢气：2Cs + 2H₂O → 2CsOH + H₂↑。反应放出大量热，可使氢气燃烧甚至引发剧烈爆炸。',
    abstraction:
      '本反应仅作高危反应的抽象游戏表现：不提供任何现实操作步骤或条件参数，游戏中的爆炸范围与热量经过平衡控制。需要 2 个 Cs 与 2 个 H₂O 相邻连通才能触发，满足计量比。'
  }
];

export const REACTION_MAP: Record<string, ReactionSpec> = Object.fromEntries(
  REACTIONS.map((reaction) => [reaction.id, reaction])
);
