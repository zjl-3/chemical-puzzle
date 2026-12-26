import type { AcidBase, MatterState, SpeciesCategory, Substance, TileLayout } from '../core/chemistry/types';
import { molarMassOf } from './atomicMasses';
import { ELEMENT_VISUALS } from './elements';

type SubstanceSeed = Omit<Substance, 'molarMass'>;

function define(seed: SubstanceSeed): Substance {
  const molarMass = seed.category === 'special' ? 0 : molarMassOf(seed.composition);
  return { ...seed, molarMass };
}

function element(
  symbol: 'H' | 'O' | 'C' | 'N' | 'Na' | 'Cl' | 'Zn' | 'Cs',
  opts: {
    structure: string;
    properties: string[];
    summary: string;
    matchable: boolean;
    conductivity: number;
    acidBase: AcidBase;
    state: MatterState;
    stage: number;
    bond?: { product: string; atomsPerProduct: number };
    matchEffect?: { heat?: number; charge?: number };
    tags?: string[];
    layout?: TileLayout;
  }
): Substance {
  const visual = ELEMENT_VISUALS[symbol];
  return define({
    id: symbol,
    nameZh: visual.nameZh,
    nameEn: visual.nameEn,
    formula: symbol,
    displayFormula: symbol,
    composition: { [symbol]: 1 },
    charge: 0,
    category: 'element',
    structure: opts.structure,
    properties: opts.properties,
    summary: opts.summary,
    atomicNumber: visual.atomicNumber,
    accent: visual.color,
    matchable: opts.matchable,
    conductivity: opts.conductivity,
    acidBase: opts.acidBase,
    state: opts.state,
    bond: opts.bond,
    matchEffect: opts.matchEffect,
    stage: opts.stage,
    tags: opts.tags,
    visual: { layout: opts.layout ?? 'single' }
  });
}

function molecule(
  id: string,
  nameZh: string,
  nameEn: string,
  formula: string,
  displayFormula: string,
  composition: Record<string, number>,
  opts: {
    structure: string;
    properties: string[];
    summary: string;
    accent: string;
    stage: number;
    acidBase?: AcidBase;
    conductivity?: number;
    state?: MatterState;
    category?: SpeciesCategory;
    layout?: TileLayout;
    hub?: string;
    tags?: string[];
  }
): Substance {
  return define({
    id,
    nameZh,
    nameEn,
    formula,
    displayFormula,
    composition,
    charge: 0,
    category: opts.category ?? 'compound',
    structure: opts.structure,
    properties: opts.properties,
    summary: opts.summary,
    accent: opts.accent,
    matchable: true,
    conductivity: opts.conductivity ?? 0,
    acidBase: opts.acidBase ?? 'neutral',
    state: opts.state ?? 'gas',
    stage: opts.stage,
    tags: opts.tags,
    visual: { layout: opts.layout ?? 'hub', hub: opts.hub }
  });
}

function prop(
  id: string,
  nameZh: string,
  nameEn: string,
  displayFormula: string,
  accent: string,
  icon: NonNullable<Substance['visual']>['icon'],
  opts: {
    summary: string;
    structure: string;
    properties: string[];
    stage: number;
    conductivity?: number;
    tags?: string[];
  }
): Substance {
  return define({
    id,
    nameZh,
    nameEn,
    formula: '',
    displayFormula,
    composition: {},
    charge: 0,
    category: 'special',
    structure: opts.structure,
    properties: opts.properties,
    summary: opts.summary,
    accent,
    matchable: false,
    conductivity: opts.conductivity ?? 0,
    acidBase: 'special',
    state: 'abstract',
    consumable: true,
    stage: opts.stage,
    tags: opts.tags,
    visual: { layout: 'icon', icon }
  });
}

/**
 * 物质数据库（31 种）：
 * 8 种原子元素 + 4 种双原子分子 + 12 种化合物 + 1 种催化剂 + 6 种特殊道具。
 * 摩尔质量由标准原子量程序化计算；所有字段由 ChemistryEngine 校验。
 */
