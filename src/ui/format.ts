/** 界面格式化与图标（纯展示辅助，不含游戏规则）。 */
import type { Feasibility } from '../core/chemistry/engine';
import type { ChemistryEngine } from '../core/chemistry/engine';
import { REACTION_CONDITIONS, type ConditionId, type SpeciesCategory } from '../core/chemistry/types';
import type { SoundName } from '../audio/AudioManager';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';

const ICONS: Record<string, string> = {
  play: `<path d="M8 5.2v13.6l11-6.8L8 5.2z" fill="currentColor"/>`,
  pause: `<rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor"/><rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor"/>`,
  arrowLeft: `<path d="M19 12H5M11 6l-6 6 6 6" ${STROKE}/>`,
  chevronRight: `<path d="M9 6l6 6-6 6" ${STROKE}/>`,
  flask: `<path d="M9 3h6M10 3v6.5L4.8 18.2A2 2 0 0 0 6.6 21h10.8a2 2 0 0 0 1.8-2.8L14 9.5V3M7.4 15h9.2" ${STROKE}/>`,
  book: `<path d="M4 19.5V5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 1 6.5 18H20" ${STROKE}/>`,
  lock: `<rect x="5" y="10.5" width="14" height="10" rx="2" ${STROKE}/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" ${STROKE}/>`,
  star: `<path d="M12 3.4l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7 6.7 19.6 7.8 13.7 3.5 9.6l5.9-.8L12 3.4z" fill="currentColor"/>`,
  starOutline: `<path d="M12 3.4l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7 6.7 19.6 7.8 13.7 3.5 9.6l5.9-.8L12 3.4z" ${STROKE}/>`,
  settings: `<path d="M4 7h10M18 7h2M4 17h2M10 17h10" ${STROKE}/><circle cx="16" cy="7" r="2.2" ${STROKE}/><circle cx="8" cy="17" r="2.2" ${STROKE}/>`,
  close: `<path d="M6 6l12 12M18 6L6 18" ${STROKE}/>`,
  refresh: `<path d="M20 11.5a8 8 0 1 0-2.3 5.6" ${STROKE}/><path d="M20 5.5v6h-6" ${STROKE}/>`,
  replay: `<path d="M4 12a8 8 0 1 1 2.4 5.7" ${STROKE}/><path d="M4 18.5v-6h6" ${STROKE}/>`,
  check: `<path d="M5 12.8l4.4 4.4L19 7.2" ${STROKE}/>`,
  volume: `<path d="M4 9.2v5.6h4l5 4V5.2l-5 4H4z" ${STROKE}/><path d="M16.4 8.6a4.8 4.8 0 0 1 0 6.8M18.9 6.1a8.3 8.3 0 0 1 0 11.8" ${STROKE}/>`,
  volumeOff: `<path d="M4 9.2v5.6h4l5 4V5.2l-5 4H4z" ${STROKE}/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" ${STROKE}/>`,
  info: `<circle cx="12" cy="12" r="9" ${STROKE}/><path d="M12 11v6M12 7.4v.2" ${STROKE}/>`,
  spark: `<path d="M12 2.5l1.9 6.1 6.1 1.9-6.1 1.9L12 18.5l-1.9-6.1L4 10.5l6.1-1.9L12 2.5z" fill="currentColor"/>`,
  arrowRight: `<path d="M5 12h14M13 6l6 6-6 6" ${STROKE}/>`
};

export function icon(name: keyof typeof ICONS | string, size = 20, className = ''): string {
  const inner = ICONS[name] ?? ICONS.info;
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inner}</svg>`;
}

export const CATEGORY_NAME: Record<SpeciesCategory, string> = {
  element: '元素',
  molecule: '简单分子',
  compound: '化合物',
  catalyst: '催化剂'
};

export const CATEGORY_NAME_EN: Record<SpeciesCategory, string> = {
  element: 'Element',
  molecule: 'Simple molecule',
  compound: 'Compound',
  catalyst: 'Catalyst'
};

export function conditionName(id: ConditionId): string {
  return REACTION_CONDITIONS[id]?.nameZh ?? id;
}

/** 反应条件徽章（带“游戏化抽象”提示的 title） */
export function conditionChips(ids: ConditionId[], extraClass = ''): string {
  if (!ids.length) return `<span class="chip chip-muted">无条件</span>`;
  return ids
    .map((id) => {
      const info = REACTION_CONDITIONS[id];
      return `<span class="chip ${extraClass}" title="${escapeHtml(info?.description ?? '')}">${escapeHtml(info?.nameZh ?? id)}</span>`;
    })
    .join('');
}

export function triggerLabel(trigger: 'auto' | 'lab'): string {
  return trigger === 'auto' ? '棋盘自动 / 实验台' : '仅实验台';
}

export function energyLabel(energy: 'exothermic' | 'endothermic'): string {
  return energy === 'exothermic' ? '放热反应' : '吸热反应';
}

/** 把可行性判定结果转为面向玩家的原因列表 */
export function describeFeasibility(feas: Feasibility, engine: ChemistryEngine): string[] {
  const reasons: string[] = [];
  if (feas.unknownReaction) return ['未知的反应'];
  if (feas.invalidData) reasons.push('反应数据校验未通过，已被引擎拦截');
  if (feas.notAllowed) reasons.push('本关尚未开放该反应');
  for (const m of feas.missing) {
    const sub = engine.getSubstance(m.species);
    const name = sub ? `${sub.nameZh} ${sub.displayFormula}` : m.species;
    reasons.push(`缺少反应物：${name}（需要 ${m.need}，已有 ${m.have}）`);
  }
  for (const cond of feas.missingConditions) {
    let text = `未满足条件：${conditionName(cond)}`;
    if (cond === 'excessO2') text += '（反应容器中至少需要 2 个 O₂，即 4 个 O 原子）';
    reasons.push(text);
  }
  if (feas.missingCatalyst) {
    const cat = engine.getSubstance(feas.missingCatalyst);
    reasons.push(`缺少催化剂：${cat ? `${cat.nameZh} ${cat.displayFormula}` : feas.missingCatalyst}（需在条件区启用）`);
  }
  return reasons;
}

/** 音效名到界面提示（设置面板用） */
export const SOUND_LABELS: Array<{ name: SoundName; label: string }> = [
  { name: 'swap', label: '元素交换' },
  { name: 'match', label: '匹配成功' },
  { name: 'clear', label: '元素消除' },
  { name: 'reaction', label: '反应成功' },
  { name: 'chain', label: '连锁反应' },
  { name: 'unlock', label: '新物质解锁' },
  { name: 'levelComplete', label: '关卡完成' }
];
