/** 游戏棋盘界面：DOM HUD（步数/分数/目标/库存/反应记录）+ Phaser 棋盘挂载。 */
import Phaser from 'phaser';
import type { App } from './App';
import type { GameController, MoveResult } from '../core/game/GameController';
import type { GoalProgress } from '../core/goals';
import { REACTION_CONDITIONS } from '../core/chemistry/types';
import { BoardScene } from '../phaser/BoardScene';
import type { BoardBridge } from '../phaser/types';
import { escapeHtml, icon } from './format';

interface FeedEntry {
  reactionId: string;
  equation: string;
  name: string;
  chained: boolean;
  round: number;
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

  private movesEl: HTMLElement | null = null;
  private scoreEl: HTMLElement | null = null;
  private goalsEl: HTMLElement | null = null;
  private extraEl: HTMLElement | null = null;
  private inventoryEl: HTMLElement | null = null;
  private feedEl: HTMLElement | null = null;
  private noteEl: HTMLElement | null = null;

  constructor(app: App, controller: GameController) {
    this.app = app;
    this.controller = controller;
    this.root = document.getElementById('screen-game')!;
    this.mount();
  }

  private mount(): void {
    const level = this.controller.level;
    const envChips = level.ambientConditions.length
      ? level.ambientConditions
          .map((cond) => {
            const info = REACTION_CONDITIONS[cond];
            return `<span class="chip chip-accent" title="${escapeHtml(info.description)}">${escapeHtml(info.nameZh)}</span>`;
          })
          .join('')
      : '<span class="muted">无自动条件</span>';

    this.root.innerHTML = `
      <header class="game-top">
        <button class="icon-btn" data-act="pause" aria-label="暂停实验">${icon('pause', 22)}</button>
        <div class="game-title">
          <span class="lv-chip">Lv.${level.id}</span>
          <h2>${escapeHtml(level.name)}</h2>
          <span class="game-tag">${escapeHtml(level.tag)}</span>
        </div>
        <button class="btn btn-accent btn-sm lab-entry" data-act="lab">${icon('flask', 18)}<span>实验台</span></button>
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
              <span class="stat-label">反应环境</span>
              <span class="env-chips">${envChips}</span>
            </div>
          </div>
          <div class="board-frame">
            <div id="phaser-root" class="phaser-root" aria-label="8×8 元素棋盘"></div>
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
          <section class="panel inv-panel">
            <div class="panel-head">
              <h3>物质库存</h3>
              <span class="panel-sub">消除即入库</span>
            </div>
            <div id="hud-inventory" class="inv-chips"></div>
            <div class="lab-hint">${icon('flask', 14)} 进入实验台可手动控制条件并合成复杂物质</div>
          </section>
          <section class="panel feed-panel">
            <div class="panel-head">
              <h3>反应记录</h3>
              <span class="panel-sub">最近的反应</span>
            </div>
            <div id="hud-feed" class="feed-list"></div>
          </section>
        </aside>
      </div>`;

    this.movesEl = this.root.querySelector('#hud-moves');
    this.scoreEl = this.root.querySelector('#hud-score');
    this.goalsEl = this.root.querySelector('#hud-goals');
    this.extraEl = this.root.querySelector('#hud-extra');
    this.inventoryEl = this.root.querySelector('#hud-inventory');
    this.feedEl = this.root.querySelector('#hud-feed');
    this.noteEl = this.root.querySelector('#board-help');

    this.root.addEventListener(
      'click',
      (event) => {
        const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-act]');
        if (!target) return;
        const act = target.dataset.act;
        if (act === 'pause') {
          this.app.audio.play('click');
          this.app.showPauseModal(this);
        } else if (act === 'lab') {
          if (this.overlaid) return;
          if (this.busy) {
            this.app.toast('请等待当前消除动画结束');
            return;
          }
          this.app.audio.play('click');
          this.app.openLab();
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
      getGrid: () => this.controller.grid,
      getElements: () => this.controller.level.elements,
      trySwap: (a, b) => {
        const result = this.controller.trySwap(a, b);
        if (result.valid) this.busy = true;
        return result;
      },
      onMoveResolved: (result) => this.handleResolved(result),
      onInvalidSwap: () => {
        this.app.audio.play('invalid');
        this.showNote('这一步无法形成三连，已还原（无效交换不消耗步数）。', true);
      },
      onTileSelected: () => {
        this.app.audio.play('select');
      }
    };

    const boardScene = new BoardScene(bridge);
    this.boardScene = boardScene;
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: 720,
      height: 720,
      backgroundColor: '#0a1120',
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

  /** 打开实验台 / 暂停等覆盖层时暂停棋盘场景与输入 */
  setOverlay(open: boolean): void {
    this.overlaid = open;
    try {
      this.boardScene?.setOverlayOpen(open);
    } catch {
      /* 场景尚未就绪时忽略 */
    }
  }

  /** 无论游戏声明的胜负结果如何，都锁定棋盘（用于结果弹窗） */
  lockBoard(): void {
    try {
      this.boardScene?.setOverlayOpen(true);
    } catch {
      /* ignore */
    }
  }

  private handleResolved(result: MoveResult): void {
    this.busy = false;
    this.app.audio.play('match');
    if (result.reshuffled) {
      this.app.toast('棋盘已无可行消除，已自动洗牌');
    }

    for (const ev of result.reactions) {
      const reaction = this.app.engine.getReaction(ev.reactionId);
      if (!reaction) continue;
      this.feed.unshift({
        reactionId: ev.reactionId,
        equation: reaction.equation,
        name: reaction.nameZh,
        chained: ev.chained,
        round: ev.round,
        score: reaction.baseScore
      });
    }
    this.feed = this.feed.slice(0, 8);

    this.refreshHud();
    this.app.onSessionReactions(result.reactions, result.chainBonus);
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
    }, 2400);
  }

