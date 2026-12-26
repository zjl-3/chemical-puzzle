/** 游戏棋盘界面：DOM HUD（步数 / 分数 / 目标 / 环境 / 本关反应 / 记录 / 连锁统计）+ Phaser 棋盘挂载。 */
import Phaser from 'phaser';
import type { App } from './App';
import type { GameController, MoveResult } from '../core/game/GameController';
import type { GoalProgress } from '../core/goals';
import { REACTION_CONDITIONS } from '../core/chemistry/types';
import type { FrameAction } from '../core/effects';
import { BoardScene } from '../phaser/BoardScene';
import type { BoardBridge } from '../phaser/types';
import { escapeHtml, icon, conditionChips, reactionKindLabel } from './format';

interface FeedEntry {
  tag: string;
  title: string;
  detail: string;
  chained: boolean;
  score: number;
}

function goalRowHtml(progress: GoalProgress, extra: boolean): string {
  const clamped = Math.min(progress.current, progress.target);
  const pct = Math.round((clamped / progress.target) * 100);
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

export class GameView {
  readonly controller: GameController;
  private readonly app: App;
  private readonly root: HTMLElement;
  private readonly ac = new AbortController();
  private game: Phaser.Game | null = null;
  private boardScene: BoardScene | null = null;
  private busy = false;
  private overlaid = false;
  private disposed = false;
  private feed: FeedEntry[] = [];
  private noteTimer: number | null = null;
  private comboHideTimer: number | null = null;
  private resultBaseScore = 0;
  private resultAccumScore = 0;

  private movesEl: HTMLElement | null = null;
  private scoreEl: HTMLElement | null = null;
  private goalsEl: HTMLElement | null = null;
  private extraEl: HTMLElement | null = null;
  private feedEl: HTMLElement | null = null;
  private statsEl: HTMLElement | null = null;
  private noteEl: HTMLElement | null = null;
  private comboEl: HTMLElement | null = null;
  private envEl: HTMLElement | null = null;

  constructor(app: App, controller: GameController) {
    this.app = app;
    this.controller = controller;
    this.root = document.getElementById('screen-game')!;
    this.mount();
  }

  private reactionsGuideHtml(): string {
    const level = this.controller.level;
    if (!level.allowedReactions.length) {
      return `<p class="guide-empty">本关暂未开放化学反应：把相同原子连成三连，观察它们按成键规则聚合成分子，并让分子与分子、原子与原子留在棋盘上继续参与后续关卡。</p>`;
    }
    return level.allowedReactions
      .map((rid) => {
        const r = this.app.engine.getReaction(rid);
        if (!r) return '';
        const cat = r.catalyst ? this.app.engine.getSubstance(r.catalyst) : null;
        return `
          <div class="guide-item">
            <div class="guide-head">
              <span class="guide-eq">${escapeHtml(r.equation)}</span>
              <span class="guide-name">${escapeHtml(r.nameZh)}</span>
            </div>
            <div class="guide-meta">
              ${conditionChips(r.conditions)}
              ${cat ? `<span class="chip chip-catalyst">${escapeHtml(cat.displayFormula)} 催化（相邻不消耗）</span>` : ''}
              <span class="chip chip-muted">${escapeHtml(reactionKindLabel(r.effect.kind))}</span>
            </div>
          </div>`;
      })
      .join('');
  }

  private mount(): void {
    const level = this.controller.level;
    const engine = this.app.engine;

    this.root.innerHTML = `
      <header class="game-top">
        <button class="icon-btn" data-act="pause" aria-label="暂停游戏">${icon('pause', 22)}</button>
        <div class="game-title">
          <span class="lv-chip">Lv.${level.id}</span>
          <h2>${escapeHtml(level.name)}</h2>
          <span class="game-tag">${escapeHtml(level.tag)}</span>
        </div>
        <button class="btn btn-accent btn-sm lab-entry" data-act="reactions">${icon('atom', 18)}<span>本关反应</span></button>
      </header>
      <div class="game-layout">
        <div class="board-col">
          <div class="board-status">
            <div class="stat">
              <span class="stat-label">剩余步数</span>
              <b class="stat-value" id="hud-moves">${this.controller.movesLeft}</b>
            </div>
            <div class="stat">
              <span class="stat-label">分数</span>
              <b class="stat-value" id="hud-score">${this.controller.score}</b>
            </div>
            <div class="stat stat-env">
              <span class="stat-label">环境</span>
              <span class="env-chips" id="hud-env"></span>
            </div>
          </div>
          <div class="board-frame">
            <div id="phaser-root" class="phaser-root" aria-label="8×8 化学棋盘"></div>
            <div id="combo-display" class="combo-display" aria-live="polite"></div>
          </div>
          <div class="board-legend">
            <span class="legend-item"><i class="legend-dot legend-reaction"></i>可立即发生的反应（连线 + 角标）</span>
            <span class="legend-item"><i class="legend-dot legend-match"></i>选中后：可交换并可成键/消除</span>
            <span class="legend-item"><i class="legend-dot legend-heat"></i>局部高温 / 带电导体</span>
            <span class="legend-item legend-kbd">键盘：方向键移动光标 · 空格 / 回车选中 · 选中后方向键交换 · Esc 取消</span>
          </div>
          <p class="board-help" id="board-help">${escapeHtml(level.tip)}</p>
        </div>
        <aside class="side-col">
          <section class="panel goals-panel">
            <div class="panel-head">
              <h3>实验目标</h3>
              <span class="panel-sub">${escapeHtml(level.nameEn)}</span>
            </div>
            <div id="hud-goals" class="goals-list"></div>
            <div class="extra-wrap">
              <div class="goal-extra-title"><span>额外挑战</span><span class="extra-reward">${icon('star', 12)} 第三颗星</span></div>
              <div id="hud-extra"></div>
            </div>
            <div id="hud-stars" class="star-forecast"></div>
          </section>
          <section class="panel guide-panel">
            <div class="panel-head">
              <h3>本关反应</h3>
              <span class="panel-sub">数据驱动化学规则</span>
            </div>
            <div class="guide-list">${this.reactionsGuideHtml()}</div>
            <div class="guide-bond">
              <span class="guide-bond-title">元素成键规则</span>
              ${Object.values(engine.substances)
                .filter((s) => s.bond)
                .map((s) => `<span class="chip chip-accent">${s.id} → ${engine.getSubstance(s.bond!.product)?.displayFormula ?? s.bond!.product}</span>`)
                .join('')}
            </div>
          </section>
          <section class="panel stats-panel">
            <div class="panel-head">
              <h3>连锁统计</h3>
              <span class="panel-sub">本关实时</span>
            </div>
            <div id="hud-stats" class="stats-grid"></div>
          </section>
          <section class="panel feed-panel">
            <div class="panel-head">
              <h3>反应记录</h3>
              <span class="panel-sub">最近发生</span>
            </div>
            <div id="hud-feed" class="feed-list"></div>
          </section>
        </aside>
      </div>`;

    this.movesEl = this.root.querySelector('#hud-moves');
    this.scoreEl = this.root.querySelector('#hud-score');
    this.goalsEl = this.root.querySelector('#hud-goals');
    this.extraEl = this.root.querySelector('#hud-extra');
    this.feedEl = this.root.querySelector('#hud-feed');
    this.statsEl = this.root.querySelector('#hud-stats');
    this.noteEl = this.root.querySelector('#board-help');
    this.comboEl = this.root.querySelector('#combo-display');
    this.envEl = this.root.querySelector('#hud-env');

    this.root.addEventListener(
      'click',
      (event) => {
        const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-act]');
        if (!target) return;
        const act = target.dataset.act;
        if (act === 'pause') {
          this.app.audio.play('click');
          this.app.showPauseModal(this);
        } else if (act === 'reactions') {
          if (this.overlaid) return;
          if (this.busy) {
            this.app.toast('请等待当前连锁动画结束');
            return;
          }
          this.app.audio.play('click');
          this.app.showReactionsModal(this.controller);
        }
      },
      { signal: this.ac.signal }
    );

    this.refreshHud();
    this.mountPhaser();
  }

  private mountPhaser(): void {
    const parent = this.root.querySelector<HTMLElement>('#phaser-root');
    if (!parent) return;

    const bridge: BoardBridge = {
      getSnapshot: () => this.controller.getSnapshot(),
      getTemp: () => this.controller.env.snapshot(),
      trySwap: (a, b) => {
        const result = this.controller.trySwap(a, b);
        if (result.valid) {
          this.busy = true;
          this.resultBaseScore = this.controller.score - result.scoreGained;
          this.resultAccumScore = 0;
          if (this.movesEl) {
            this.movesEl.textContent = String(this.controller.movesLeft);
            this.movesEl.classList.toggle('low', this.controller.movesLeft <= 3);
          }
        }
        return result;
      },
      previewSwap: (a, b) => this.controller.previewSwap(a, b),
      getReactiveHints: () => this.controller.getReadyHints(),
      onFrameAction: (frameIndex, result) => this.handleFrameAction(frameIndex, result),
      onSwapResolved: (result) => this.handleResolved(result),
      onInvalidSwap: () => {
        this.app.audio.play('invalid');
        this.showNote('这一步既不能形成三连，也不会触发任何新反应，已还原（不消耗步数）。', true);
      },
      onTileSelected: () => {
        this.app.audio.play('select');
      },
      getPreferences: () => ({
        animSpeed: this.app.save.settings.animationSpeed === 'fast' ? 0.6 : 1,
        shake: this.app.save.settings.screenShake
      })
    };

    const boardScene = new BoardScene(bridge);
    this.boardScene = boardScene;
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: 720,
      height: 720,
      backgroundColor: '#081120',
      banner: false,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      },
      render: {
        antialias: true,
        roundPixels: false
      },
      audio: { noAudio: true },
      scene: [boardScene]
    });
  }

  private handleFrameAction(frameIndex: number, result: MoveResult): void {
    const action: FrameAction | undefined = result.frames[frameIndex]?.action;
    if (!action) return;
    if (action.kind === 'match') {
      this.resultAccumScore += action.score;
      if (this.scoreEl) this.scoreEl.textContent = String(this.resultBaseScore + this.resultAccumScore);
      this.app.audio.play(action.groups.some((g) => g.productSpecies) ? 'bond' : 'match');
    } else if (action.kind === 'reaction') {
      this.resultAccumScore += action.score;
      if (this.scoreEl) this.scoreEl.textContent = String(this.resultBaseScore + this.resultAccumScore);
      this.app.audio.play(action.chained ? 'chain' : 'reaction');
    } else if (action.kind === 'electric' || action.kind === 'nuclear') {
      this.resultAccumScore += action.score;
      if (this.scoreEl) this.scoreEl.textContent = String(this.resultBaseScore + this.resultAccumScore);
      this.app.audio.play(action.kind === 'electric' ? 'electric' : 'nuclear');
    } else if (action.kind === 'prop') {
      this.resultAccumScore += action.score;
      if (this.scoreEl) this.scoreEl.textContent = String(this.resultBaseScore + this.resultAccumScore);
      this.app.audio.play('select');
    }
  }

  /** 打开暂停等覆盖层时暂停棋盘场景与输入 */
  setOverlay(open: boolean): void {
    this.overlaid = open;
    try {
      this.boardScene?.setOverlayOpen(open);
    } catch {
      /* 场景尚未就绪时忽略 */
    }
  }

  lockBoard(): void {
    try {
      this.boardScene?.setOverlayOpen(true);
    } catch {
      /* ignore */
    }
  }

  private handleResolved(result: MoveResult): void {
    this.busy = false;
    if (result.reshuffled) this.app.toast('棋盘已无可触发的操作，已自动洗牌');

    for (const rec of result.reactionRecords) {
      this.feed.unshift({
        tag: rec.round > 1 ? `连锁 ${rec.round}` : '反应',
        title: rec.nameZh,
        detail: rec.equation,
        chained: rec.chained,
        score: rec.score
      });
    }
    if (result.stats.electricChains > 0) {
      this.feed.unshift({
        tag: '电链',
        title: '电荷传导放电',
        detail: `电链放电 ×${result.stats.electricChains} · 清除 ${result.stats.electricCleared} 个导体`,
        chained: result.stats.reactiveEvents > 1,
        score: 0
      });
    }
    if (result.stats.nuclearFission > 0 || result.stats.nuclearFusion > 0) {
      const label = [
        result.stats.nuclearFission ? `裂变 ×${result.stats.nuclearFission}` : '',
        result.stats.nuclearFusion ? `聚变 ×${result.stats.nuclearFusion}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
      this.feed.unshift({
        tag: '核反应',
        title: '抽象核反应冲击',
        detail: label,
        chained: true,
        score: 0
      });
    }
    this.feed = this.feed.slice(0, 10);

    this.refreshHud();
    this.showComboSummary(result);
    this.app.onMoveResolved(result, this.controller);
  }

  private showComboSummary(result: MoveResult): void {
    if (!this.comboEl) return;
    const stats = result.stats;
    const lines: string[] = [];
    if (stats.reactions > 0) lines.push(`<span class="combo-chip combo-reaction">REACTION ×${stats.reactions}</span>`);
    if (stats.electricChains > 0) lines.push(`<span class="combo-chip combo-electric">ELECTRIC ×${stats.electricChains}</span>`);
    if (stats.nuclearFission + stats.nuclearFusion > 0) {
      lines.push(`<span class="combo-chip combo-nuclear">NUCLEAR ×${stats.nuclearFission + stats.nuclearFusion}</span>`);
    }
    if (stats.maxChain > 1) lines.push(`<span class="combo-chip combo-chain">CHAIN ×${stats.maxChain}</span>`);
    if (stats.combos > 1) lines.push(`<span class="combo-chip combo-combo">COMBO ×${stats.combos}</span>`);
    if (stats.chainBonus > 0) lines.push(`<span class="combo-chip combo-bonus">连锁奖励 +${stats.chainBonus}</span>`);
    if (!lines.length) return;
    this.comboEl.innerHTML = lines.join('');
    this.comboEl.classList.add('show');
    if (this.comboHideTimer !== null) window.clearTimeout(this.comboHideTimer);
    this.comboHideTimer = window.setTimeout(() => {
      this.comboEl?.classList.remove('show');
    }, 2400);
  }

  private showNote(text: string, isError = false): void {
    if (!this.noteEl) return;
    this.noteEl.textContent = text;
    this.noteEl.classList.toggle('error', isError);
    if (this.noteTimer !== null) window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => {
      if (this.noteEl) {
        this.noteEl.textContent = this.controller.level.tip;
        this.noteEl.classList.remove('error');
      }
    }, 2600);
  }

  refreshHud(): void {
    const c = this.controller;
    if (this.movesEl) {
      this.movesEl.textContent = String(c.movesLeft);
      this.movesEl.classList.toggle('low', c.movesLeft <= 3);
    }
    if (this.scoreEl) this.scoreEl.textContent = String(c.score);

    if (this.envEl) {
      const chips: string[] = [];
      for (const cond of c.level.ambientConditions) {
        const info = REACTION_CONDITIONS[cond];
        chips.push(`<span class="chip chip-accent" title="${escapeHtml(info.description)}">${escapeHtml(info.nameZh)}</span>`);
      }
      if (!chips.length) chips.push('<span class="chip chip-muted">无常驻条件</span>');
      let maxTemp = 20;
      for (const row of c.env.temp) for (const t of row) maxTemp = Math.max(maxTemp, t);
      chips.push(
        `<span class="chip ${maxTemp >= 120 ? 'chip-hot' : 'chip-muted'}" title="棋盘局部最高温度（≥50 加热 / ≥250 高温 / ≥120 点燃 / ≥350 聚变）">最高 ${Math.round(maxTemp)}°C</span>`
      );
      this.envEl.innerHTML = chips.join('');
    }

    if (this.goalsEl) {
      this.goalsEl.innerHTML = c
        .getGoalProgress()
        .map((p) => goalRowHtml(p, false))
        .join('');
    }
    if (this.extraEl) {
      const extra = c.getExtraProgress();
      this.extraEl.innerHTML = `
        <div class="goal-row extra ${extra.done ? 'done' : ''}">
          <span class="goal-check">${icon(extra.done ? 'check' : 'spark', 13)}</span>
          <div class="goal-body">
            <span class="goal-label">${escapeHtml(c.level.extraChallenge.description)}</span>
            <div class="progress"><i style="width:${Math.round((Math.min(extra.current, extra.target) / extra.target) * 100)}%"></i></div>
          </div>
          <span class="goal-count">${Math.min(extra.current, extra.target)}/${extra.target}</span>
        </div>`;
    }

    const starsEl = this.root.querySelector('#hud-stars');
    if (starsEl) {
      const extra = c.getExtraProgress().done;
      const potential =
        1 +
        (c.movesLeft >= c.level.twoStarMovesLeft ? 1 : 0) +
        (c.movesLeft >= c.level.twoStarMovesLeft && extra ? 1 : 0);
      let starsHtml = '';
      for (let i = 1; i <= 3; i += 1) {
        starsHtml += `<span class="star ${i <= potential ? 'filled' : ''}">${icon(i <= potential ? 'star' : 'starOutline', 16)}</span>`;
      }
      starsEl.innerHTML = `${starsHtml}<span class="star-forecast-text">${c.outcome === 'cleared' ? `已获得 ${c.stars} 星` : `可达 ${potential} 星`} · 步数 ≥ ${c.level.twoStarMovesLeft} 得二星</span>`;
    }

    if (this.statsEl) {
      const ct = c.counters;
      this.statsEl.innerHTML = `
        <div class="stat-box"><b>${ct.bestChain}</b><em>单步最高连锁</em></div>
        <div class="stat-box"><b>${ct.reactionsTotal}</b><em>累计反应次数</em></div>
        <div class="stat-box"><b>${ct.electricChains}</b><em>电链放电</em></div>
        <div class="stat-box"><b>${ct.nuclear}</b><em>核反应</em></div>
        <div class="stat-box"><b>${ct.combos}</b><em>分子 / 消除连击</em></div>
        <div class="stat-box"><b>${ct.fissionCount + ct.fusionCount}</b><em>裂变 / 聚变</em></div>`;
    }

    this.renderFeed();
  }

  private renderFeed(): void {
    if (!this.feedEl) return;
    if (!this.feed.length) {
      this.feedEl.innerHTML =
        '<p class="feed-empty">尚未触发化学反应。按要求摆放反应物并满足条件（点燃 / 加热 / 高温 / 催化剂 / 水 / 电荷），反应会自动发生并记录在这里。</p>';
      return;
    }
    this.feedEl.innerHTML = this.feed
      .map(
        (f) => `
        <div class="feed-item ${f.chained ? 'chained' : ''}">
          <span class="feed-badge">${escapeHtml(f.tag)}</span>
          <div class="feed-main">
            <span class="feed-eq">${escapeHtml(f.detail)}</span>
            <span class="feed-name">${escapeHtml(f.title)}</span>
          </div>
          ${f.score > 0 ? `<span class="feed-score">+${f.score}</span>` : ''}
        </div>`
      )
      .join('');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.noteTimer !== null) window.clearTimeout(this.noteTimer);
    if (this.comboHideTimer !== null) window.clearTimeout(this.comboHideTimer);
    this.ac.abort();
    if (this.game) {
      try {
        this.game.destroy(true);
      } catch {
        /* ignore */
      }
      this.game = null;
    }
    this.boardScene = null;
    this.root.innerHTML = '';
  }
}
