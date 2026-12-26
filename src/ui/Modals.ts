/** 模态框内容构建（纯 HTML 模板；交互回调由 App 绑定 data-modal-action）。 */
import type { GameController } from '../core/game/GameController';
import { REACTION_CONDITIONS, type AcidBase, type MatterState } from '../core/chemistry/types';
import { CONDUCTIVE_MIN } from '../core/chemistry/types';
import { SUBSTANCES, SUBSTANCE_MAP } from '../data/substances';
import { STAGES, TOTAL_LEVELS, type LevelDef } from '../data/levels';
import type { App } from './App';
import {
  CATEGORY_NAME,
  CATEGORY_NAME_EN,
  conditionChips,
  energyLabel,
  escapeHtml,
  icon,
  reactionKindLabel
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
  for (let i = 1; i <= 3; i += 1) {
    html += `<span class="star ${i <= stars ? 'filled' : ''}">${icon(i <= stars ? 'star' : 'starOutline', 15)}</span>`;
  }
  html += '</span>';
  return html;
}

const ACID_BASE_LABEL: Record<AcidBase, string> = {
  acid: '酸性',
  base: '碱性',
  neutral: '中性',
  metal: '金属单质',
  nonmetal: '非金属单质',
  special: '特殊道具'
};

const STATE_LABEL: Record<MatterState, string> = {
  solid: '固体',
  liquid: '液体 / 溶液',
  gas: '气体',
  abstract: '抽象道具'
};

function conductivityText(value: number): string {
  if (value <= 0) return '绝缘体（不导电）';
  if (value < CONDUCTIVE_MIN) return `弱导电 / 绝缘（${value.toFixed(2)}）`;
  if (value >= 0.8) return `良导体（${value.toFixed(2)}）`;
  return `导体（${value.toFixed(2)}）`;
}

export function pauseModalHtml(app: App, controller: GameController): string {
  const level = controller.level;
  const engine = app.engine;
  const goals = controller.getGoalProgress();
  const extra = controller.getExtraProgress();
  const poolSubs = [...new Set([...level.pool, ...Object.keys(level.seeds)])];
  const poolChips = poolSubs
    .map((id) => {
      const sub = SUBSTANCE_MAP[id];
      if (!sub) return '';
      return `<span class="el-chip" style="--c:${sub.accent}"><b>${escapeHtml(sub.displayFormula)}</b>${escapeHtml(sub.nameZh)}</span>`;
    })
    .join('');
  const reactions = level.allowedReactions.length
    ? level.allowedReactions
        .map((rid) => {
          const r = engine.getReaction(rid);
          return r ? `<span class="eq-chip">${escapeHtml(r.equation)}</span>` : '';
        })
        .join('')
    : '<span class="muted">本关无化学反应（以原子成键与分子消除为主）</span>';
  const env = level.ambientConditions.length
    ? conditionChips(level.ambientConditions)
    : '<span class="muted">无常驻环境条件</span>';

  return `
    <div class="modal-head">
      <span class="eyebrow">PAUSED · LV.${level.id} · STAGE ${level.stage}</span>
      <h2>游戏暂停</h2>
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
          <dt>棋盘物质</dt><dd class="chip-row">${poolChips}</dd>
          <dt>开放反应</dt><dd class="chip-row">${reactions}</dd>
          <dt>环境条件</dt><dd class="chip-row">${env}</dd>
          <dt>三星条件</dt><dd>完成主目标；通关时剩余步数 ≥ ${level.twoStarMovesLeft}；完成额外挑战</dd>
          <dt>操作提示</dt><dd>${escapeHtml(level.tip)}</dd>
        </dl>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" data-modal-action="resume">${icon('play', 18)} 继续游戏</button>
      <button class="btn" data-modal-action="restart">${icon('replay', 18)} 重新开始本关</button>
      <button class="btn" data-modal-action="levels">关卡列表</button>
      <button class="btn btn-ghost" data-modal-action="menu">主菜单</button>
    </div>`;
}

