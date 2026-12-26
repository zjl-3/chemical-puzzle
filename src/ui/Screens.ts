/** 主菜单 / 关卡选择 / 化学图鉴 三个页面（DOM 渲染 + 事件绑定）。 */
import type { App } from './App';
import { LEVELS, STAGES, TOTAL_LEVELS, stageLevels } from '../data/levels';
import { SUBSTANCES, SUBSTANCE_MAP } from '../data/substances';
import { clearedLevels, totalStars } from '../core/progress';
import { describeGoal } from '../core/goals';
import { starsInline } from './Modals';
import { CATEGORY_NAME, escapeHtml, icon } from './format';
import type { SpeciesCategory } from '../core/chemistry/types';

// ---------------------------------------------------------------------------
// 主菜单
// ---------------------------------------------------------------------------

function moleculeSvg(): string {
  const nodes: Array<{ x: number; y: number; label: string; color: string }> = [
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
        <text x="160" y="180" class="mol-sub">CHAIN REACTION</text>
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
  const resume = app.save.resume;
  const hasResume = !!resume && resume.levelId <= app.save.unlockedLevel && !!LEVELS.find((l) => l.id === resume.levelId);
  const continueLevel = hasResume
    ? resume!.levelId
    : Math.min(app.save.unlockedLevel, Math.max(1, app.save.lastLevel));
  const continueDef = LEVELS.find((l) => l.id === continueLevel) ?? LEVELS[0];

  root.innerHTML = `
    <div class="menu-scene">
      <div class="menu-glow menu-glow-a"></div>
      <div class="menu-glow menu-glow-b"></div>
      <div class="menu-grid-bg"></div>
      <div class="menu-molecule">${moleculeSvg()}</div>
      <main class="menu-wrap">
        <div class="menu-hero">
          <span class="eyebrow menu-eyebrow">${icon('atom', 15)} CHEMISTRY · CHAIN REACTION</span>
          <h1 class="menu-title">化学<span>消消乐</span></h1>
          <p class="menu-sub">消除原子 · 聚合分子 · 触发反应 · 连锁爆发</p>
          <p class="menu-desc">这不是套着化学皮肤的三消：原子、分子、酸碱、金属与电荷都直接作为棋盘实体存在。交换棋子让物质按真实化学计量发生反应，利用放热、爆炸、电链与核冲击，在同一个 8×8 棋盘上制造属于你的化学反应链。</p>
        </div>
        <nav class="menu-actions" aria-label="主菜单">
          <button class="btn btn-primary btn-lg menu-btn menu-btn-main" data-menu="start">
            ${icon('play', 20)}<span>开始实验</span><small>Lv.${app.save.unlockedLevel} 已解锁</small>
          </button>
          <button class="btn btn-lg menu-btn" data-menu="continue">
            ${icon('arrowRight', 20)}<span>${hasResume ? '继续实验' : '继续游戏'}</span><small>Lv.${continueDef.id} ${escapeHtml(continueDef.name)}${hasResume ? ` · 剩余 ${resume!.movesLeft} 步` : ''}</small>
          </button>
          <button class="btn btn-lg menu-btn" data-menu="codex">
            ${icon('book', 20)}<span>化学图鉴</span><small>${unlocked} / ${SUBSTANCES.length} 种物质</small>
          </button>
          <button class="btn btn-lg menu-btn" data-menu="settings">
            ${icon('settings', 20)}<span>游戏设置</span><small>音效${app.audio.isEnabled ? '开启' : '关闭'}</small>
          </button>
        </nav>
        <footer class="menu-stats">
          <div class="menu-stat"><b>${cleared}<span>/${TOTAL_LEVELS}</span></b><em>已通关卡</em></div>
          <div class="menu-stat"><b>${stars}<span>/${TOTAL_LEVELS * 3}</span></b><em>累计星级</em></div>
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
          app.continueGame();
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

  const sections = Object.keys(STAGES)
    .map(Number)
    .sort((a, b) => a - b)
    .map((stage) => {
      const meta = STAGES[stage];
      const levels = stageLevels(stage);
      const cards = levels
        .map((level) => {
          const unlocked = level.id <= app.save.unlockedLevel;
          const record = app.save.levels[String(level.id)];
          const isCleared = record?.cleared ?? false;
          const goalText = level.goals.map((g) => describeGoal(g, app.engine)).join(' · ');
          const matchableKinds = new Set(level.pool.filter((id) => SUBSTANCE_MAP[id]?.matchable));
          return `
            <button class="level-card ${unlocked ? '' : 'locked'} ${isCleared ? 'cleared' : ''}" data-level="${level.id}" style="--delay:${(level.id - 1) * 40}ms" ${unlocked ? '' : 'aria-disabled="true"'}>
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
                <span>${matchableKinds.size} 种可匹配物质</span>
                <span>${level.allowedReactions.length} 条反应</span>
                <span>${app.save.resume?.levelId === level.id && unlocked ? `进行中 · 剩余 ${app.save.resume.movesLeft} 步` : isCleared && record ? `最佳 ${record.bestScore}` : unlocked ? '尚未通关' : `完成第 ${level.id - 1} 关解锁`}</span>
              </div>
            </button>`;
        })
        .join('');
      return `
        <section class="stage-section">
          <div class="stage-head">
            <span class="stage-index">阶段 ${stage}</span>
            <h3>${escapeHtml(meta.name)}</h3>
            <span class="stage-en">${escapeHtml(meta.nameEn)}</span>
          </div>
          <div class="levels-grid">${cards}</div>
        </section>`;
    })
    .join('');

  root.innerHTML = `
    <header class="topbar">
      <button class="icon-btn" data-nav="menu" aria-label="返回主菜单">${icon('arrowLeft', 20)}</button>
      <div class="topbar-title">
        <span class="eyebrow">REACTION DIRECTORY</span>
        <h2>选择实验关卡</h2>
      </div>
      <div class="topbar-meta">
        <span class="pill">${icon('star', 13)} ${stars} / ${TOTAL_LEVELS * 3}</span>
        <span class="pill">通关 ${cleared} / ${TOTAL_LEVELS}</span>
      </div>
    </header>
    <main class="levels-wrap">
      <p class="levels-legend">
        <span>${icon('check', 13)} 通关</span>
        <span>${icon('star', 13)} 通关时剩余步数达标</span>
        <span>${icon('spark', 13)} 完成额外挑战</span>
        <span class="legend-note">五个阶段逐步解锁新物质与反应：原子成键 → 金属与盐 → 酸碱中和 → 电子转移与电链 → 铯与核反应。</span>
      </p>
      ${sections}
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
  { id: 'special', label: '特殊道具' },
  { id: 'types', label: '反应类型' }
];

function codexCardsHtml(app: App, tab: CodexTab): string {
  const list = tab === 'all' ? SUBSTANCES : SUBSTANCES.filter((s) => s.category === tab);
  if (!list.length) return '<p class="muted">该分类暂无物质。</p>';
  return `<div class="codex-grid">${list
    .map((s) => {
      const unlocked = app.codexSet.has(s.id);
      const relatedCount = app.engine.getRelatedReactions(s.id).length;
      const hint =
        s.category === 'element'
          ? s.bond
            ? `成键 → ${SUBSTANCE_MAP[s.bond.product]?.displayFormula ?? s.bond.product}`
            : '匹配释放能量 / 电荷'
          : s.category === 'special' || s.category === 'catalyst'
          ? '特殊规则道具'
          : s.matchable
          ? '可参与三消'
          : '不可匹配';
      const emblemClass = s.displayFormula.length > 4 ? 'codex-emblem codex-emblem-sm' : 'codex-emblem';
      return `
        <button class="codex-card ${unlocked ? '' : 'locked'}" data-codex-id="${s.id}" style="--accent:${unlocked ? s.accent : '#3b4a5f'}" aria-label="${unlocked ? `${escapeHtml(s.nameZh)} ${escapeHtml(s.displayFormula)}` : '未解锁物质'}">
          <div class="${emblemClass}">${unlocked ? escapeHtml(s.displayFormula) : '?'}</div>
          <div class="codex-meta">
            <h3>${unlocked ? escapeHtml(s.nameZh) : '未解锁物质'}</h3>
            <p class="codex-en">${unlocked ? escapeHtml(s.nameEn) : '???'}</p>
            <div class="codex-tags">
              <span class="chip chip-xs">${CATEGORY_NAME[s.category]}</span>
              ${unlocked && s.molarMass > 0 ? `<span class="codex-mass">${s.molarMass} g/mol</span>` : ''}
            </div>
            ${unlocked ? `<p class="codex-related">${icon('flask', 12)} ${relatedCount > 0 ? `相关反应 ${relatedCount} 条` : escapeHtml(hint)}</p>` : `<p class="codex-summary-hint">${s.category === 'element' ? '基础元素' : s.category === 'special' || s.category === 'catalyst' ? '在对应关卡中遇见后解锁' : '等待第一次合成'}</p>`}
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
            ${
              related.length
                ? related.map((r) => `<span class="type-reaction" title="${escapeHtml(r.nameZh)}">${escapeHtml(r.equation)}</span>`).join('')
                : '<span class="muted">本作未单独收录</span>'
            }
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
          <p>在棋盘上生成、反应或遇见过的物质都会收录于此。点击已解锁卡片可查看摩尔质量、微观结构、导电性、酸碱性、成键规则与相关反应；未解锁条目会在第一次合成或关卡中解锁。</p>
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
          app.toast('尚未解锁：先在对应关卡中合成或遇见这种物质吧');
          return;
        }
        app.audio.play('click');
        app.openSubstanceModal(id);
      });
    });
  };

  draw();
}
