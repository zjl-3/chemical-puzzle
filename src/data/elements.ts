/**
 * 棋盘元素（原子）的统一样式规范。
 * 颜色仅作辅助识别，元素符号始终显示，保证色觉差异用户也能分辨。
 */
export interface ElementVisual {
  symbol: string;
  nameZh: string;
  nameEn: string;
  atomicNumber: number;
  color: string;
}

export const ELEMENT_VISUALS: Record<string, ElementVisual> = {
  H: { symbol: 'H', nameZh: '氢', nameEn: 'Hydrogen', atomicNumber: 1, color: '#38bdf8' },
  O: { symbol: 'O', nameZh: '氧', nameEn: 'Oxygen', atomicNumber: 8, color: '#fb7185' },
  C: { symbol: 'C', nameZh: '碳', nameEn: 'Carbon', atomicNumber: 6, color: '#9aa8bd' },
  N: { symbol: 'N', nameZh: '氮', nameEn: 'Nitrogen', atomicNumber: 7, color: '#818cf8' },
  Na: { symbol: 'Na', nameZh: '钠', nameEn: 'Sodium', atomicNumber: 11, color: '#fbbf24' },
  Cl: { symbol: 'Cl', nameZh: '氯', nameEn: 'Chlorine', atomicNumber: 17, color: '#34d399' },
  Zn: { symbol: 'Zn', nameZh: '锌', nameEn: 'Zinc', atomicNumber: 30, color: '#a8b3c7' },
  Cs: { symbol: 'Cs', nameZh: '铯', nameEn: 'Caesium', atomicNumber: 55, color: '#c084fc' },
  S: { symbol: 'S', nameZh: '硫', nameEn: 'Sulfur', atomicNumber: 16, color: '#facc15' }
};

export const BOARD_ELEMENTS: string[] = ['H', 'O', 'C', 'N', 'Na', 'Cl', 'Zn', 'Cs'];

export function elementColor(symbol: string): string {
  return ELEMENT_VISUALS[symbol]?.color ?? '#22d3ee';
}
