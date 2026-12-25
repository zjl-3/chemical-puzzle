/** 模态框内容构建（纯 HTML 模板；交互回调由 App 绑定 data-modal-action）。 */
import type { GameController } from '../core/game/GameController';
import { CONDITION_ORDER, REACTION_CONDITIONS } from '../core/chemistry/types';
import { ELEMENT_VISUALS } from '../data/elements';
import { SUBSTANCES } from '../data/substances';
import type { App } from './App';
import {
  CATEGORY_NAME,
  CATEGORY_NAME_EN,
  conditionChips,
  describeFeasibility,
  energyLabel,
  escapeHtml,
  icon,
  triggerLabel
} from './format';

function starRow(stars: number, big = false): string {
  let html = `<div class="stars ${big ? 'stars-big' : ''}" aria-label="${stars} 星">`;
  for (let i = 1; i <= 3; i += 1) {
    html += `<span class="star ${i <= stars ? 'filled' : ''}" style="--d:${(i - 1) * 0.14}s">${icon(i <= stars ? 'star' : 'starOutline', big ? 46 : 16)}</span>`;
  }
  html += '</div>';
  return html;
}

export function starsInline(stars: number): string {
  let html = '<span class="stars-inline" aria-label="' + stars + ' 星">';
  for (let i = 1; i <= 3; i += 1) html += `<span class="star ${i <= stars ? 'filled' : ''}">${icon(i <= stars ? 'star' : 'starOutline', 15)}</span>`;
  html += '</span>';
  return html;
}

export function pauseModalHtml(app: App, controller: GameController): string {
  const level = controller.level;
  const engine = app.engine;
  const goals = controller.getGoalProgress();
  const extra = controller.getExtraProgress();
  const elements = level.elements
    .map((el) => {
      const v = ELEMENT_VISUALS[el];
      return `<span class="el-chip" style="--c:${v.color}"><b>${v.symbol}</b>${v.nameZh}</span>`;
    })
    .join('');
  const reactions = level.allowedReactions.length
    ? level.allowedReactions
        .map((rid) => {
          const r = engine.getReaction(rid)!;
          return `<span class="eq-chip">${escapeHtml(r.equation)}</span>`;
        })
        .join('')
    : '<span class="muted">本关暂无可用反应</span>';
  const env = level.ambientConditions.length ? conditionChips(level.ambientConditions) : '<span class="muted">无</span>';

  return `
    <div class="modal-head">
      <span class="eyebrow">PAUSED · LV.${level.id}</span>
      <h2>实验暂停</h2>
      <p class="modal-sub">${escapeHtml(level.name)} — ${escapeHtml(level.tag)}</p>
    </div>
    <div class="pause-info">
      <div class="info-block">
        <h4>本关目标</h4>
        ${goals
          .map(
            (g) =>
              `<div class="goal-row ${g.done ? 'done' : ''}"><span class="goal-check">${icon(g.done ? 'check' : 'chevronRight', 14)}</span><span class="goal-label">${escapeHtml(g.label)}</span><span class="goal-count">${g.current}/${g.target}</span></div>`
          )
          .join('')}
        <div class="goal-row extra ${extra.done ? 'done' : ''}"><span class="goal-check">${icon('spark', 13)}</span><span class="goal-label">额外：${escapeHtml(level.extraChallenge.description)}</span><span class="goal-count">${extra.current}/${extra.target}</span></div>
      </div>
      <div class="info-block">
        <h4>关卡情报</h4>
        <p class="level-brief">${escapeHtml(level.brief)}</p>
        <dl class="info-dl">
          <dt>棋盘规则</dt><dd>${escapeHtml(level.boardRule)}</dd>
          <dt>可用元素</dt><dd class="chip-row">${elements}</dd>
          <dt>可用反应</dt><dd class="chip-row">${reactions}</dd>
          <dt>环境条件</dt><dd class="chip-row">${env}</dd>
          <dt>三星条件</dt><dd>完成主目标；通关时剩余步数 ≥ ${level.twoStarMovesLeft}；完成额外挑战</dd>
          <dt>实验提示</dt><dd>${escapeHtml(level.tip)}</dd>
        </dl>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" data-modal-action="resume">${icon('play', 18)} 继续实验</button>
      <button class="btn" data-modal-action="restart">${icon('replay', 18)} 重新开始本关</button>
      <button class="btn" data-modal-action="levels">关卡列表</button>
      <button class="btn btn-ghost" data-modal-action="menu">主菜单</button>
    </div>`;
}

