import type { ReactionTypeInfo } from '../core/chemistry/types';

/** 图鉴「反应类型」独立数据 */
export const REACTION_TYPES: ReactionTypeInfo[] = [
  {
    id: 'redox',
    nameZh: '氧化还原反应',
    nameEn: 'Redox reaction',
    description: '反应前后元素化合价发生变化的反应。本质是电子转移：元素化合价升高被氧化，化合价降低被还原。'
  },
  {
    id: 'exothermic',
    nameZh: '放热反应',
    nameEn: 'Exothermic reaction',
    description: '放出热量的化学反应。燃烧、大多数化合反应与中和反应都属于放热反应，会让棋盘局部升温。'
  },
  {
    id: 'endothermic',
    nameZh: '吸热反应',
    nameEn: 'Endothermic reaction',
    description: '吸收热量的化学反应，需要能量才能进行，会让棋盘局部降温。'
  },
  {
    id: 'combination',
    nameZh: '化合反应',
    nameEn: 'Combination reaction',
    description: '由两种或两种以上物质生成一种新物质的反应，通式 A + B → AB。'
  },
  {
    id: 'reversible',
    nameZh: '可逆反应',
    nameEn: 'Reversible reaction',
    description: '在同一条件下既能向正反应方向进行、又能向逆反应方向进行的反应，用 ⇌ 表示。游戏中仅表现正反应方向。'
  },
  {
    id: 'combustion',
    nameZh: '燃烧反应',
    nameEn: 'Combustion reaction',
    description: '可燃物与氧化剂发生的发光、发热的剧烈氧化反应，需要点燃条件。'
  },
  {
    id: 'acidbase',
    nameZh: '酸碱反应',
    nameEn: 'Acid–base reaction',
    description: '酸与碱作用生成盐和水的反应。实质是 H⁺ 与 OH⁻ 结合成 H₂O，属于复分解反应。'
  },
  {
    id: 'neutralization',
    nameZh: '中和反应',
    nameEn: 'Neutralization',
    description: '酸与碱按化学计量比反应生成盐和水，同时放出热量。'
  },
  {
    id: 'disproportionation',
    nameZh: '歧化反应',
    nameEn: 'Disproportionation',
    description: '同一元素在反应中同时发生氧化和还原：一部分原子化合价升高，另一部分化合价降低。例如氯气与氢氧化钠反应生成氯化钠和次氯酸钠。'
  },
  {
    id: 'displacement',
    nameZh: '置换反应',
    nameEn: 'Displacement reaction',
    description: '一种单质与一种化合物反应生成另一种单质和另一种化合物，如活泼金属与酸反应放出氢气。'
  },
  {
    id: 'electrochemistry',
    nameZh: '电子转移与电化学',
    nameEn: 'Electron transfer',
    description: '氧化还原反应中电子定向转移，游戏中表现为向周围导体注入电荷并形成电链。'
  },
  {
    id: 'violent',
    nameZh: '剧烈放热反应',
    nameEn: 'Violent exothermic reaction',
    description: '短时间内放出大量热量的高危反应（如铯与水），游戏中作抽象化表现，伴有大范围冲击。'
  }
];