/** 关卡开场导览：首次进入某关时展示本关新机制、棋盘物质与操作说明 */
export function levelIntroModalHtml(app: App, level: LevelDef): string {
  const engine = app.engine;
  const stageMeta = STAGES[level.stage];
  const poolSubs = [...new Set([...level.pool, ...Object.keys(level.seeds)])]
    .map((id) => SUBSTANCE_MAP[id])
    .filter((s): s is NonNullable<typeof s> => !!s);
  const chips = poolSubs
    .map(
      (sub) =>
        `<span class="el-chip" style="--c:${sub.accent}"><b>${escapeHtml(sub.displayFormula)}</b>${escapeHtml(sub.nameZh)}</span>`
    )
    .join('');
  const reactions = level.allowedReactions
    .map((rid) => engine.getReaction(rid))
    .filter((r): r is NonNullable<typeof r> => !!r);
  const reactionLines = reactions.length
    ? reactions.map((r) => `<span class="eq-chip">${escapeHtml(r.equation)}</span>`).join('')
    : '<span class="muted">本关以原子成键与分子匹配消除为主</span>';

  return `
    <div class="modal-head intro-head">
      <span class="eyebrow">LEVEL BRIEFING · LV.${level.id} · STAGE ${level.stage}</span>
      <h2>${escapeHtml(level.name)}</h2>
      <p class="modal-sub">${escapeHtml(level.tag)} · ${escapeHtml(stageMeta?.name ?? '')}</p>
    </div>
    <p class="intro-brief">${escapeHtml(level.brief)}</p>
    <div class="intro-section">
      <h4>${icon('spark', 14)} 本关新内容</h4>
      <ul class="intro-unlocks">
        ${level.unlocks.map((u) => `<li>${escapeHtml(u)}</li>`).join('')}
      </ul>
    </div>
    <div class="intro-grid">
      <div class="intro-block">
        <h4>棋盘物质</h4>
        <div class="chip-row">${chips}</div>
      </div>
      <div class="intro-block">
        <h4>环境与开放反应</h4>
        <div class="chip-row">${level.ambientConditions.length ? conditionChips(level.ambientConditions) : '<span class="chip chip-muted">无常驻环境</span>'}</div>
        <div class="chip-row intro-reactions">${reactionLines}</div>
      </div>
    </div>
    <div class="result-tip intro-tip">${icon('info', 15)}<span>${escapeHtml(level.tip)}</span></div>
    <div class="intro-controls">
      <b>操作</b>
      <span>鼠标 / 触摸：点击两个相邻棋子，或按住棋子向相邻方向滑动。</span>
      <span>键盘：方向键移动光标，空格 / 回车选中；已选中时按方向键直接与相邻棋子交换，Esc 取消。</span>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary btn-lg" data-modal-action="intro-start">${icon('play', 18)} 开始实验</button>
      <span class="intro-foot">${level.moves} 步 · 三星目标：完成主目标 / 剩余步数 ≥ ${level.twoStarMovesLeft} / 额外挑战</span>
    </div>`;
}

