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
    description: '放出热量的化学反应，ΔH < 0。燃烧、大多数化合反应都属于放热反应。'
  },
  {
    id: 'endothermic',
    nameZh: '吸热反应',
    nameEn: 'Endothermic reaction',
    description: '吸收热量的化学反应，ΔH > 0。需要持续提供能量才能进行。'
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
    description: '在同一条件下既能向正反应方向进行、又能向逆反应方向进行的反应，通常用 ⇌ 表示，最终建立化学平衡。'
  },
  {
    id: 'combustion',
    nameZh: '燃烧反应',
    nameEn: 'Combustion reaction',
    description: '可燃物与氧化剂发生的发光、发热的剧烈氧化反应。'
  }
];