export function settingsModalHtml(app: App, confirmReset: boolean): string {
  const save = app.save;
  const cleared = Object.values(save.levels).filter((r) => r.cleared).length;
  const stars = Object.values(save.levels).reduce((sum, r) => sum + r.stars, 0);
  const sound = app.audio.isEnabled;
  return `
    <div class="modal-head">
      <span class="eyebrow">SETTINGS</span>
      <h2>游戏设置</h2>
    </div>
    <div class="setting-list">
      <div class="setting-row">
        <div class="setting-text">
          <b>音效</b>
          <p>元素交换、匹配消除、反应成功、连锁反应、新物质解锁、关卡完成等音效（实时合成，可单独关闭）。</p>
        </div>
        <button class="switch ${sound ? 'on' : ''}" role="switch" aria-checked="${sound}" aria-label="音效开关" data-modal-action="toggle-sound"><span></span></button>
      </div>
      <div class="setting-row">
        <div class="setting-text">
          <b>本地存档</b>
          <p>进度保存在浏览器 LocalStorage：已通关 ${cleared} / 10 关，累计 ${stars} / 30 星，图鉴 ${app.codexSet.size} / ${SUBSTANCES.length} 种物质。</p>
        </div>
        <span class="badge badge-ok">自动保存</span>
      </div>
    </div>
    <div class="modal-actions modal-actions-split">
      <button class="btn ${confirmReset ? 'btn-danger' : 'btn-danger-ghost'}" data-modal-action="reset">${confirmReset ? '再次点击确认重置' : '重置全部进度'}</button>
      <button class="btn btn-primary" data-modal-action="close">完成</button>
    </div>`;
}

export function substanceModalHtml(app: App, speciesId: string): string {
  const sub = app.engine.getSubstance(speciesId);
  if (!sub) return '<div class="modal-head"><h2>未找到物质</h2></div>';
  const unlocked = app.codexSet.has(speciesId);
  const elements = Object.entries(sub.composition)
    .map(([el, n]) => {
      const visual = ELEMENT_VISUALS[el];
      if (visual) {
        return `<span class="el-chip" style="--c:${visual.color}"><b>${visual.symbol}</b>${visual.nameZh} ×${n}</span>`;
      }
      return `<span class="el-chip"><b>${escapeHtml(el)}</b>×${n}</span>`;
    })
    .join('');
  const related = app.engine.getRelatedReactions(speciesId);
  const relatedHtml = related.length
    ? related
        .map(
          (r) => `
          <div class="related-reaction">
            <span class="related-eq">${escapeHtml(r.equation)}</span>
            <span class="related-name">${escapeHtml(r.nameZh)}</span>
            <span class="related-meta">${conditionChips(r.conditions)}${r.catalyst ? `<span class="chip chip-catalyst">${escapeHtml(app.engine.getSubstance(r.catalyst)?.displayFormula ?? r.catalyst)} 催化</span>` : ''}</span>
          </div>`
        )
        .join('')
    : '<p class="muted">暂未收录相关反应。</p>';

  return `
    <button class="modal-close icon-btn" data-modal-action="close" aria-label="关闭">${icon('close', 20)}</button>
    <div class="sub-head" style="--accent:${sub.accent}">
      <div class="sub-emblem">${escapeHtml(sub.displayFormula)}</div>
      <div class="sub-title">
        <span class="eyebrow">${CATEGORY_NAME_EN[sub.category].toUpperCase()}</span>
        <h2>${escapeHtml(sub.nameZh)}</h2>
        <p class="sub-en">${escapeHtml(sub.nameEn)}</p>
      </div>
    </div>
    <div class="sub-tags">
      <span class="chip chip-accent">${CATEGORY_NAME[sub.category]}</span>
      <span class="chip ${unlocked ? 'chip-ok' : 'chip-muted'}">${unlocked ? '已解锁' : '未解锁'}</span>
      ${sub.atomicNumber !== undefined ? `<span class="chip">原子序数 ${sub.atomicNumber}</span>` : ''}
    </div>
    <p class="sub-summary">${escapeHtml(sub.summary)}</p>
    <dl class="sub-facts">
      <div><dt>中文名称</dt><dd>${escapeHtml(sub.nameZh)}</dd></div>
      <div><dt>英文名称</dt><dd>${escapeHtml(sub.nameEn)}</dd></div>
      <div><dt>化学式</dt><dd class="mono">${escapeHtml(sub.formula)}</dd></div>
      <div><dt>摩尔质量</dt><dd>${sub.molarMass} g/mol</dd></div>
      <div><dt>物质类别</dt><dd>${CATEGORY_NAME[sub.category]}</dd></div>
      <div><dt>组成元素</dt><dd class="chip-row">${elements}</dd></div>
    </dl>
    <div class="sub-section">
      <h4>${icon('spark', 15)} 分子结构描述</h4>
      <p>${escapeHtml(sub.structure)}</p>
    </div>
    <div class="sub-section">
      <h4>${icon('flask', 15)} 基础性质</h4>
      <ul class="property-list">${sub.properties.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
    </div>
    <div class="sub-section">
      <h4>${icon('refresh', 15)} 相关反应</h4>
      <div class="related-list">${relatedHtml}</div>
    </div>`;
}

export interface ResultExtras {
  nextLevel: number | null;
  newlyUnlocked: string[];
  catalystUnlocked: string | null;
  isNewBest: boolean;
}

