/** 主菜单 / 关卡选择 / 化学图鉴 三个页面（DOM 渲染 + 事件绑定）。 */
import type { App } from './App';
import { LEVELS, TOTAL_LEVELS } from '../data/levels';
import { SUBSTANCES } from '../data/substances';
import { clearedLevels, totalStars } from '../core/progress';
import { describeGoal } from '../core/goals';
import { starsInline } from './Modals';
import { CATEGORY_NAME, escapeHtml, icon } from './format';
import type { SpeciesCategory } from '../core/chemistry/types';

// ---------------------------------------------------------------------------
// 主菜单
// ---------------------------------------------------------------------------

function moleculeSvg(): string {
  const nodes: Array<{ x: number; y: number; label: string; color: string; r?: number }> = [
    { x: 160, y: 58, label: 'O', color: '#fb7185' },
    { x: 248, y: 108, label: 'H', color: '#38bdf8' },
    { x: 248, y: 208, label: 'C', color: '#9aa8bd' },
    { x: 160, y: 258, label: 'Na', color: '#fbbf24' },
    { x: 72, y: 208, label: 'Cl', color: '#34d399' },
    { x: 72, y: 108, label: 'N', color: '#818cf8' }
  ];
  const satellites: Array<{ x: number; y: number; label: string; color: string }> = [
    { x: 304, y: 74, label: 'H', color: '#38bdf8' },
    { x: 20, y: 74, label: 'H', color: '#38bdf8' },
    { x: 304, y: 242, label: 'O', color: '#fb7185' },
    { x: 20, y: 242, label: 'O', color: '#fb7185' }
  ];
  const lines = [
    [160, 58, 248, 108],
    [248, 108, 248, 208],
    [248, 208, 160, 258],
    [160, 258, 72, 208],
    [72, 208, 72, 108],
    [72, 108, 160, 58],
    [248, 108, 304, 74],
    [72, 108, 20, 74],
    [248, 208, 304, 242],
    [72, 208, 20, 242],
    [160, 58, 160, 18]
  ];
  return `
    <svg class="molecule-deco" viewBox="0 0 320 320" aria-hidden="true">
      <g class="mol-lines">
        ${lines.map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join('')}
      </g>
      <g class="mol-center">
        <text x="160" y="152" class="mol-formula">H₂O</text>
        <text x="160" y="180" class="mol-sub">AUTO · REACTION</text>
      </g>
      ${nodes
        .map(
          (n, i) =>
            `<g class="mol-node" style="--i:${i}"><circle cx="${n.x}" cy="${n.y}" r="25" stroke="${n.color}"/><text x="${n.x}" y="${n.y + 6}" fill="#f1f5f9">${n.label}</text></g>`
        )
        .join('')}
      ${satellites
        .map(
          (n, i) =>
            `<g class="mol-node mol-node-sm" style="--i:${i + 6}"><circle cx="${n.x}" cy="${n.y}" r="17" stroke="${n.color}"/><text x="${n.x}" y="${n.y + 5}" fill="#e2e8f0">${n.label}</text></g>`
        )
        .join('')}
    </svg>`;
}

export function renderMenu(app: App, root: HTMLElement): void {
  const cleared = clearedLevels(app.save, TOTAL_LEVELS);
  const stars = totalStars(app.save, TOTAL_LEVELS);
  const unlocked = app.codexSet.size;
  const continueLevel = Math.min(app.save.unlockedLevel, Math.max(1, app.save.lastLevel));
  const continueDef = LEVELS.find((l) => l.id === continueLevel) ?? LEVELS[0];

  root.innerHTML = `
    <div class="menu-scene">
      <div class="menu-glow menu-glow-a"></div>
      <div class="menu-glow menu-glow-b"></div>
      <div class="menu-grid-bg"></div>
      <div class="menu-molecule">${moleculeSvg()}</div>
      <main class="menu-wrap">
        <div class="menu-hero">
          <span class="eyebrow menu-eyebrow">${icon('flask', 14)} CHEMISTRY · REACTION LAB</span>
          <h1 class="menu-title">化学<span>消消乐</span></h1>
          <p class="menu-sub">消除元素 · 触发反应 · 合成物质</p>
          <p class="menu-desc">在 8×8 元素棋盘中收集原子资源，用真实的化学反应把它们变成新物质。从氢气燃烧到工业合成氨，完成十个实验关卡，点亮你的化学图鉴。</p>
        </div>
        <nav class="menu-actions" aria-label="主菜单">
          <button class="btn btn-primary btn-lg menu-btn menu-btn-main" data-menu="start">
            ${icon('play', 20)}<span>开始实验</span><small>Lv.${app.save.unlockedLevel} 已解锁</small>
          </button>
          <button class="btn btn-lg menu-btn" data-menu="continue">
            ${icon('arrowRight', 20)}<span>继续游戏</span><small>Lv.${continueDef.id} ${escapeHtml(continueDef.name)}</small>
          </button>
          <button class="btn btn-lg menu-btn" data-menu="codex">
            ${icon('book', 20)}<span>化学图鉴</span><small>${unlocked} / ${SUBSTANCES.length} 种物质</small>
          </button>
          <button class="btn btn-lg menu-btn" data-menu="settings">
            ${icon('settings', 20)}<span>游戏设置</span><small>音效${app.audio.isEnabled ? '开启' : '关闭'}</small>
          </button>
        </nav>
        <footer class="menu-stats">
          <div class="menu-stat"><b>${cleared}<span>/10</span></b><em>已通关卡</em></div>
          <div class="menu-stat"><b>${stars}<span>/30</span></b><em>累计星级</em></div>
          <div class="menu-stat"><b>${unlocked}<span>/${SUBSTANCES.length}</span></b><em>图鉴物质</em></div>
        </footer>
      </main>
    </div>`;

  root.querySelectorAll<HTMLElement>('[data-menu]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.audio.play('click');
      switch (btn.dataset.menu) {
        case 'start':
          app.showLevels();
          break;
        case 'continue':
          app.startLevel(continueLevel);
          break;
        case 'codex':
          app.showCodex();
          break;
        case 'settings':
          app.showSettingsModal();
          break;
        default:
          break;
      }
    });
  });
}