export function settingsModalHtml(app: App, confirmReset: boolean): string {
  const save = app.save;
  const cleared = Object.values(save.levels).filter((r) => r.cleared).length;
  const stars = Object.values(save.levels).reduce((sum, r) => sum + r.stars, 0);
  const sound = app.audio.isEnabled;
  const fast = save.settings.animationSpeed === 'fast';
  const shake = save.settings.screenShake;
  const resume = save.resume;
  return `
    <div class="modal-head">
      <span class="eyebrow">SETTINGS</span>
      <h2>游戏设置</h2>
    </div>
    <div class="setting-list">
      <div class="setting-row">
        <div class="setting-text">
          <b>音效</b>
          <p>棋子交换、匹配消除、原子成键、化学反应、电链放电、核反应冲击、连锁反应、新物质解锁与通关音效（实时合成，可单独关闭）。</p>
        </div>
        <button class="switch ${sound ? 'on' : ''}" role="switch" aria-checked="${sound}" aria-label="音效开关" data-modal-action="toggle-sound"><span></span></button>
      </div>
      <div class="setting-row">
        <div class="setting-text">
          <b>动画速度</b>
          <p>当前：${fast ? '快速' : '标准'}。快速模式缩短连锁演出等待与粒子停留，长连锁更利落；标准模式保留完整节奏。</p>
        </div>
        <button class="btn btn-sm ${fast ? 'btn-accent' : ''}" data-modal-action="toggle-animation">${fast ? '切回标准' : '切换快速'}</button>
      </div>
      <div class="setting-row">
        <div class="setting-text">
          <b>镜头震动</b>
          <p>${shake ? '已开启' : '已关闭（减少眩晕）'}。爆炸、电链与核冲击时的镜头震动；关闭后仍保留闪光与粒子反馈。</p>
        </div>
        <button class="switch ${shake ? 'on' : ''}" role="switch" aria-checked="${shake}" aria-label="镜头震动开关" data-modal-action="toggle-shake"><span></span></button>
      </div>
      <div class="setting-row">
        <div class="setting-text">
          <b>本地存档</b>
          <p>进度保存在浏览器 LocalStorage：已通关 ${cleared} / ${TOTAL_LEVELS} 关，累计 ${stars} / ${TOTAL_LEVELS * 3} 星，图鉴 ${app.codexSet.size} / ${SUBSTANCES.length} 种物质。${resume ? `有一局进行中的 Lv.${resume.levelId}（剩余 ${resume.movesLeft} 步）已保存，可在主菜单「继续实验」恢复同一棋盘。` : '刷新页面后可继续上次关卡。'}</p>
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
    .map(([el, n]) => `<span class="el-chip"><b>${escapeHtml(el)}</b>×${n}</span>`)
    .join('');
  const related = app.engine.getRelatedReactions(speciesId);
  const relatedHtml = related.length
    ? related
        .map(
          (r) => `
          <div class="related-reaction">
            <span class="related-eq">${escapeHtml(r.equation)}</span>
            <span class="related-name">${escapeHtml(r.nameZh)}</span>
            <span class="related-meta">${conditionChips(r.conditions)}${
              r.catalyst ? `<span class="chip chip-catalyst">${escapeHtml(app.engine.getSubstance(r.catalyst)?.displayFormula ?? r.catalyst)} 催化</span>` : ''
            }<span class="chip chip-muted">${escapeHtml(reactionKindLabel(r.effect.kind))}</span></span>
          </div>`
        )
        .join('')
    : '<p class="muted">暂未收录相关反应。</p>';

  const bondHtml = sub.bond
    ? `<div class="sub-section"><h4>${icon('atom', 15)} 成键 / 匹配规则</h4><p>匹配时每 ${sub.bond.atomsPerProduct} 个 ${escapeHtml(sub.id)} 原子聚合生成 1 个 ${
        app.engine.getSubstance(sub.bond.product)?.nameZh ?? sub.bond.product
      }（${escapeHtml(app.engine.getSubstance(sub.bond.product)?.displayFormula ?? sub.bond.product)}），多余的原子留在棋盘上，原子守恒。</p></div>`
    : sub.matchEffect
    ? `<div class="sub-section"><h4>${icon('spark', 15)} 匹配效果</h4><p>匹配 3 个及以上时全部清除：${
        sub.matchEffect.heat ? `释放热量 +${sub.matchEffect.heat} °C；` : ''
      }${sub.matchEffect.charge ? `向相邻导体释放 ${sub.matchEffect.charge} 层电子；` : ''}不生成分子（该元素没有双原子分子）。</p></div>`
    : sub.category === 'special' || sub.category === 'catalyst'
    ? `<div class="sub-section"><h4>${icon('flask', 15)} 棋盘规则</h4><p>${escapeHtml(sub.summary)}</p></div>`
    : '';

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
      <span class="chip ${unlocked ? 'chip-ok' : 'chip-muted'}">${unlocked ? '已收录' : '未解锁'}</span>
      ${sub.atomicNumber !== undefined ? `<span class="chip">原子序数 ${sub.atomicNumber}</span>` : ''}
      ${sub.stage ? `<span class="chip">阶段 ${sub.stage}</span>` : ''}
    </div>
    <p class="sub-summary">${escapeHtml(sub.summary)}</p>
    <dl class="sub-facts">
      <div><dt>中文名称</dt><dd>${escapeHtml(sub.nameZh)}</dd></div>
      <div><dt>英文名称</dt><dd>${escapeHtml(sub.nameEn)}</dd></div>
      <div><dt>化学式</dt><dd class="mono">${escapeHtml(sub.formula || '—')}</dd></div>
      <div><dt>摩尔质量</dt><dd>${sub.molarMass > 0 ? `${sub.molarMass} g/mol` : '—'}</dd></div>
      <div><dt>物质类别</dt><dd>${CATEGORY_NAME[sub.category]}</dd></div>
      <div><dt>元素组成</dt><dd class="chip-row">${elements || '—'}</dd></div>
      <div><dt>导电性</dt><dd>${conductivityText(sub.conductivity)}</dd></div>
      <div><dt>酸碱性</dt><dd>${ACID_BASE_LABEL[sub.acidBase]}</dd></div>
      <div><dt>物质状态</dt><dd>${STATE_LABEL[sub.state]}</dd></div>
      <div><dt>可否三消</dt><dd>${sub.matchable ? '可以参与匹配' : '不可匹配（特殊棋子）'}</dd></div>
    </dl>
    <div class="sub-section">
      <h4>${icon('spark', 15)} 微观结构</h4>
      <p>${escapeHtml(sub.structure)}</p>
    </div>
    <div class="sub-section">
      <h4>${icon('flask', 15)} 基础性质</h4>
      <ul class="property-list">${sub.properties.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
    </div>
    ${bondHtml}
    <div class="sub-section">
      <h4>${icon('refresh', 15)} 相关反应</h4>
      <div class="related-list">${relatedHtml}</div>
    </div>`;
}

