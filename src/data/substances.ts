import type { Substance } from '../core/chemistry/types';
import { molarMassOf } from './atomicMasses';
import { ELEMENT_VISUALS } from './elements';

type SubstanceSeed = Omit<Substance, 'molarMass'>;

function define(seed: SubstanceSeed): Substance {
  return { ...seed, molarMass: molarMassOf(seed.composition) };
}

function element(symbol: 'H' | 'O' | 'C' | 'N' | 'Na' | 'Cl', structure: string, properties: string[], summary: string): Substance {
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
    structure,
    properties,
    summary,
    atomicNumber: visual.atomicNumber,
    accent: visual.color
  });
}

/**
 * 物质图鉴独立数据（首版 16 种：6 种元素 + 4 种简单分子 + 5 种化合物 + 1 种催化剂）。
 * 摩尔质量由标准原子量程序化计算，避免手工抄写误差。
 */
export const SUBSTANCES: Substance[] = [
  element(
    'H',
    '单个氢原子（游戏中的“元素资源”态）。自然界中氢主要以双原子分子 H₂ 的形式存在。',
    ['原子序数 1，相对原子质量约 1.008', '常温常压下以 H₂ 气体形式存在', '是宇宙中丰度最高的元素'],
    '最轻的元素，也是宇宙中丰度最高的元素。'
  ),
  element(
    'O',
    '单个氧原子（游戏中的“元素资源”态）。自然界中氧主要以 O₂ 分子或化合物形式存在。',
    ['原子序数 8，相对原子质量约 16.00', '地壳中含量最高的元素', '电负性约 3.44，仅次于氟'],
    '地壳中含量最高的元素，支持呼吸与燃烧。'
  ),
  element(
    'C',
    '单个碳原子（游戏中的“元素资源”态）。碳原子能以多种方式成键，是有机物的骨架元素。',
    ['原子序数 6，相对原子质量约 12.01', '同素异形体包括金刚石、石墨、C₆₀ 等', '常温下化学性质稳定，高温下可被氧化'],
    '有机化合物的骨架元素，也是最重要的还原剂之一。'
  ),
  element(
    'N',
    '单个氮原子（游戏中的“元素资源”态）。氮分子 N₂ 中两个氮原子以三键结合。',
    ['原子序数 7，相对原子质量约 14.01', '空气中体积分数约 78% 的气体是 N₂', '是蛋白质与核酸的组成元素'],
    '空气的主要成分，氮肥与生命分子的关键元素。'
  ),
  element(
    'Na',
    '单个钠原子（游戏中的“元素资源”态）。钠原子最外层只有 1 个电子，容易失去形成 Na⁺。',
    ['原子序数 11，相对原子质量约 22.99', '活泼碱金属，遇水剧烈反应', '焰色反应呈黄色'],
    '活泼的碱金属元素，常以化合态存在于自然界。'
  ),
  element(
    'Cl',
    '单个氯原子（游戏中的“元素资源”态）。氯原子容易得到 1 个电子形成 Cl⁻。',
    ['原子序数 17，相对原子质量约 35.45', '常温下以黄绿色有毒气体 Cl₂ 存在', '是食盐 NaCl 的组成元素'],
    '活泼的非金属元素，常见于氯化物与氯气中。'
  ),
  define({
    id: 'H2',
    nameZh: '氢气',
    nameEn: 'Hydrogen gas',
    formula: 'H2',
    displayFormula: 'H₂',
    composition: { H: 2 },
    charge: 0,
    category: 'molecule',
    structure: '双原子分子，两个氢原子共用一对电子形成 H—H 单键（键长约 74 pm）。',
    properties: ['无色无味、密度最小的气体', '易燃，在空气中燃烧生成水', '燃烧产物只有水，被视为清洁能源'],
    summary: '最轻的气体，燃烧只生成水的清洁能源。',
    accent: '#38bdf8'
  }),
  define({
    id: 'O2',
    nameZh: '氧气',
    nameEn: 'Oxygen gas',
    formula: 'O2',
    displayFormula: 'O₂',
    composition: { O: 2 },
    charge: 0,
    category: 'molecule',
    structure: '双原子分子，两个氧原子以 O=O 双键结合（键能约 498 kJ/mol）。',
    properties: ['无色无味气体，约占空气体积的 21%', '具有氧化性，能支持燃烧', '是呼吸作用与燃烧不可缺少的物质'],
    summary: '支持燃烧与呼吸的气体，约占空气体积的 21%。',
    accent: '#fb7185'
  }),
  define({
    id: 'N2',
    nameZh: '氮气',
    nameEn: 'Nitrogen gas',
    formula: 'N2',
    displayFormula: 'N₂',
    composition: { N: 2 },
    charge: 0,
    category: 'molecule',
    structure: '双原子分子，两个氮原子以 N≡N 三键结合（键能约 946 kJ/mol），非常稳定。',
    properties: ['无色无味气体，约占空气体积的 78%', '常温下化学性质很稳定，可用作保护气', '是工业合成氨与制硝酸的原料'],
    summary: '化学性质稳定的双原子气体，合成氨的氮源。',
    accent: '#818cf8'
  }),
  define({
    id: 'Cl2',
    nameZh: '氯气',
    nameEn: 'Chlorine gas',
    formula: 'Cl2',
    displayFormula: 'Cl₂',
    composition: { Cl: 2 },
    charge: 0,
    category: 'molecule',
    structure: '双原子分子，两个氯原子以 Cl—Cl 单键结合（键长约 199 pm）。',
    properties: ['黄绿色、有刺激性气味的有毒气体', '密度比空气大', '氧化性强，能与多数金属反应'],
    summary: '黄绿色有毒气体，具有强氧化性。',
    accent: '#34d399'
  }),
  define({
    id: 'H2O',
    nameZh: '水',
    nameEn: 'Water',
    formula: 'H2O',
    displayFormula: 'H₂O',
    composition: { H: 2, O: 1 },
    charge: 0,
    category: 'compound',
    structure: 'V 形分子，O—H 键角约 104.5°，O—H 键为极性共价键，分子整体为极性分子。',
    properties: ['无色无味的液体，标准沸点 100 ℃、凝固点 0 ℃', '良好的溶剂，参与大量化学反应', '由氢、氧两种元素组成'],
    summary: '生命之源，最常见的溶剂与产物。',
    accent: '#22d3ee'
  }),
  define({
    id: 'CO2',
    nameZh: '二氧化碳',
    nameEn: 'Carbon dioxide',
    formula: 'CO2',
    displayFormula: 'CO₂',
    composition: { C: 1, O: 2 },
    charge: 0,
    category: 'compound',
    structure: '直线形分子 O=C=O，键角 180°，两个 C=O 键极性相互抵消，分子为非极性分子。',
    properties: ['无色无味气体，密度比空气大', '不能燃烧，也不支持燃烧', '能使澄清石灰水变浑浊', '溶于水后部分与水反应生成碳酸'],
    summary: '碳完全燃烧的产物，植物光合作用的原料。',
    accent: '#60a5fa'
  }),
  define({
    id: 'NaCl',
    nameZh: '氯化钠',
    nameEn: 'Sodium chloride',
    formula: 'NaCl',
    displayFormula: 'NaCl',
    composition: { Na: 1, Cl: 1 },
    charge: 0,
    category: 'compound',
    structure: '离子化合物，Na⁺ 与 Cl⁻ 通过离子键结合形成面心立方晶体，每个离子周围有 6 个带相反电荷的离子。',
    properties: ['白色晶体，熔点约 801 ℃', '易溶于水，水溶液能导电', '是食盐的主要成分，也是重要的化工原料'],
    summary: '食盐的主要成分，典型的离子化合物。',
    accent: '#c084fc'
  }),
  define({
    id: 'NH3',
    nameZh: '氨',
    nameEn: 'Ammonia',
    formula: 'NH3',
    displayFormula: 'NH₃',
    composition: { N: 1, H: 3 },
    charge: 0,
    category: 'compound',
    structure: '三角锥形分子，N—H 键角约 107°，氮原子上留有一对孤对电子，分子具有极性。',
    properties: ['无色、有刺激性气味的气体', '极易溶于水，水溶液呈碱性', '是氮肥工业与硝酸生产的重要原料'],
    summary: '合成氨的产物，氮肥工业的基础原料。',
    accent: '#f472b6'
  }),
  define({
    id: 'H2CO3',
    nameZh: '碳酸',
    nameEn: 'Carbonic acid',
    formula: 'H2CO3',
    displayFormula: 'H₂CO₃',
    composition: { H: 2, C: 1, O: 3 },
    charge: 0,
    category: 'compound',
    structure: '平面分子，碳原子为中心，含一个 C=O 双键与两个 O—H 单键；实际仅存在于水溶液中。',
    properties: ['纯物质极不稳定，仅存在于水溶液中', '二元弱酸，能使紫色石蕊溶液变红', '与 CO₂ 溶解建立平衡：CO₂ + H₂O ⇌ H₂CO₃'],
    summary: '二氧化碳溶于水后生成的弱酸，不稳定易分解。',
    accent: '#2dd4bf'
  }),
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
    properties: ['合成氨工业中常用的铁基催化剂', '参与反应历程、降低反应活化能，但不被净消耗', '在游戏中获得后可在实验台启用，不会被反应消耗'],
    summary: '合成氨所需的铁基催化剂（游戏化表示为 Fe）。',
    accent: '#fbbf24'
  })
];

export const SUBSTANCE_MAP: Record<string, Substance> = Object.fromEntries(
  SUBSTANCES.map((item) => [item.id, item])
);

/** 默认解锁的图鉴条目（棋盘上的 6 种基础元素） */
export const DEFAULT_UNLOCKED_CODEX: string[] = ['H', 'O', 'C', 'N', 'Na', 'Cl'];