// ---------------------------------------------------------------------------
// 关卡选择
// ---------------------------------------------------------------------------

export function renderLevels(app: App, root: HTMLElement): void {
  const stars = totalStars(app.save, TOTAL_LEVELS);
  const cleared = clearedLevels(app.save, TOTAL_LEVELS);

  const cards = LEVELS.map((level) => {
    const unlocked = level.id <= app.save.unlockedLevel;
    const record = app.save.levels[String(level.id)];
    const isCleared = record?.cleared ?? false;
    const goalText = level.goals.map((g) => describeGoal(g, app.engine)).join(' · ');

    return `
      <button class="level-card ${unlocked ? '' : 'locked'} ${isCleared ? 'cleared' : ''}" data-level="${level.id}" style="--delay:${(level.id - 1) * 45}ms" ${unlocked ? '' : 'aria-disabled="true"'}>
        <div class="level-top">
          <span class="level-num">${String(level.id).padStart(2, '0')}</span>
          <span class="level-tag">${escapeHtml(level.tag)}</span>
          <span class="level-state">${unlocked ? (isCleared ? starsInline(record?.stars ?? 0) : icon('play', 15)) : icon('lock', 15)}</span>
        </div>
        <h3 class="level-name">${escapeHtml(level.name)}</h3>
        <p class="level-en">${escapeHtml(level.nameEn)}</p>
        <p class="level-goal-line">${icon('flask', 13)}<span>${escapeHtml(goalText)}</span></p>
        <div class="level-foot">
          <span>${level.moves} 步</span>
          <span>${level.elements.length} 种元素</span>
          <span>${isCleared && record ? `最佳 ${record.bestScore}` : unlocked ? '尚未通关' : `完成第 ${level.id - 1} 关解锁`}</span>
        </div>
      </button>`;
  }).join('');

  root.innerHTML = `
    <header class="topbar">
      <button class="icon-btn" data-nav="menu" aria-label="返回主菜单">${icon('arrowLeft', 20)}</button>
      <div class="topbar-title">
        <span class="eyebrow">EXPERIMENT DIRECTORY</span>
        <h2>选择实验关卡</h2>
      </div>
      <div class="topbar-meta">
        <span class="pill">${icon('star', 13)} ${stars} / 30</span>
        <span class="pill">通关 ${cleared} / ${TOTAL_LEVELS}</span>
      </div>
    </header>
    <main class="levels-wrap">
      <p class="levels-legend">
        <span>${icon('check', 13)} 通关</span>
        <span>${icon('star', 13)} 通关时剩余步数达标</span>
        <span>${icon('spark', 13)} 完成额外挑战</span>
        <span class="legend-note">达成全部三项即三星通关；每关目标都会在棋盘右侧实时显示。</span>
      </p>
      <div class="levels-grid">${cards}</div>
    </main>`;

  root.querySelector<HTMLElement>('[data-nav="menu"]')?.addEventListener('click', () => {
    app.audio.play('click');
    app.showMenu();
  });
  root.querySelectorAll<HTMLElement>('[data-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.level);
      if (id > app.save.unlockedLevel) {
        app.audio.play('invalid');
        app.toast(`完成第 ${id - 1} 关后解锁`);
        return;
      }
      app.audio.play('click');
      app.startLevel(id);
    });
  });
}

// ---------------------------------------------------------------------------
// 化学图鉴
// ---------------------------------------------------------------------------

type CodexTab = 'all' | SpeciesCategory | 'types';

const CATEGORY_TABS: Array<{ id: CodexTab; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'element', label: '元素' },
  { id: 'molecule', label: '简单分子' },
  { id: 'compound', label: '化合物' },
  { id: 'catalyst', label: '催化剂' },
  { id: 'types', label: '反应类型' }
];

