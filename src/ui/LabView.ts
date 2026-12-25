/** 独立实验台界面：物质仓库、反应物槽、条件控制、反应预览、执行与结果记录。 */
import type { App } from './App';
import type { GameController, LabRunResult } from '../core/game/GameController';
import type { LabCandidate } from '../core/chemistry/engine';
import {
  LAB_TOGGLE_CONDITIONS,
  REACTION_CONDITIONS,
  type ConditionId,
  type SpeciesCategory
} from '../core/chemistry/types';
import { SUBSTANCES } from '../data/substances';
import {
  CATEGORY_NAME,
  conditionChips,
  conditionName,
  describeFeasibility,
  energyLabel,
  escapeHtml,
  icon,
  triggerLabel
} from './format';

function labGoalRow(progress: { current: number; target: number; done: boolean; label: string }, extra: boolean): string {
  const pct = Math.round((Math.min(progress.current, progress.target) / progress.target) * 100);
  return `
    <div class="goal-row ${progress.done ? 'done' : ''} ${extra ? 'extra' : ''}">
      <span class="goal-check">${icon(progress.done ? 'check' : extra ? 'spark' : 'chevronRight', extra ? 13 : 14)}</span>
      <div class="goal-body">
        <span class="goal-label">${escapeHtml(progress.label)}</span>
        <div class="progress"><i style="width:${pct}%"></i></div>
      </div>
      <span class="goal-count">${progress.current}/${progress.target}</span>
    </div>`;
}

export class LabView {
  private readonly app: App;
  private readonly controller: GameController;
  private readonly root: HTMLElement;
  private readonly ac = new AbortController();

  private selection: Record<string, number> = {};
  private toggles = new Set<ConditionId>();
  private useCatalyst = false;
  private selectedId: string | null = null;
  private lastOutcome: LabRunResult | null = null;
  private lastNewUnlocks: string[] = [];
  private disposed = false;

  constructor(app: App, controller: GameController) {
    this.app = app;
    this.controller = controller;
    this.root = document.getElementById('screen-lab')!;
    this.mount();
  }

