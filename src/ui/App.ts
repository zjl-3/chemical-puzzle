/**
 * App —— 应用编排层：页面路由、关卡会话生命周期、存档持久化、模态框、提示与反应横幅。
 * 规则逻辑全部位于 core/ 与 data/；界面状态由各 View 管理。
 */
import { createChemistryEngine } from '../data/index';
import { DEFAULT_UNLOCKED_CODEX, SUBSTANCES } from '../data/substances';
import { LEVEL_MAP, TOTAL_LEVELS } from '../data/levels';
import { GameController, type MoveResult } from '../core/game/GameController';
import {
  SAVE_KEY,
  clearSave,
  createDefaultSave,
  loadSave,
  recordLevelClear,
  saveGame,
  totalStars,
  type AnimationSpeed,
  type SaveData,
  type StorageLike
} from '../core/progress';
import { AudioManager } from '../audio/AudioManager';
import { GameView } from './GameView';
import { renderCodex, renderLevels, renderMenu } from './Screens';
import * as Modals from './Modals';
import { escapeHtml } from './format';

export type ScreenName = 'menu' | 'levels' | 'game' | 'codex';

interface ModalState {
  dismissible: boolean;
  onClose?: () => void;
}

interface PendingToast {
  text: string;
  kind: 'info' | 'unlock' | 'error';
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`缺少页面元素 #${id}`);
  return el;
}

function resolveStorage(): { storage: StorageLike; persistent: boolean } {
  try {
    const s = window.localStorage;
    const probe = '__chem_lab_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return { storage: s, persistent: true };
  } catch {
    const mem = new Map<string, string>();
    return {
      persistent: false,
      storage: {
        getItem: (key) => mem.get(key) ?? null,
        setItem: (key, value) => {
          mem.set(key, value);
        },
        removeItem: (key) => {
          mem.delete(key);
        }
      }
    };
  }
}

export class App {
  readonly engine = createChemistryEngine();
  save: SaveData;
  readonly codexSet = new Set<string>();
  readonly audio: AudioManager;

  session: GameController | null = null;
  gameView: GameView | null = null;
  currentScreen: ScreenName | 'none' = 'none';

  private readonly storage: StorageLike;
  private readonly persistent: boolean;
  private readonly els: {
    menu: HTMLElement;
    levels: HTMLElement;
    game: HTMLElement;
    codex: HTMLElement;
    modal: HTMLElement;
    toast: HTMLElement;
    banner: HTMLElement;
  };
  private modalOpen = false;
  private modalState: ModalState | null = null;
  private resetConfirmArmed = false;
  private sessionResultShown = false;
  private sessionUnlocks: string[] = [];
  private outcomeTimer: number | null = null;
  private introTimer: number | null = null;
  private introDone = false;
  private bannerQueue: Array<{ html: string; kind: string }> = [];
  private bannerBusy = false;
  private saveFailWarned = false;
  private bootToasts: PendingToast[] = [];

  constructor() {
    this.els = {
      menu: byId('screen-menu'),
      levels: byId('screen-levels'),
      game: byId('screen-game'),
      codex: byId('screen-codex'),
      modal: byId('modal-root'),
      toast: byId('toast-root'),
      banner: byId('reaction-banner')
    };

    const resolved = resolveStorage();
    this.storage = resolved.storage;
    this.persistent = resolved.persistent;

    const loadOpts = {
      knownSpecies: SUBSTANCES.map((s) => s.id),
      defaultCodex: DEFAULT_UNLOCKED_CODEX,
      totalLevels: TOTAL_LEVELS,
      key: SAVE_KEY
    };
    const loaded = loadSave(this.storage, loadOpts);
    this.save = loaded.save;
    for (const id of this.save.codex) this.codexSet.add(id);
    this.syncCodexArray();

    this.audio = new AudioManager(true);
    if (!this.save.settings.sound) this.audio.setEnabled(false);

    if (loaded.recovered) {
      this.bootToasts.push({ text: '存档读取异常，已恢复为初始进度（原数据已备份）', kind: 'error' });
    } else if (loaded.migrated) {
      this.bootToasts.push({ text: '已自动迁移旧版本存档（实验台版本进度已保留关卡与图鉴）', kind: 'info' });
    }
    if (!this.persistent) {
      this.bootToasts.push({ text: '浏览器本地存储不可用，本次进度仅在当前会话有效', kind: 'error' });
    }
  }