export const SUBSTANCES: Substance[] = [
  // ------------------------------------------------------------------ 元素
  element('H', {
    structure: '单个氢原子（游戏中的原子资源态）。自然界中氢主要以双原子分子 H₂ 存在。',
    properties: ['原子序数 1，相对原子质量约 1.008', '最轻的元素，宇宙中丰度最高', '两个氢原子可共用电子对形成 H—H 单键'],
    summary: '最轻的元素；两个氢原子可通过匹配聚合成 1 个氢气分子 H₂。',
    matchable: true,
    conductivity: 0,
    acidBase: 'nonmetal',
    state: 'gas',
    stage: 1,
    bond: { product: 'H2', atomsPerProduct: 2 }
  }),
  element('O', {
    structure: '单个氧原子（游戏中的原子资源态）。自然界中氧主要以 O₂ 分子或化合物形式存在。',
    properties: ['原子序数 8，相对原子质量约 16.00', '地壳中含量最高的元素', '电负性约 3.44，支持燃烧与呼吸'],
    summary: '地壳中含量最高的元素；两个氧原子匹配聚合为 1 个氧气分子 O₂。',
    matchable: true,
    conductivity: 0,
    acidBase: 'nonmetal',
    state: 'gas',
    stage: 1,
    bond: { product: 'O2', atomsPerProduct: 2 }
  }),
  element('C', {
    structure: '单个碳原子（石墨碳单质的抽象表示）。碳原子以共价网络构成石墨、金刚石等单质。',
    properties: ['原子序数 6，相对原子质量约 12.01', '常温稳定，高温下可被氧气氧化', '石墨具有导电性'],
    summary: '有机物的骨架元素，也是重要的还原剂；匹配时释放能量并升温，可作导体。',
    matchable: true,
    conductivity: 0.55,
    acidBase: 'nonmetal',
    state: 'solid',
    stage: 1,
    matchEffect: { heat: 45 },
    tags: ['conductor']
  }),
  element('N', {
    structure: '单个氮原子（原子资源态）。两个氮原子以三键 N≡N 结合为非常稳定的 N₂。',
    properties: ['原子序数 7，相对原子质量约 14.01', '空气中体积分数约 78% 是 N₂', 'N≡N 键能约 946 kJ/mol，性质稳定'],
    summary: '空气主要成分；两个氮原子匹配聚合为 1 个氮气分子 N₂。',
    matchable: true,
    conductivity: 0,
    acidBase: 'nonmetal',
    state: 'gas',
    stage: 3,
    bond: { product: 'N2', atomsPerProduct: 2 }
  }),
  element('Na', {
    structure: '单个钠原子（活泼碱金属单质）。最外层 1 个电子极易失去。',
    properties: ['原子序数 11，相对原子质量约 22.99', '活泼金属，焰色反应呈黄色', '具有良好的导电性'],
    summary: '活泼碱金属；匹配时释放电子给周围导体，使导体带电。',
    matchable: true,
    conductivity: 0.9,
    acidBase: 'metal',
    state: 'solid',
    stage: 2,
    matchEffect: { charge: 1, heat: 30 },
    tags: ['conductor', 'metal']
  }),
  element('Cl', {
    structure: '单个氯原子（原子资源态）。两个氯原子共用一对电子形成 Cl—Cl 单键。',
    properties: ['原子序数 17，相对原子质量约 35.45', '黄绿色有毒气体 Cl₂', '活泼非金属，具有强氧化性'],
    summary: '活泼非金属；两个氯原子匹配聚合为 1 个氯气分子 Cl₂。',
    matchable: true,
    conductivity: 0,
    acidBase: 'nonmetal',
    state: 'gas',
    stage: 2,
    bond: { product: 'Cl2', atomsPerProduct: 2 }
  }),
  element('Zn', {
    structure: '单个锌原子（金属锌单质）。金属键使锌具有良好的延展性与导电性。',
    properties: ['原子序数 30，相对原子质量约 65.38', '活动性中等，与稀盐酸、稀硫酸反应放出氢气', '导电性良好'],
    summary: '中等活泼金属；与酸反应生成锌盐并放出氢气，同时释放电子形成电荷。',
    matchable: true,
    conductivity: 1,
    acidBase: 'metal',
    state: 'solid',
    stage: 4,
    matchEffect: { charge: 1, heat: 20 },
    tags: ['conductor', 'metal', 'corrodible']
  }),
  element('Cs', {
    structure: '单个铯原子（超活泼碱金属）。最外层电子极易失去，遇水发生剧烈放热反应。',
    properties: ['原子序数 55，相对原子质量约 132.91', '极活泼碱金属，常温下为银金色软金属', '与水接触会发生剧烈反应，游戏中作高危险抽象表现'],
    summary: '稀有高危金属；不能三消，与水相邻时触发剧烈放热反应，是高度抽象的玩法表现。',
    matchable: false,
    conductivity: 0.85,
    acidBase: 'metal',
    state: 'solid',
    stage: 5,
    tags: ['conductor', 'metal', 'rare', 'special']
  }),

  // ------------------------------------------------------------------ 双原子分子
  molecule('H2', '氢气', 'Hydrogen gas', 'H2', 'H₂', { H: 2 }, {
    structure: '双原子分子，两个氢原子共用一对电子形成 H—H 单键。',
    properties: ['无色无味、密度最小的气体', '易燃，点燃后与氧气反应生成水', '燃烧产物只有水，被视为清洁能源'],
    summary: '最轻的气体，燃烧只生成水的清洁能源。',
    accent: '#38bdf8',
    stage: 1,
    layout: 'linear'
  }),
  molecule('O2', '氧气', 'Oxygen gas', 'O2', 'O₂', { O: 2 }, {
    structure: '双原子分子，两个氧原子以 O=O 双键结合。',
    properties: ['无色无味气体，约占空气体积的 21%', '具有氧化性，能支持燃烧', '是呼吸与燃烧不可缺少的物质'],
    summary: '支持燃烧与呼吸的气体，约占空气体积的 21%。',
    accent: '#fb7185',
    stage: 1,
    layout: 'linear'
  }),
  molecule('N2', '氮气', 'Nitrogen gas', 'N2', 'N₂', { N: 2 }, {
    structure: '双原子分子，两个氮原子以 N≡N 三键结合，非常稳定。',
    properties: ['无色无味气体，约占空气体积的 78%', '常温下化学性质很稳定，可作保护气', '工业合成氨的氮源'],
    summary: '性质稳定的双原子气体，合成氨的氮源。',
    accent: '#818cf8',
    stage: 3,
    layout: 'linear'
  }),
  molecule('Cl2', '氯气', 'Chlorine gas', 'Cl2', 'Cl₂', { Cl: 2 }, {
    structure: '双原子分子，两个氯原子以 Cl—Cl 单键结合。',
    properties: ['黄绿色、有刺激性气味的有毒气体', '密度比空气大', '氧化性强，能与多数金属反应'],
    summary: '黄绿色有毒气体，具有强氧化性。',
    accent: '#34d399',
    stage: 2,
    layout: 'linear'
  }),

  // ------------------------------------------------------------------ 化合物
  molecule('H2O', '水', 'Water', 'H2O', 'H₂O', { H: 2, O: 1 }, {
    structure: 'V 形分子，O—H 键角约 104.5°，是常见的极性溶剂。',
    properties: ['无色无味液体，标准沸点 100 ℃、凝固点 0 ℃', '良好的溶剂，参与大量化学反应', '由氢、氧两种元素组成'],
    summary: '生命之源，最常见的溶剂与反应产物。',
    accent: '#22d3ee',
    stage: 1,
    state: 'liquid',
    conductivity: 0.08,
    layout: 'bent',
    hub: 'O'
  }),
  molecule('CO2', '二氧化碳', 'Carbon dioxide', 'CO2', 'CO₂', { C: 1, O: 2 }, {
    structure: '直线形分子 O=C=O，键角 180°，分子为非极性分子。',
    properties: ['无色无味气体，密度比空气大', '不能燃烧，也不支持燃烧', '溶于水后部分与水反应生成碳酸'],
    summary: '碳完全燃烧的产物，植物光合作用的原料。',
    accent: '#60a5fa',
    stage: 1,
    conductivity: 0,
    layout: 'linear',
    hub: 'C'
  }),
  molecule('NaCl', '氯化钠', 'Sodium chloride', 'NaCl', 'NaCl', { Na: 1, Cl: 1 }, {
    structure: '离子化合物，Na⁺ 与 Cl⁻ 通过离子键结合成离子晶体。',
    properties: ['白色晶体，熔点约 801 ℃', '易溶于水，水溶液能导电', '食盐的主要成分，重要的化工原料'],
    summary: '食盐的主要成分，典型的离子化合物。',
    accent: '#c084fc',
    stage: 2,
    state: 'solid',
    conductivity: 0,
    layout: 'linear',
    hub: 'Na'
  }),
  molecule('NH3', '氨', 'Ammonia', 'NH3', 'NH₃', { N: 1, H: 3 }, {
    structure: '三角锥形分子，N—H 键角约 107°，氮原子上有一对孤对电子。',
    properties: ['无色、有刺激性气味的气体', '极易溶于水，水溶液呈碱性', '氮肥工业与硝酸生产的重要原料'],
    summary: '工业合成氨的产物，氮肥工业的基础原料。',
    accent: '#f472b6',
    stage: 4,
    layout: 'triangular',
    hub: 'N'
  }),
  molecule('H2CO3', '碳酸', 'Carbonic acid', 'H2CO3', 'H₂CO₃', { H: 2, C: 1, O: 3 }, {
    structure: '含一个 C=O 双键与两个 O—H 单键，仅稳定存在于水溶液中。',
    properties: ['纯物质极不稳定，仅存在于水溶液中', '二元弱酸，能使紫色石蕊溶液变红', '与 CO₂ 溶解建立平衡：CO₂ + H₂O ⇌ H₂CO₃'],
    summary: '二氧化碳溶于水后生成的弱酸，不稳定易分解。',
    accent: '#2dd4bf',
    stage: 3,
    state: 'liquid',
    conductivity: 0.15,
    acidBase: 'acid',
    layout: 'hub',
    hub: 'C',
    tags: ['acid']
  }),
  molecule('HCl', '盐酸', 'Hydrochloric acid', 'HCl', 'HCl', { H: 1, Cl: 1 }, {
    structure: '氯化氢分子为极性共价分子；水溶液即盐酸，完全电离出 H⁺ 与 Cl⁻。',
    properties: ['氯化氢是无色有刺激性气味的气体', '水溶液为强酸，具有腐蚀性', '能与活泼金属、碱、碳酸盐反应'],
    summary: '强酸，可腐蚀活泼金属，也能被碱中和生成盐和水。',
    accent: '#4ade80',
    stage: 3,
    state: 'liquid',
    conductivity: 0.75,
    acidBase: 'acid',
    layout: 'linear',
    hub: 'Cl',
    tags: ['acid', 'conductor']
  }),
  molecule('NaOH', '氢氧化钠', 'Sodium hydroxide', 'NaOH', 'NaOH', { Na: 1, O: 1, H: 1 }, {
    structure: '离子化合物，由 Na⁺ 与 OH⁻ 构成；水溶液呈强碱性。',
    properties: ['白色固体，易潮解，溶解时放热', '强碱，具有腐蚀性', '能与酸发生中和反应'],
    summary: '强碱，能与酸中和生成盐和水。',
    accent: '#fbbf24',
    stage: 3,
    state: 'solid',
    conductivity: 0.7,
    acidBase: 'base',
    layout: 'linear',
    hub: 'O',
    tags: ['base', 'conductor']
  }),
  molecule('NaClO', '次氯酸钠', 'Sodium hypochlorite', 'NaClO', 'NaClO', { Na: 1, Cl: 1, O: 1 }, {
    structure: '由 Na⁺ 与 ClO⁻ 构成的离子化合物；ClO⁻ 中氯为 +1 价，具有强氧化性。',
    properties: ['84 消毒液的有效成分', '强氧化性，可漂白与消毒', '水溶液呈碱性（ClO⁻ 水解）'],
    summary: '氯气与氢氧化钠发生歧化反应的产物之一，强氧化性盐。',
    accent: '#facc15',
    stage: 3,
    state: 'liquid',
    conductivity: 0.55,
    acidBase: 'base',
    layout: 'linear',
    hub: 'O',
    tags: ['oxidizer', 'salt', 'conductor']
  }),
  molecule('H2SO4', '硫酸', 'Sulfuric acid', 'H2SO4', 'H₂SO₄', { H: 2, S: 1, O: 4 }, {
    structure: '中心硫原子与四个氧原子成键，两个羟基上的氢可电离；稀硫酸为二元强酸。',
    properties: ['无色油状液体，浓硫酸具有吸水性与强腐蚀性', '稀硫酸能与活泼金属反应放出氢气', '能与碱发生中和反应生成硫酸盐'],
    summary: '二元强酸，可腐蚀锌等活泼金属并与碱中和。',
    accent: '#f87171',
    stage: 4,
    state: 'liquid',
    conductivity: 0.75,
    acidBase: 'acid',
    layout: 'hub',
    hub: 'S',
    tags: ['acid', 'conductor']
  }),
  molecule('ZnCl2', '氯化锌', 'Zinc chloride', 'ZnCl2', 'ZnCl₂', { Zn: 1, Cl: 2 }, {
    structure: '锌离子与氯离子构成的盐，可溶于水。',
    properties: ['白色固体，易溶于水', '水溶液因 Zn²⁺ 水解呈弱酸性', '常用作助熔剂与脱水剂'],
    summary: '锌与盐酸反应生成的盐。',
    accent: '#a8b3c7',
    stage: 4,
    state: 'solid',
    conductivity: 0,
    layout: 'linear',
    hub: 'Zn'
  }),
  molecule('ZnSO4', '硫酸锌', 'Zinc sulfate', 'ZnSO4', 'ZnSO₄', { Zn: 1, S: 1, O: 4 }, {
    structure: '由 Zn²⁺ 与 SO₄²⁻ 构成的离子化合物。',
    properties: ['无色晶体，易溶于水', '水溶液呈弱酸性', '可用于电镀与农业'],
    summary: '锌与稀硫酸反应生成的盐。',
    accent: '#93c5fd',
    stage: 4,
    state: 'solid',
    conductivity: 0,
    layout: 'hub',
    hub: 'Zn'
  }),
  molecule('Na2SO4', '硫酸钠', 'Sodium sulfate', 'Na2SO4', 'Na₂SO₄', { Na: 2, S: 1, O: 4 }, {
    structure: '由 Na⁺ 与 SO₄²⁻ 构成的离子化合物。',
    properties: ['白色晶体，易溶于水', '水溶液呈中性', '可用于造纸、玻璃工业'],
    summary: '硫酸与氢氧化钠中和生成的盐。',
    accent: '#c4b5fd',
    stage: 5,
    state: 'solid',
    conductivity: 0,
    layout: 'hub',
    hub: 'S'
  }),
  molecule('CsOH', '氢氧化铯', 'Caesium hydroxide', 'CsOH', 'CsOH', { Cs: 1, O: 1, H: 1 }, {
    structure: '离子化合物，由 Cs⁺ 与 OH⁻ 构成，是最强的碱之一。',
    properties: ['白色固体，极易吸湿', '强碱，腐蚀性极强', '铯与水反应的产物之一'],
    summary: '铯与水剧烈反应生成的强碱。',
    accent: '#d8b4fe',
    stage: 5,
    state: 'solid',
    conductivity: 0.7,
    acidBase: 'base',
    layout: 'linear',
    hub: 'O',
    tags: ['base', 'conductor']
  }),

  // ------------------------------------------------------------------ 催化剂
  define({
    id: 'Fe',
    nameZh: '铁催化剂',
    nameEn: 'Iron catalyst',
    formula: 'Fe',
    displayFormula: 'Fe',
    composition: { Fe: 1 },
    charge: 0,
    category: 'catalyst',
    structure: '合成氨工业中以铁为主体（α-Fe）的多组分催化剂；本作以 Fe 作为铁基催化剂的游戏化表示。',
    properties: ['合成氨工业常用的铁基催化剂', '降低反应活化能，反应前后不被净消耗', '放在反应物附近即可提供催化条件'],
    summary: '合成氨所需的铁基催化剂；放在棋盘上相邻位置即可生效，不会被反应消耗。',
    accent: '#fbbf24',
    matchable: false,
    conductivity: 0.8,
    acidBase: 'metal',
    state: 'solid',
    stage: 4,
    tags: ['catalyst', 'conductor'],
    visual: { layout: 'icon', icon: 'catalyst' }
  }),

  // ------------------------------------------------------------------ 特殊道具
  prop('igniter', '点火器', 'Igniter', 'Ignite', '#fb923c', 'flame', {
    summary: '一次性道具：放在可燃反应物相邻格，为反应提供「点燃」条件。',
    structure: '游戏化点火源，不模拟真实点火装置。提供一次点火条件后被消耗。',
    properties: ['不能参与三消', '与其相邻的物质发生需要「点燃」的反应时自动消耗', '高温（≥120 °C）或关卡环境也可代替点燃'],
    stage: 3,
    tags: ['prop']
  }),
  prop('heatpack', '高温包', 'Heat pack', '高温', '#ef4444', 'heat', {
    summary: '一次性道具：放在反应物相邻格，提供「加热 / 高温」条件并在反应时额外升温。',
    structure: '游戏化的局部热源。为相邻反应提供「加热」与「高温」条件，触发后消耗。',
    properties: ['不能参与三消', '可为相邻反应提供 加热 / 高温 条件', '触发反应时消耗，并额外升高局部温度'],
    stage: 4,
    tags: ['prop']
  }),
  prop('coldpack', '低温包', 'Cold pack', '低温', '#38bdf8', 'cold', {
    summary: '一次性道具：当相邻格子温度过高（≥120 °C）时自动消耗，大幅吸热降温。',
    structure: '游戏化的局部冷源。用于抑制过热、控制爆炸连锁，消耗时降低周围温度。',
    properties: ['不能参与三消', '相邻温度 ≥120 °C 时自动触发', '触发后使周围 2 格范围大幅降温'],
    stage: 4,
    tags: ['prop']
  }),
  prop('chargeseed', '电荷释放器', 'Charge seed', 'e⁻', '#fde047', 'charge', {
    summary: '一次性道具：与导体相邻时自动释放电荷，使相邻导体带电。',
    structure: '游戏化的电子注入装置。相邻存在导体（金属、酸、碱溶液等）时消耗并注入电荷。',
    properties: ['不能参与三消', '相邻导体时自动消耗，使相邻导体带电', '两个及以上相邻带电导体可形成电链放电'],
    stage: 4,
    tags: ['prop']
  }),
  prop('fission', '裂变核心', 'Fission core', '裂变', '#f97316', 'fission', {
    summary: '稀有核反应道具（抽象）：被爆炸冲击或电链触及时发生大范围裂变冲击。',
    structure: '教学抽象化的核裂变游戏道具，不涉及任何现实核材料参数或实现方法。',
    properties: ['不能参与三消', '被爆炸冲击或电链触及时触发大范围冲击并释放大量热量', '游戏化抽象效果，仅用于关卡玩法'],
    stage: 5,
    tags: ['prop', 'nuclear', 'rare']
  }),
  prop('fusion', '聚变核心', 'Fusion core', '聚变', '#67e8f9', 'fusion', {
    summary: '稀有核反应道具（抽象）：当所在位置温度达到 350 °C 时触发全屏级聚变冲击。',
    structure: '教学抽象化的核聚变游戏道具，不涉及任何现实核材料参数或实现方法。',
    properties: ['不能参与三消', '所在格温度 ≥350 °C 时触发超大范围冲击', '通常由剧烈放热反应或裂变冲击点燃'],
    stage: 5,
    tags: ['prop', 'nuclear', 'rare']
  })
];

export const SUBSTANCE_MAP: Record<string, Substance> = Object.fromEntries(
  SUBSTANCES.map((item) => [item.id, item])
);

/** 默认解锁的图鉴条目（棋盘上的 6 种基础元素） */
export const DEFAULT_UNLOCKED_CODEX: string[] = ['H', 'O', 'C', 'N', 'Na', 'Cl'];