  refreshHud(): void {
    const c = this.controller;
    if (this.movesEl) {
      this.movesEl.textContent = String(c.movesLeft);
      this.movesEl.classList.toggle('low', c.movesLeft <= 3);
    }
    if (this.scoreEl) this.scoreEl.textContent = String(c.score);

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
          <span class="goal-count">${extra.current}/${extra.target}</span>
        </div>`;
    }

    const starsEl = this.root.querySelector('#hud-stars');
    if (starsEl) {
      const status = c.getStarStatus();
      const extra = c.getExtraProgress().done;
      const potential = (status.main ? 1 : 0) + (c.movesLeft >= c.level.twoStarMovesLeft ? 1 : 0) + (c.movesLeft >= c.level.twoStarMovesLeft && extra ? 1 : 0);
      let starsHtml = '';
      for (let i = 1; i <= 3; i += 1) {
        starsHtml += `<span class="star ${i <= potential ? 'filled' : ''}">${icon(i <= potential ? 'star' : 'starOutline', 16)}</span>`;
      }
      starsEl.innerHTML = `${starsHtml}<span class="star-forecast-text">${c.outcome === 'cleared' ? `已获得 ${c.stars} 星` : `可达 ${potential} 星`} · 步数 ≥ ${c.level.twoStarMovesLeft} 得二星</span>`;
    }

    if (this.inventoryEl) {
      const entries = this.app.inventory.entries();
      this.inventoryEl.innerHTML = entries.length
        ? entries
            .map(
              (e) =>
                `<span class="inv-chip" style="--c:${e.substance.accent}" title="${escapeHtml(e.substance.nameZh)} ${escapeHtml(e.substance.displayFormula)}"><i class="inv-dot"></i><b>${escapeHtml(e.substance.displayFormula)}</b><em>×${e.qty}</em></span>`
            )
            .join('')
        : '<p class="inv-empty">库存为空。消除元素棋子即可收集对应原子资源。</p>';
    }

    this.renderFeed();
  }

  private renderFeed(): void {
    if (!this.feedEl) return;
    if (!this.feed.length) {
      this.feedEl.innerHTML = '<p class="feed-empty">尚未触发反应。资源充足且条件满足时，新物质会自动合成并记录在这里。</p>';
      return;
    }
    this.feedEl.innerHTML = this.feed
      .map(
        (f) => `
        <div class="feed-item ${f.chained ? 'chained' : ''}">
          <span class="feed-badge">${f.round > 1 ? `连锁 ${f.round}` : '反应'}</span>
          <div class="feed-main">
            <span class="feed-eq">${escapeHtml(f.equation)}</span>
            <span class="feed-name">${escapeHtml(f.name)}</span>
          </div>
          <span class="feed-score">+${f.score}</span>
        </div>`
      )
      .join('');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.noteTimer !== null) window.clearTimeout(this.noteTimer);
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