export function reactionsModalHtml(app: App, controller: GameController): string {
  const level = controller.level;
  const engine = app.engine;
  const reactions = level.allowedReactions
    .map((rid) => engine.getReaction(rid))
    .filter((r): r is NonNullable<typeof r> => !!r);
  const reactionHtml = reactions.length
    ? reactions
        .map(
          (r) => `
          <article class="reaction-card">
            <div class="reaction-head">
              <span class="reaction-eq">${escapeHtml(r.equation)}</span>
              <span class="reaction-name">${escapeHtml(r.nameZh)}</span>
            </div>
            <div class="reaction-meta">
              ${conditionChips(r.conditions)}
              ${r.catalyst ? `<span class="chip chip-catalyst">${escapeHtml(engine.getSubstance(r.catalyst)?.displayFormula ?? r.catalyst)} 催化</span>` : ''}
              <span class="chip chip-muted">${escapeHtml(energyLabel(r.energy))}</span>
              <span class="chip chip-muted">${escapeHtml(reactionKindLabel(r.effect.kind))}</span>
              <span class="chip chip-muted">优先级 ${r.priority}</span>
            </div>
            <p class="reaction-explain">${escapeHtml(r.explanation)}</p>
            ${r.abstraction ? `<p class="reaction-abstract">${icon('info', 13)} ${escapeHtml(r.abstraction)}</p>` : ''}
          </article>`
        )
        .join('')
    : '<p class="muted">本关没有开放化学反应，重点是原子成键与分子匹配消除。</p>';

  const bondEntries = [...new Set([...level.pool, ...Object.keys(level.seeds)])]
    .map((id) => SUBSTANCE_MAP[id])
    .filter((s) => s?.bond);
  const bondHtml = bondEntries.length
    ? bondEntries
        .map(
          (s) =>
            `<span class="chip chip-accent">${s.id} ×${s.bond!.atomsPerProduct} → ${escapeHtml(
              engine.getSubstance(s.bond!.product)?.displayFormula ?? s.bond!.product
            )}</span>`
        )
        .join('')
    : '<span class="muted">无成键规则</span>';

  return `
    <button class="modal-close icon-btn" data-modal-action="close" aria-label="关闭">${icon('close', 20)}</button>
    <div class="modal-head">
      <span class="eyebrow">REACTION MANUAL · LV.${level.id}</span>
      <h2>本关反应手册</h2>
      <p class="modal-sub">${escapeHtml(level.name)} — ${escapeHtml(level.tag)}</p>
    </div>
    <div class="manual-section">
      <h4>环境与机制</h4>
      <div class="reaction-meta">
        ${level.ambientConditions.length ? conditionChips(level.ambientConditions) : '<span class="chip chip-muted">无常驻环境条件</span>'}
      </div>
      <ul class="manual-rules">
        <li>相邻交换：必须形成三连，或让棋盘上出现/改变可触发的反应、电荷或道具效果，否则交换还原且不扣步数。</li>
        <li>成键：${bondHtml}</li>
        <li>温度：≥50 °C 视为「加热」，≥120 °C 视为「点燃」，≥250 °C 视为「高温」，≥350 °C 会点燃聚变核心。</li>
        <li>导电：导电性 ≥ ${CONDUCTIVE_MIN} 的棋子可带电（金属、酸、碱溶液等）；绝缘体会阻断电链。2 个及以上相邻带电导体连通即放电。</li>
        <li>道具：一次性道具放在反应物相邻格即可提供条件并被消耗；Fe 催化剂相邻生效且不消耗。</li>
        <li>核反应：裂变核心被爆炸冲击或电链触及时引爆；聚变核心需要所在格温度 ≥350 °C。</li>
      </ul>
    </div>
    <div class="manual-section">
      <h4>本关开放反应（${reactions.length} 条）</h4>
      <div class="reaction-list">${reactionHtml}</div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" data-modal-action="close">${icon('check', 18)} 明白了</button>
    </div>`;
}