  boot(): void {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.handleEscape();
    });
    window.addEventListener(
      'pointerdown',
      () => {
        this.audio.unlock();
      },
      { passive: true }
    );
    this.showMenu();
    if (this.bootToasts.length) {
      window.setTimeout(() => {
        for (const t of this.bootToasts) this.toast(t.text, t.kind);
        this.bootToasts = [];
      }, 500);
    }
  }

  // -------------------------------------------------------------------------
  // 页面路由
  // -------------------------------------------------------------------------

  private applyScreenVisibility(active: ScreenName): void {
    this.currentScreen = active;
    this.els.menu.classList.toggle('active', active === 'menu');
    this.els.levels.classList.toggle('active', active === 'levels');
    this.els.codex.classList.toggle('active', active === 'codex');
    this.els.game.classList.toggle('active', active === 'game');
    window.scrollTo(0, 0);
  }

  private disposePlay(): void {
    if (this.outcomeTimer !== null) {
      window.clearTimeout(this.outcomeTimer);
      this.outcomeTimer = null;
    }
    if (this.introTimer !== null) {
      window.clearTimeout(this.introTimer);
      this.introTimer = null;
    }
    this.introDone = false;
    if (this.gameView) {
      this.gameView.dispose();
      this.gameView = null;
    }
    this.session = null;
    this.sessionResultShown = false;
    this.sessionUnlocks = [];
  }

  showMenu(): void {
    if (this.modalOpen) this.closeModal();
    this.disposePlay();
    this.applyScreenVisibility('menu');
    renderMenu(this, this.els.menu);
  }

  showLevels(): void {
    if (this.modalOpen) this.closeModal();
    this.disposePlay();
    this.applyScreenVisibility('levels');
    renderLevels(this, this.els.levels);
  }

  showCodex(): void {
    if (this.modalOpen) this.closeModal();
    this.disposePlay();
    this.applyScreenVisibility('codex');
    renderCodex(this, this.els.codex);
  }

  /** 继续上次游戏：若存在进行中的单局快照则恢复同一棋盘，否则进入上次关卡重新开始 */
  continueGame(): void {
    const resume = this.save.resume;
    if (resume && resume.levelId <= this.save.unlockedLevel && LEVEL_MAP[resume.levelId]) {
      this.startLevel(resume.levelId, { resume: true });
      return;
    }
    const levelId = Math.min(this.save.unlockedLevel, Math.max(1, this.save.lastLevel));
    this.startLevel(levelId);
  }

  startLevel(levelId: number, options: { resume?: boolean } = {}): void {
    const level = LEVEL_MAP[levelId];
    if (!level) return;
    if (levelId > this.save.unlockedLevel) {
      this.toast(`完成第 ${levelId - 1} 关后解锁`);
      return;
    }
    if (this.modalOpen) this.closeModal();
    this.disposePlay();

    const saved =
      options.resume && this.save.resume && this.save.resume.levelId === levelId && this.save.resume.outcome === 'playing'
        ? this.save.resume
        : null;
    const restored = !!saved;
    this.session = saved ? GameController.restore(level, this.engine, saved) : new GameController(level, this.engine);
    this.sessionResultShown = false;
    this.sessionUnlocks = [];
    this.save.lastLevel = levelId;
    this.save.unlockedLevel = Math.max(this.save.unlockedLevel, levelId);
    // 本关棋盘上会出现的物质视为已遇见（图鉴可点击查看）
    this.unlockSpecies([...new Set([...level.pool, ...Object.keys(level.seeds)])]);
    this.save.resume = this.session.serializeSession();
    this.persist();

    this.applyScreenVisibility('game');
    this.gameView = new GameView(this, this.session);

    // 首次进入某关：展示开场导览（本关新物质 / 新机制 / 操作说明），可屏蔽动画期间点击
    if (!restored && !this.save.introSeen.includes(levelId)) {
      const controller = this.session;
      const view = this.gameView;
      this.introTimer = window.setTimeout(() => {
        this.introTimer = null;
        if (this.session !== controller || this.gameView !== view || this.modalOpen) return;
        this.showLevelIntroModal(controller, view);
      }, 220);
    }
  }

  private showLevelIntroModal(controller: GameController, view: GameView): void {
    if (this.introDone) return;
    this.introDone = true;
    view.lockBoard();
    const level = controller.level;
    const html = Modals.levelIntroModalHtml(this, level);
    this.bindModalActions(
      html,
      {
        'intro-start': () => {
          if (!this.save.introSeen.includes(level.id)) this.save.introSeen.push(level.id);
          this.persist();
          this.closeModal();
        }
      },
      {
        dismissible: false,
        className: 'intro-modal',
        onClose: () => {
          if (this.gameView === view) view.setOverlay(false);
        }
      }
    );
  }

  // -------------------------------------------------------------------------
  // 存档与图鉴
  // -------------------------------------------------------------------------

  private syncCodexArray(): void {
    this.save.codex = SUBSTANCES.filter((s) => this.codexSet.has(s.id)).map((s) => s.id);
  }

  /** 解锁图鉴条目，返回本次新解锁的 id 列表 */
  unlockSpecies(ids: string[]): string[] {
    const added: string[] = [];
    for (const id of ids) {
      if (SUBSTANCES.some((s) => s.id === id) && !this.codexSet.has(id)) {
        this.codexSet.add(id);
        added.push(id);
      }
    }
    if (added.length) this.syncCodexArray();
    return added;
  }

  persist(): void {
    this.syncCodexArray();
    this.save.settings.sound = this.audio.isEnabled;
    this.save.updatedAt = Date.now();
    const ok = saveGame(this.storage, this.save, SAVE_KEY);
    if (!ok && !this.saveFailWarned) {
      this.saveFailWarned = true;
      this.toast('保存失败：浏览器存储不可用或空间已满', 'error');
    }
  }

  setSound(enabled: boolean): void {
    this.audio.setEnabled(enabled);
    this.save.settings.sound = enabled;
    this.persist();
    if (enabled) this.audio.play('select');
  }

  setAnimationSpeed(speed: AnimationSpeed): void {
    this.save.settings.animationSpeed = speed;
    this.persist();
  }

  setScreenShake(enabled: boolean): void {
    this.save.settings.screenShake = enabled;
    this.persist();
  }

  resetProgress(): void {
    clearSave(this.storage, SAVE_KEY);
    try {
      this.storage.removeItem(`${SAVE_KEY}.backup`);
    } catch {
      /* ignore */
    }
    this.save = createDefaultSave({ defaultCodex: DEFAULT_UNLOCKED_CODEX });
    this.codexSet.clear();
    for (const id of DEFAULT_UNLOCKED_CODEX) this.codexSet.add(id);
    this.syncCodexArray();
    this.audio.setEnabled(true);
    this.closeModal();
    this.persist();
    this.showMenu();
    this.toast('全部进度已重置');
  }

  // -------------------------------------------------------------------------
  // 一次交换结算后的统一处理（图鉴解锁 / 横幅 / 存档 / 结果检查）
  // -------------------------------------------------------------------------

  onMoveResolved(result: MoveResult, controller: GameController): void {
    if (this.session !== controller) return;

    const producedIds = Object.keys(result.produced).filter((id) => result.produced[id] > 0);
    const newUnlocks = this.unlockSpecies(producedIds);
    if (newUnlocks.length) this.sessionUnlocks.push(...newUnlocks);

    const newReactionCount =
      result.reactionRecords.length + result.stats.nuclearFission + result.stats.nuclearFusion + result.stats.electricChains;
    this.save.totalReactions += newReactionCount;

    if (result.reactionRecords.length || result.stats.electricChains || result.stats.nuclearFission + result.stats.nuclearFusion) {
      this.enqueueReactionBanners(result);
    }
    if (newUnlocks.length) {
      const names = newUnlocks.map((id) => {
        const s = SUBSTANCES.find((x) => x.id === id);
        return s ? `${s.displayFormula} ${s.nameZh}` : id;
      });
      window.setTimeout(() => {
        if (this.audio.isEnabled) this.audio.play('unlock');
        this.toast(`图鉴新收录：${names.join('、')}`, 'unlock');
      }, 260);
    }

    this.save.resume = controller.outcome === 'playing' ? controller.serializeSession() : null;
    this.persist();
    this.scheduleOutcomeCheck();
  }

  private scheduleOutcomeCheck(): void {
    if (!this.session || this.session.outcome === 'playing' || this.sessionResultShown) return;
    if (this.outcomeTimer !== null) window.clearTimeout(this.outcomeTimer);
    const session = this.session;
    this.outcomeTimer = window.setTimeout(() => {
      this.outcomeTimer = null;
      if (this.session !== session || session.outcome === 'playing' || this.sessionResultShown) return;
      this.showResult();
    }, 950);
  }

  // -------------------------------------------------------------------------
  // 结算
  // -------------------------------------------------------------------------

  private showResult(): void {
    if (!this.session || this.sessionResultShown) return;
    const controller = this.session;
    const level = controller.level;
    const cleared = controller.outcome === 'cleared';

    const extras: Modals.ResultExtras = {
      nextLevel: null,
      newlyUnlocked: [],
      isNewBest: false
    };

    if (cleared) {
      this.sessionResultShown = true;
      const record = recordLevelClear(this.save, level.id, controller.stars, controller.score, TOTAL_LEVELS);
      extras.nextLevel = record.nextLevel;
      extras.isNewBest = record.newBest;
      extras.newlyUnlocked = [...this.sessionUnlocks];
      this.save.resume = null;
      this.audio.play('levelComplete');
      this.persist();
    } else {
      this.sessionResultShown = true;
      this.save.resume = null;
      this.audio.play('fail');
      this.persist();
    }

    try {
      this.gameView?.lockBoard();
    } catch {
      /* ignore */
    }

    const html = Modals.resultModalHtml(this, controller, extras);
    this.bindModalActions(
      html,
      {
        next: () => {
          if (extras.nextLevel) this.startLevel(extras.nextLevel);
        },
        replay: () => this.startLevel(level.id),
        levels: () => this.showLevels(),
        'open-codex': () => {
          this.closeModal();
          this.showCodex();
        }
      },
      { dismissible: false, className: 'result-modal' }
    );
  }

  // -------------------------------------------------------------------------
  // 模态框
  // -------------------------------------------------------------------------

  private bindModalActions(
    html: string,
    handlers: Record<string, (el: HTMLElement) => void>,
    opts: ModalState & { className?: string }
  ): void {
    this.els.modal.innerHTML = `<div class="modal-backdrop" data-backdrop="1"><div class="modal ${opts.className ?? ''}" role="dialog" aria-modal="true">${html}</div></div>`;
    this.modalOpen = true;
    this.modalState = { dismissible: opts.dismissible, onClose: opts.onClose };
    const backdrop = this.els.modal.querySelector<HTMLElement>('[data-backdrop]');
    backdrop?.addEventListener('click', (event) => {
      if (event.target === backdrop && this.modalState?.dismissible) this.closeModal();
    });
    this.els.modal.querySelectorAll<HTMLElement>('[data-modal-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.modalAction ?? '';
        this.audio.play('click');
        if (action === 'close') {
          this.closeModal();
          return;
        }
        const handler = handlers[action];
        if (handler) handler(btn);
      });
    });
  }

  closeModal(): void {
    if (!this.modalOpen) return;
    const state = this.modalState;
    this.modalOpen = false;
    this.modalState = null;
    this.resetConfirmArmed = false;
    this.els.modal.innerHTML = '';
    state?.onClose?.();
  }

  private handleEscape(): void {
    if (this.modalOpen && this.modalState?.dismissible) this.closeModal();
  }

  showPauseModal(view: GameView): void {
    if (!this.session) return;
    const controller = this.session;
    view.setOverlay(true);
    const html = Modals.pauseModalHtml(this, controller);
    this.bindModalActions(
      html,
      {
        resume: () => this.closeModal(),
        restart: () => this.startLevel(controller.level.id),
        levels: () => this.showLevels(),
        menu: () => this.showMenu()
      },
      {
        dismissible: true,
        className: 'pause-modal',
        onClose: () => {
          if (this.gameView === view) view.setOverlay(false);
        }
      }
    );
  }

  showReactionsModal(controller: GameController): void {
    if (this.session !== controller) return;
    const html = Modals.reactionsModalHtml(this, controller);
    this.bindModalActions(html, {}, { dismissible: true, className: 'reactions-modal' });
  }

  showSettingsModal(): void {
    this.resetConfirmArmed = false;
    const render = () => {
      const html = Modals.settingsModalHtml(this, this.resetConfirmArmed);
      this.bindModalActions(
        html,
        {
          'toggle-sound': () => {
            this.setSound(!this.audio.isEnabled);
            render();
          },
          'toggle-animation': () => {
            this.setAnimationSpeed(this.save.settings.animationSpeed === 'fast' ? 'normal' : 'fast');
            render();
          },
          'toggle-shake': () => {
            this.setScreenShake(!this.save.settings.screenShake);
            render();
          },
          reset: () => {
            if (!this.resetConfirmArmed) {
              this.resetConfirmArmed = true;
              render();
            } else {
              this.resetProgress();
            }
          },
          close: () => this.closeModal()
        },
        { dismissible: true, className: 'settings-modal' }
      );
    };
    render();
  }

  openSubstanceModal(speciesId: string): void {
    const html = Modals.substanceModalHtml(this, speciesId);
    this.bindModalActions(
      html,
      {
        close: () => this.closeModal(),
        'open-codex': () => {
          this.closeModal();
          this.showCodex();
        }
      },
      { dismissible: true, className: 'substance-modal' }
    );
  }

  // -------------------------------------------------------------------------
  // 提示与反应横幅
  // -------------------------------------------------------------------------

  toast(message: string, kind: 'info' | 'unlock' | 'error' = 'info'): void {
    const root = this.els.toast;
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
    root.appendChild(el);
    window.setTimeout(() => el.classList.add('show'), 16);
    window.setTimeout(() => {
      el.classList.remove('show');
      window.setTimeout(() => el.remove(), 260);
    }, 3200);
    while (root.children.length > 3) root.firstElementChild?.remove();
  }

  private enqueueReactionBanners(result: MoveResult): void {
    for (const rec of result.reactionRecords) {
      const tag = rec.round > 1 ? `连锁 ${rec.round}` : '反应触发';
      const html = `
        <div class="banner-card ${rec.chained ? 'chained' : ''}">
          <span class="banner-tag">${tag}</span>
          <span class="banner-eq">${escapeHtml(rec.equation)}</span>
          <span class="banner-name">${escapeHtml(rec.nameZh)}</span>
          <span class="banner-score">+${rec.score}</span>
        </div>`;
      this.bannerQueue.push({ html, kind: rec.chained ? 'chained' : 'normal' });
    }
    if (result.stats.electricChains > 0) {
      this.bannerQueue.push({
        html: `
          <div class="banner-card chained">
            <span class="banner-tag">电链放电</span>
            <span class="banner-eq">ELECTRIC ×${result.stats.electricChains}</span>
            <span class="banner-name">电荷在连通导体网络间传播并清除 ${result.stats.electricCleared} 个导体</span>
          </div>`,
        kind: 'chained'
      });
    }
    if (result.stats.nuclearFission + result.stats.nuclearFusion > 0) {
      const detail = [
        result.stats.nuclearFission ? `裂变 ×${result.stats.nuclearFission}` : '',
        result.stats.nuclearFusion ? `聚变 ×${result.stats.nuclearFusion}` : ''
      ]
        .filter(Boolean)
        .join(' · ');
      this.bannerQueue.push({
        html: `
          <div class="banner-card bonus">
            <span class="banner-tag">核反应</span>
            <span class="banner-eq">${detail}</span>
            <span class="banner-name">抽象核反应冲击席卷棋盘</span>
          </div>`,
        kind: 'bonus'
      });
    }
    if (result.stats.chainBonus > 0) {
      this.bannerQueue.push({
        html: `
          <div class="banner-card bonus">
            <span class="banner-tag">连锁奖励</span>
            <span class="banner-eq">单步连锁 ×${result.stats.maxChain}</span>
            <span class="banner-score">+${result.stats.chainBonus}</span>
          </div>`,
        kind: 'bonus'
      });
    }
    this.pumpBanners();
  }

  private pumpBanners(): void {
    if (this.bannerBusy || !this.bannerQueue.length) return;
    const root = this.els.banner;
    if (!root) return;
    const item = this.bannerQueue.shift()!;
    this.bannerBusy = true;
    root.innerHTML = item.html;
    root.className = `reaction-banner show kind-${item.kind}`;
    window.setTimeout(() => {
      root.classList.remove('show');
      window.setTimeout(() => {
        root.innerHTML = '';
        this.bannerBusy = false;
        this.pumpBanners();
      }, 220);
    }, 1050);
  }

  totalStars(): number {
    return totalStars(this.save, TOTAL_LEVELS);
  }
}