  private q<T extends HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`LabView 缺少元素: ${selector}`);
    return el;
  }

  private mount(): void {
    const level = this.controller.level;
    this.root.innerHTML = `
      <header class="lab-top">
        <button class="btn btn-ghost btn-sm" data-action="back">${icon('arrowLeft', 18)} 返回棋盘</button>
        <div class="lab-heading">
          <span class="eyebrow">REACTION BENCH</span>
          <h2>实验台</h2>
        </div>
        <div class="lab-pills">
          <span class="pill">Lv.${level.id} ${escapeHtml(level.name)}</span>
          <span class="pill">剩余步数 <b id="lab-pill-moves">${this.controller.movesLeft}</b></span>
          <span class="pill">分数 <b id="lab-pill-score">${this.controller.score}</b></span>
        </div>
      </header>
      <div class="lab-layout">
        <section class="panel lab-panel warehouse-panel">
          <div class="panel-head">
            <h3>物质仓库</h3>
            <span class="panel-sub">点击物质加入反应物槽</span>
          </div>
          <div id="lab-warehouse" class="warehouse"></div>
        </section>
        <section class="panel lab-panel bench-panel">
          <div class="bench-block">
            <div class="panel-head">
              <h3>反应物槽</h3>
              <button class="text-btn" data-action="clear-slot">清空</button>
            </div>
            <div id="lab-slots" class="reactor-slots"></div>
          </div>
          <div class="bench-block">
            <div class="panel-head">
              <h3>条件控制区</h3>
              <span class="panel-sub">点击切换实验条件</span>
            </div>
            <div id="lab-conditions" class="cond-grid"></div>
          </div>
          <div class="bench-block">
            <div class="panel-head">
              <h3>反应预览</h3>
              <span class="panel-sub">ChemistryEngine 实时校验</span>
            </div>
            <div id="lab-candidates" class="candidate-list"></div>
            <div id="lab-detail" class="candidate-detail"></div>
          </div>
          <div class="bench-run">
            <button id="lab-run" class="btn btn-primary btn-lg" data-action="run" disabled>${icon('flask', 18)} 开始反应</button>
            <span class="run-hint" id="lab-run-hint"></span>
          </div>
        </section>
        <section class="panel lab-panel log-panel">
          <div class="panel-head">
            <h3>实验结果</h3>
            <span class="panel-sub">生成结果 / 连锁反应</span>
          </div>
          <div id="lab-result" class="lab-result"></div>
          <div class="bench-block">
            <div class="panel-head">
              <h3>本关目标</h3>
            </div>
            <div id="lab-goals" class="goals-list"></div>
          </div>
          <p class="lab-engine-note">${icon('info', 14)} 反应经引擎校验：配平 / 原子守恒 / 电荷守恒 / 反应物数量 / 条件 / 催化剂 / 连锁终止。未成立的反应不会消耗任何物质。</p>
        </section>
      </div>`;

    this.root.addEventListener(
      'click',
      (event) => {
        const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
        if (!target || target.hasAttribute('disabled')) return;
        const action = target.dataset.action;
        switch (action) {
          case 'back':
            this.app.audio.play('click');
            this.app.closeLab();
            break;
          case 'add':
            if (target.dataset.id) this.addOne(target.dataset.id);
            break;
          case 'remove':
            if (target.dataset.id) this.removeOne(target.dataset.id);
            break;
          case 'clear-slot':
            if (Object.keys(this.selection).length) {
              this.selection = {};
              this.app.audio.play('click');
              this.afterChange();
            }
            break;
          case 'toggle-cond':
            if (target.dataset.cond) this.toggleCondition(target.dataset.cond as ConditionId);
            break;
          case 'toggle-catalyst':
            this.toggleCatalyst();
            break;
          case 'pick-reaction':
            if (target.dataset.id) {
              this.selectedId = target.dataset.id;
              this.app.audio.play('click');
              this.renderPreview();
            }
            break;
          case 'run':
            this.run();
            break;
          default:
            break;
        }
      },
      { signal: this.ac.signal }
    );

    this.afterChange();
  }

  // -------------------------------------------------------------------------
  // 状态计算
  // -------------------------------------------------------------------------

  private cleanSelection(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, qty] of Object.entries(this.selection)) {
      if (qty > 0) out[id] = qty;
    }
    return out;
  }

  private labContext(): { allowed: string[]; ambient: ConditionId[]; catalysts: Record<string, number> } {
    const catalysts: Record<string, number> = {};
    const fe = this.app.inventory.count('Fe');
    if (this.useCatalyst && fe > 0) catalysts.Fe = fe;
    return {
      allowed: [...this.controller.level.allowedReactions],
      ambient: Array.from(new Set<ConditionId>([...this.controller.level.ambientConditions, ...this.toggles])),
      catalysts
    };
  }

  private candidates(): LabCandidate[] {
    return this.app.engine.findLabCandidates(this.cleanSelection(), this.labContext());
  }

  // -------------------------------------------------------------------------
  // 操作
  // -------------------------------------------------------------------------

  private addOne(id: string): void {
    const owned = this.app.inventory.count(id);
    const current = this.selection[id] ?? 0;
    if (current >= owned) {
      const sub = this.app.engine.getSubstance(id);
      this.app.toast(`库存中已没有更多 ${sub?.displayFormula ?? id}`);
      return;
    }
    this.selection = { ...this.selection, [id]: current + 1 };
    this.app.audio.play('click');
    this.afterChange();
  }

  private removeOne(id: string): void {
    const current = this.selection[id] ?? 0;
    if (current <= 0) return;
    const next = { ...this.selection };
    if (current === 1) delete next[id];
    else next[id] = current - 1;
    this.selection = next;
    this.app.audio.play('click');
    this.afterChange();
  }

  private toggleCondition(cond: ConditionId): void {
    if (this.controller.level.ambientConditions.includes(cond)) return;
    if (this.toggles.has(cond)) this.toggles.delete(cond);
    else this.toggles.add(cond);
    this.app.audio.play('click');
    this.afterChange();
  }

  private toggleCatalyst(): void {
    if (this.app.inventory.count('Fe') < 1) return;
    this.useCatalyst = !this.useCatalyst;
    this.app.audio.play('click');
    this.afterChange();
  }

  private run(): void {
    if (this.controller.outcome !== 'playing') return;
    const id = this.selectedId;
    if (!id) return;
    const selection = this.cleanSelection();
    if (!Object.keys(selection).length) return;

    const result = this.controller.runLabReaction(id, selection, Array.from(this.toggles), this.useCatalyst);
    if (!result.ok) {
      this.lastOutcome = result;
      this.lastNewUnlocks = [];
      this.app.audio.play('invalid');
      this.afterChange();
      return;
    }

    // 反应成功：反应容器已清空，产物与剩余反应物已回到库存
    this.selection = {};
    this.selectedId = null;
    this.lastOutcome = result;
    const { newUnlocks } = this.app.onSessionReactions(result.events, result.chainBonus);
    this.lastNewUnlocks = newUnlocks;
    this.afterChange();
  }

  // -------------------------------------------------------------------------
  // 渲染
  // -------------------------------------------------------------------------

  private afterChange(): void {
    if (this.disposed) return;
    const cands = this.candidates();
    if (!this.selectedId || !cands.some((c) => c.reaction.id === this.selectedId)) {
      this.selectedId = (cands.find((c) => c.feasibility.ok) ?? cands[0])?.reaction.id ?? null;
    }
    const movesEl = this.root.querySelector('#lab-pill-moves');
    const scoreEl = this.root.querySelector('#lab-pill-score');
    if (movesEl) movesEl.textContent = String(this.controller.movesLeft);
    if (scoreEl) scoreEl.textContent = String(this.controller.score);
    this.renderWarehouse();
    this.renderSlots();
    this.renderConditions();
    this.renderPreview();
    this.renderResult();
    this.renderGoals();
  }

  private renderWarehouse(): void {
    const inv = this.app.inventory;
    const el = this.q('#lab-warehouse');
    const groups: SpeciesCategory[] = ['element', 'molecule', 'compound'];
    let html = '';
    for (const cat of groups) {
      const entries = inv.byCategory(cat);
      if (!entries.length) continue;
      html += `<div class="ware-group"><h4>${CATEGORY_NAME[cat]}</h4><div class="ware-items">`;
      for (const { substance, qty } of entries) {
        const inSlot = this.selection[substance.id] ?? 0;
        const maxed = inSlot >= qty;
        html += `
          <button class="ware-item ${inSlot > 0 ? 'selected' : ''}" style="--c:${substance.accent}" data-action="add" data-id="${substance.id}" ${maxed ? 'disabled' : ''} title="点击加入反应物槽">
            <span class="ware-formula">${escapeHtml(substance.displayFormula)}</span>
            <span class="ware-name">${escapeHtml(substance.nameZh)}</span>
            <span class="ware-qty">×${qty}${inSlot > 0 ? `<em>入槽 ${inSlot}</em>` : ''}</span>
          </button>`;
      }
      html += '</div></div>';
    }
    if (!html) {
      html = '<p class="ware-empty">仓库还是空的。返回棋盘消除元素棋子，收集到的原子会出现在这里。</p>';
    }
    const fe = inv.count('Fe');
    html += `<div class="ware-catalyst ${fe > 0 ? '' : 'missing'}">${icon('flask', 14)} ${
      fe > 0
        ? `催化剂：Fe 铁基催化剂 ×${fe} —— 在“条件控制区”启用，不会被反应消耗。`
        : '尚未获得铁催化剂 Fe：通关第 9 关后获得，第 10 关会自动配发。'
    }</div>`;
    el.innerHTML = html;
  }

  private renderSlots(): void {
    const el = this.q('#lab-slots');
    const items = SUBSTANCES.filter((s) => (this.selection[s.id] ?? 0) > 0);
    if (!items.length) {
      el.innerHTML = '<p class="slot-empty">反应物槽为空。点击左侧仓库中的物质加入；也可以参考右上角的关卡提示。</p>';
      return;
    }
    el.innerHTML = items
      .map((s) => {
        const qty = this.selection[s.id];
        const owned = this.app.inventory.count(s.id);
        return `
          <div class="slot-item" style="--c:${s.accent}">
            <div class="slot-main">
              <b class="slot-formula">${escapeHtml(s.displayFormula)}</b>
              <span class="slot-name">${escapeHtml(s.nameZh)}</span>
              <span class="slot-owned">库存 ${owned}</span>
            </div>
            <div class="qty-ctl">
              <button class="qty-btn" data-action="remove" data-id="${s.id}" aria-label="减少 ${escapeHtml(s.displayFormula)}">−</button>
              <span class="qty-num">${qty}</span>
              <button class="qty-btn" data-action="add" data-id="${s.id}" aria-label="增加 ${escapeHtml(s.displayFormula)}" ${qty >= owned ? 'disabled' : ''}>+</button>
            </div>
          </div>`;
      })
      .join('');
  }

  private renderConditions(): void {
    const el = this.q('#lab-conditions');
    const levelAmbient = this.controller.level.ambientConditions;
    let html = '';
    for (const cond of LAB_TOGGLE_CONDITIONS) {
      const info = REACTION_CONDITIONS[cond];
      const ambient = levelAmbient.includes(cond);
      const active = ambient || this.toggles.has(cond);
      html += `
        <button class="cond-btn ${active ? 'active' : ''}" data-action="toggle-cond" data-cond="${cond}" ${ambient ? 'disabled' : ''} aria-pressed="${active}" title="${escapeHtml(info.description)}">
          <span class="cond-dot"></span>
          <span class="cond-name">${escapeHtml(info.nameZh)}</span>
          ${ambient ? '<span class="cond-tag">环境</span>' : ''}
        </button>`;
    }
    const fe = this.app.inventory.count('Fe');
    const canCatalyst = fe > 0;
    const catalystOn = this.useCatalyst && canCatalyst;
    html += `
      <button class="cond-btn catalyst-btn ${catalystOn ? 'active' : ''}" data-action="toggle-catalyst" ${canCatalyst ? '' : 'disabled'} aria-pressed="${catalystOn}" title="铁基催化剂（Fe）：参与反应历程、降低活化能，但不被净消耗。工业合成氨必需。">
        <span class="cond-dot"></span>
        <span class="cond-name">铁基催化剂 Fe</span>
        <span class="cond-tag">${canCatalyst ? (catalystOn ? '已启用' : `拥有 ×${fe}`) : '未获得'}</span>
      </button>`;
    const ambientNote = levelAmbient.length
      ? `本关环境条件自动生效：${levelAmbient.map(conditionName).join('、')}`
      : '本关无默认环境条件，全部由你手动设置';
    html += `<p class="cond-note">${icon('info', 13)} ${ambientNote}。“充足氧气”不是开关：容器中 O₂ 达到 2 个时自动满足。</p>`;
    el.innerHTML = html;
  }

  private renderPreview(): void {
    const cands = this.candidates();
    const candsEl = this.q('#lab-candidates');
    const detailEl = this.q('#lab-detail');
    const runBtn = this.q<HTMLButtonElement>('#lab-run');
    const hint = this.q('#lab-run-hint');
    const selectionKeys = Object.keys(this.cleanSelection());

    if (!selectionKeys.length) {
      candsEl.innerHTML = '<p class="preview-empty">反应物槽为空：请先从物质仓库选择反应物。</p>';
      detailEl.innerHTML = '';
      runBtn.disabled = true;
      hint.textContent = '先选择反应物';
      return;
    }
    if (!cands.length) {
      candsEl.innerHTML = '<p class="preview-empty">当前选择的物质之间，在本关没有可用的反应。试着调整反应物，或查看本关目标需要的原料。</p>';
      detailEl.innerHTML = '';
      runBtn.disabled = true;
      hint.textContent = '没有候选反应';
      return;
    }

    const selected = cands.find((c) => c.reaction.id === this.selectedId) ?? null;
    candsEl.innerHTML = cands
      .map((c) => {
        const r = c.reaction;
        const isSel = r.id === this.selectedId;
        const catalyst = r.catalyst ? this.app.engine.getSubstance(r.catalyst) : null;
        return `
          <button class="candidate ${isSel ? 'selected' : ''} ${c.feasibility.ok ? 'feasible' : 'infeasible'}" data-action="pick-reaction" data-id="${r.id}" aria-pressed="${isSel}">
            <div class="cand-top">
              <span class="cand-eq">${escapeHtml(r.equation)}</span>
              <span class="cand-badge ${c.feasibility.ok ? 'ok' : 'bad'}">${c.feasibility.ok ? '可行' : '不可行'}</span>
            </div>
            <div class="cand-meta">
              <span class="cand-name">${escapeHtml(r.nameZh)}</span>
              ${conditionChips(r.conditions, 'chip-xs')}
              ${catalyst ? `<span class="chip chip-xs chip-catalyst">${escapeHtml(catalyst.displayFormula)} 催化</span>` : ''}
            </div>
          </button>`;
      })
      .join('');

    if (!selected) {
      detailEl.innerHTML = '';
      runBtn.disabled = true;
      hint.textContent = '请选择一个候选反应';
      return;
    }

    const r = selected.reaction;
    const feas = selected.feasibility;
    const reasons = describeFeasibility(feas, this.app.engine);
    const typeChips = r.reactionType
      .map((t) => `<span class="chip chip-xs chip-type">${escapeHtml(this.app.engine.getReactionType(t)?.nameZh ?? t)}</span>`)
      .join('');

    detailEl.innerHTML = `
      <div class="detail-equation">${escapeHtml(r.equation)}</div>
      <div class="detail-tags">
        ${typeChips}
        <span class="chip chip-xs ${r.energy === 'exothermic' ? 'chip-warm' : 'chip-cool'}">${energyLabel(r.energy)}</span>
        <span class="chip chip-xs">${r.reversible ? '可逆反应 ⇌' : '单向反应 →'}</span>
        <span class="chip chip-xs">${triggerLabel(r.trigger)}</span>
      </div>
      <div class="check-row ${feas.ok ? 'ok' : 'bad'}">
        ${icon(feas.ok ? 'check' : 'close', 15)}
        <span>${feas.ok ? '反应可行：配平、原子守恒与电荷守恒校验通过' : '暂不可行 —— 原因如下'}</span>
      </div>
      ${!feas.ok ? `<ul class="reason-list">${reasons.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
      <div class="detail-explain">
        <p>${escapeHtml(r.explanation)}</p>
        ${r.abstraction ? `<p class="abstraction-note"><b>游戏化抽象：</b>${escapeHtml(r.abstraction)}</p>` : ''}
      </div>`;

    const canRun = feas.ok && this.controller.outcome === 'playing';
    runBtn.disabled = !canRun;
    hint.textContent =
      this.controller.outcome !== 'playing'
        ? '本关实验已结束'
        : canRun
          ? '按化学计量系数执行 1 个计量单位'
          : '请先满足左侧列出的可行性条件';
  }

  private renderResult(): void {
    const el = this.q('#lab-result');
    const res = this.lastOutcome;
    if (!res) {
      el.innerHTML = '<p class="log-empty">还没有实验记录。选好反应物与条件后点击“开始反应”。</p>';
      return;
    }
    if (!res.ok) {
      const reasons = res.error ? [res.error] : describeFeasibility(res.feasibility, this.app.engine);
      el.innerHTML = `
        <div class="lab-result-card fail">
          <div class="lr-head">${icon('close', 16)} 反应未发生</div>
          <ul class="reason-list">${reasons.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
          <p class="lr-note">没有消耗任何反应物，库存保持不变。</p>
        </div>`;
      return;
    }
    const rows = res.events
      .map((ev) => {
        const r = this.app.engine.getReaction(ev.reactionId);
        const bulk = [...Object.entries(ev.consumed), ...Object.entries(ev.produced)]
          .map(([id, n]) => {
            const sub = this.app.engine.getSubstance(id);
            return `${sub?.displayFormula ?? id}×${n}`;
          })
          .join(' ');
        return `
          <div class="lr-event ${ev.chained ? 'chained' : ''}">
            <div class="lr-event-top">
              <span class="lr-round">${ev.round > 1 ? `连锁 ${ev.round}` : '反应'}</span>
              <span class="lr-eq">${escapeHtml(r?.equation ?? ev.reactionId)}</span>
              <span class="lr-score">+${r?.baseScore ?? 0}</span>
            </div>
            <div class="lr-event-sub">${escapeHtml(r?.nameZh ?? '')} · ${escapeHtml(bulk)}</div>
          </div>`;
      })
      .join('');
    const chainHtml =
      res.chainLinks > 0
        ? `<div class="lr-chain">${icon('spark', 14)} 连锁反应！共 ${res.events.length} 轮 · 额外得分 +${res.chainBonus}</div>`
        : '';
    const unlockHtml = this.lastNewUnlocks.length
      ? `<div class="lr-unlock">${icon('book', 14)} 图鉴新收录：${this.lastNewUnlocks
          .map((id) => {
            const s = this.app.engine.getSubstance(id);
            return `<span class="chip chip-xs chip-accent">${escapeHtml(s?.displayFormula ?? id)} ${escapeHtml(s?.nameZh ?? '')}</span>`;
          })
          .join('')}</div>`
      : '';
    el.innerHTML = `
      <div class="lab-result-card success">
        <div class="lr-head">${icon('check', 16)} 反应成功 <span class="lr-gain">+${res.scoreGained}</span></div>
        ${rows}
        ${chainHtml}
        ${unlockHtml}
        <p class="lr-note">反应物已按化学计量消耗；产物与剩余反应物已放回库存。</p>
      </div>`;
  }

  private renderGoals(): void {
    const el = this.q('#lab-goals');
    const goals = this.controller.getGoalProgress();
    const extra = this.controller.getExtraProgress();
    el.innerHTML =
      goals.map((g) => labGoalRow(g, false)).join('') +
      `<div class="goal-extra-title"><span>额外挑战</span><span class="extra-reward">${icon('star', 12)} 第三颗星</span></div>` +
      labGoalRow({ ...extra, label: this.controller.level.extraChallenge.description }, true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ac.abort();
    this.root.innerHTML = '';
  }
}