function codexCardsHtml(app: App, tab: CodexTab): string {
  const list = tab === 'all' ? SUBSTANCES : SUBSTANCES.filter((s) => s.category === tab);
  if (!list.length) return '<p class="muted">该分类暂无物质。</p>';
  return `<div class="codex-grid">${list
    .map((s) => {
      const unlocked = app.codexSet.has(s.id);
      const relatedCount = app.engine.getRelatedReactions(s.id).length;
      return `
        <button class="codex-card ${unlocked ? '' : 'locked'}" data-codex-id="${s.id}" style="--accent:${unlocked ? s.accent : '#3b4a5f'}" aria-label="${unlocked ? `${escapeHtml(s.nameZh)} ${escapeHtml(s.displayFormula)}` : '未解锁物质'}">
          <div class="codex-emblem">${unlocked ? escapeHtml(s.displayFormula) : '?'}</div>
          <div class="codex-meta">
            <h3>${unlocked ? escapeHtml(s.nameZh) : '未解锁物质'}</h3>
            <p class="codex-en">${unlocked ? escapeHtml(s.nameEn) : '???'}</p>
            <div class="codex-tags">
              <span class="chip chip-xs">${CATEGORY_NAME[s.category]}</span>
              ${unlocked ? `<span class="codex-mass">${s.molarMass} g/mol</span>` : '<span class="codex-mass">合成后解锁</span>'}
            </div>
            ${unlocked ? `<p class="codex-related">${icon('flask', 12)} 相关反应 ${relatedCount} 条</p>` : `<p class="codex-summary-hint">${escapeHtml(s.category === 'element' ? '基础元素' : s.category === 'catalyst' ? '实验催化剂' : '等待第一次合成')}</p>`}
          </div>
          <span class="codex-arrow">${unlocked ? icon('chevronRight', 18) : icon('lock', 15)}</span>
        </button>`;
    })
    .join('')}</div>`;
}

function codexTypesHtml(app: App): string {
  return `<div class="types-grid">${app.engine.reactionTypes
    .map((t) => {
      const related = app.engine.reactions.filter((r) => r.reactionType.includes(t.id));
      return `
        <article class="type-card">
          <div class="type-head">
            <h3>${escapeHtml(t.nameZh)}</h3>
            <span class="eyebrow">${escapeHtml(t.nameEn).toUpperCase()}</span>
          </div>
          <p class="type-desc">${escapeHtml(t.description)}</p>
          <div class="type-related">
            <span class="type-related-label">收录反应</span>
            ${related.map((r) => `<span class="type-reaction" title="${escapeHtml(r.nameZh)}">${escapeHtml(r.equation)}</span>`).join('')}
          </div>
        </article>`;
    })
    .join('')}</div>`;
}

export function renderCodex(app: App, root: HTMLElement): void {
  let tab: CodexTab = 'all';

  const draw = () => {
    const unlocked = app.codexSet.size;
    const pct = Math.round((unlocked / SUBSTANCES.length) * 100);
    const tabsHtml = CATEGORY_TABS.map((t) => {
      let count = '';
      if (t.id !== 'all' && t.id !== 'types') {
        const all = SUBSTANCES.filter((s) => s.category === t.id);
        const have = all.filter((s) => app.codexSet.has(s.id)).length;
        count = `<span>${have}/${all.length}</span>`;
      }
      return `<button class="codex-tab ${tab === t.id ? 'active' : ''}" role="tab" aria-selected="${tab === t.id}" data-tab="${t.id}">${t.label}${count}</button>`;
    }).join('');

    root.innerHTML = `
      <header class="topbar">
        <button class="icon-btn" data-codex-back aria-label="返回主菜单">${icon('arrowLeft', 20)}</button>
        <div class="topbar-title">
          <span class="eyebrow">CODEX</span>
          <h2>化学图鉴</h2>
        </div>
        <div class="topbar-meta">
          <span class="pill">${icon('book', 13)} ${unlocked} / ${SUBSTANCES.length}</span>
        </div>
      </header>
      <main class="codex-wrap">
        <div class="codex-intro">
          <p>消除与合成过程中发现的物质都会收录于此。点击已解锁的卡片，查看摩尔质量、分子结构、基础性质与相关反应；未解锁的物质会在第一次合成后点亮。</p>
          <div class="codex-progress" aria-label="图鉴完成度 ${pct}%"><i style="width:${pct}%"></i></div>
        </div>
        <div class="codex-tabs" role="tablist">${tabsHtml}</div>
        <div class="codex-content">${tab === 'types' ? codexTypesHtml(app) : codexCardsHtml(app, tab)}</div>
      </main>`;

    root.querySelector<HTMLElement>('[data-codex-back]')?.addEventListener('click', () => {
      app.audio.play('click');
      app.showMenu();
    });
    root.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.audio.play('click');
        tab = btn.dataset.tab as CodexTab;
        draw();
      });
    });
    root.querySelectorAll<HTMLElement>('[data-codex-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.codexId ?? '';
        if (!app.codexSet.has(id)) {
          app.audio.play('invalid');
          app.toast('尚未解锁：先在棋盘与实验台中合成这种物质吧');
          return;
        }
        app.audio.play('click');
        app.openSubstanceModal(id);
      });
    });
  };

  draw();
}