export interface ResultExtras {
  nextLevel: number | null;
  newlyUnlocked: string[];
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
    .map((g) => `<span class="goal-done-chip">${icon('check', 13)} ${escapeHtml(g.label)}</span>`)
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
      </div>`
    : '';

  const ct = controller.counters;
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
    <div class="result-stats">
      <span>单步最高连锁 <b>${ct.bestChain}</b></span>
      <span>化学反应 <b>${ct.reactionsTotal}</b></span>
      <span>电链放电 <b>${ct.electricChains}</b></span>
      <span>核反应 <b>${ct.nuclear}</b></span>
    </div>
    ${unlockHtml}
    <div class="modal-actions">
      ${extras.nextLevel ? `<button class="btn btn-primary" data-modal-action="next">下一关 · Lv.${extras.nextLevel} ${icon('arrowRight', 18)}</button>` : ''}
      <button class="btn ${extras.nextLevel ? '' : 'btn-primary'}" data-modal-action="replay">${icon('replay', 18)} 重玩本关</button>
      <button class="btn" data-modal-action="levels">关卡列表</button>
    </div>`;
}

/** 条件 / 能量说明辅助（供图鉴或后续扩展使用） */
export function reactionConditionSummary(reactionId: string, app: App): string {
  const r = app.engine.getReaction(reactionId);
  if (!r) return '';
  const parts: string[] = [];
  if (r.conditions.length) parts.push(`条件：${r.conditions.map((c) => REACTION_CONDITIONS[c].nameZh).join(' + ')}`);
  if (r.catalyst) parts.push(`催化剂：${app.engine.getSubstance(r.catalyst)?.nameZh ?? r.catalyst}`);
  parts.push(energyLabel(r.energy));
  if (r.reversible) parts.push('可逆');
  return parts.join(' · ');
}