export function resultModalHtml(app: App, controller: GameController, extras: ResultExtras): string {
  const engine = app.engine;
  const level = controller.level;
  const cleared = controller.outcome === 'cleared';
  const goals = controller.getGoalProgress();
  const extra = controller.getExtraProgress();
  const status = controller.getStarStatus();

  if (!cleared) {
    const pending = goals
      .filter((g) => !g.done)
      .map(
        (g) =>
          `<div class="goal-row"><span class="goal-check">${icon('chevronRight', 14)}</span><span class="goal-label">${escapeHtml(g.label)}</span><span class="goal-count">${g.current}/${g.target}</span></div>`
      )
      .join('');
    return `
      <div class="modal-head result-head">
        <span class="eyebrow">EXPERIMENT INCOMPLETE · LV.${level.id}</span>
        <h2>实验未完成</h2>
        <p class="modal-sub">步数已用尽，以下目标尚未完成：</p>
      </div>
      <div class="result-goals">${pending || '<p class="muted">目标已完成？</p>'}</div>
      <div class="result-tip">${icon('info', 16)}<span>${escapeHtml(level.tip)}</span></div>
      <div class="modal-actions">
        <button class="btn btn-primary" data-modal-action="replay">${icon('replay', 18)} 再次挑战</button>
        <button class="btn" data-modal-action="levels">关卡列表</button>
      </div>`;
  }

  const scoreRows = `
    <div class="result-conditions">
      <div class="cond-row ${status.main ? 'done' : ''}"><span class="cond-icon">${icon(status.main ? 'check' : 'close', 16)}</span><span>完成全部实验目标</span></div>
      <div class="cond-row ${status.twoStar ? 'done' : ''}"><span class="cond-icon">${icon(status.twoStar ? 'check' : 'close', 16)}</span><span>通关时剩余步数 ≥ ${level.twoStarMovesLeft}（实际剩余 ${controller.movesLeft} 步）</span></div>
      <div class="cond-row ${status.extra ? 'done' : ''}"><span class="cond-icon">${icon(status.extra ? 'check' : 'close', 16)}</span><span>额外挑战：${escapeHtml(level.extraChallenge.description)}（${extra.current}/${extra.target}）</span></div>
    </div>`;

  const goalSummary = goals
    .map(
      (g) =>
        `<span class="goal-done-chip">${icon('check', 13)} ${escapeHtml(g.label)}</span>`
    )
    .join('');

  const unlockHtml = extras.newlyUnlocked.length
    ? `<div class="unlock-box">
        <span class="eyebrow">NEW CODEX ENTRIES</span>
        <div class="unlock-chips">${extras.newlyUnlocked
          .map((id) => {
            const sub = engine.getSubstance(id);
            return `<button class="unlock-chip" style="--accent:${sub?.accent ?? '#22d3ee'}" data-modal-action="open-codex" data-species="${id}"><b>${escapeHtml(sub?.displayFormula ?? id)}</b><span>${escapeHtml(sub?.nameZh ?? id)}</span></button>`;
          })
          .join('')}</div>
        ${extras.catalystUnlocked ? `<p class="unlock-note">${icon('flask', 14)} 解锁催化剂 ${escapeHtml(extras.catalystUnlocked)}：可在实验台的“条件控制区”启用，用于工业合成氨。</p>` : ''}
      </div>`
    : '';

  return `
    <div class="modal-head result-head">
      <span class="eyebrow">EXPERIMENT COMPLETE · LV.${level.id}</span>
      <h2>实验成功</h2>
      <p class="modal-sub">${escapeHtml(level.name)} — ${escapeHtml(level.tag)}</p>
      ${starRow(controller.stars, true)}
      ${extras.isNewBest ? '<span class="badge badge-accent">新的最高分</span>' : ''}
    </div>
    <div class="result-score">
      <span>本局得分</span>
      <b class="mono">${controller.score}</b>
      <span class="result-best">历史最佳 ${app.save.levels[String(level.id)]?.bestScore ?? controller.score}</span>
    </div>
    ${scoreRows}
    <div class="result-goals-done">${goalSummary}</div>
    ${unlockHtml}
    <div class="modal-actions">
      ${extras.nextLevel ? `<button class="btn btn-primary" data-modal-action="next">下一关 · Lv.${extras.nextLevel} ${icon('arrowRight', 18)}</button>` : ''}
      <button class="btn ${extras.nextLevel ? '' : 'btn-primary'}" data-modal-action="replay">${icon('replay', 18)} 重玩本关</button>
      <button class="btn" data-modal-action="levels">关卡列表</button>
    </div>`;
}

/** 某反应的条件/催化剂说明（图鉴“反应类型”卡片中使用） */
export function minimalFeasibilityHint(app: App, reactionId: string): string[] {
  const r = app.engine.getReaction(reactionId);
  if (!r) return [];
  const notes: string[] = [];
  if (r.conditions.length) notes.push(`条件：${r.conditions.map((c) => REACTION_CONDITIONS[c].nameZh).join(' + ')}`);
  if (r.catalyst) notes.push(`催化剂：${app.engine.getSubstance(r.catalyst)?.nameZh ?? r.catalyst}`);
  notes.push(energyLabel(r.energy));
  if (r.reversible) notes.push('可逆');
  return notes;
}

export { CONDITION_ORDER, describeFeasibility, triggerLabel };
