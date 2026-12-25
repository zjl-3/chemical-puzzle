/**
 * App —— 应用编排层：页面路由、关卡会话生命周期、存档持久化、模态框、提示与反应横幅。
 * 规则逻辑全部位于 core/ 与 data/；界面状态由各 View 管理。
 */
import { createChemistryEngine } from '../data/index';
import { DEFAULT_UNLOCKED_CODEX, SUBSTANCES, SUBSTANCE_MAP } from '../data/substances';
import { LEVEL_MAP, TOTAL_LEVELS } from '../data/levels';
import { Inventory } from '../core/inventory';
import { GameController } from '../core/game/GameController';
import type { ReactionEvent } from '../core/chemistry/engine';
import {
  SAVE_KEY,
  clearSave,
  createDefaultSave,
  loadSave,
  recordLevelClear,
  saveGame,
  totalStars,
  type SaveData,
  type StorageLike
} from '../core/progress';
import { AudioManager } from '../audio/AudioManager';
import { GameView } from './GameView';
import { LabView } from './LabView';
import { renderCodex, renderLevels, renderMenu } from './Screens';
import * as Modals from './Modals';
import { escapeHtml } from './format';

export type ScreenName = 'menu' | 'levels' | 'game' | 'codex' | 'lab';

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
  inventory: Inventory;
  readonly codexSet = new Set<string>();
  readonly audio: AudioManager;

  session: GameController | null = null;
  gameView: GameView | null = null;
  labView: LabView | null = null;
  currentScreen: ScreenName | 'none' = 'none';

  private readonly storage: StorageLike;
  private readonly persistent: boolean;
  private readonly els: {
    menu: HTMLElement;
    levels: HTMLElement;
    game: HTMLElement;
    lab: HTMLElement;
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
  private bannerQueue: Array<{ html: string; kind: string }> = [];
  private bannerBusy = false;
  private saveFailWarned = false;
  private bootToasts: PendingToast[] = [];

  constructor() {
    this.els = {
      menu: byId('screen-menu'),
      levels: byId('screen-levels'),
      game: byId('screen-game'),
      lab: byId('screen-lab'),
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
    this.inventory = new Inventory(SUBSTANCES, this.save.inventory);
    for (const id of this.save.codex) this.codexSet.add(id);
    this.syncCodexArray();

    this.audio = new AudioManager(true);
    if (!this.save.settings.sound) this.audio.setEnabled(false);

    if (loaded.recovered) {
      this.bootToasts.push({ text: '存档读取异常，已恢复为初始进度（原数据已备份）', kind: 'error' });
    } else if (loaded.migrated) {
      this.bootToasts.push({ text: '已自动迁移旧版本存档', kind: 'info' });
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
    const screens: Array<[ScreenName | 'codex', HTMLElement]> = [
      ['menu', this.els.menu],
      ['levels', this.els.levels],
      ['codex', this.els.codex]
    ];
    for (const [name, el] of screens) el.classList.toggle('active', active === name);
    // 实验台是全屏覆盖层：游戏棋盘保持挂载在下方（场景已暂停），避免 Phaser 尺寸被重置
    this.els.game.classList.toggle('active', active === 'game' || active === 'lab');
    this.els.lab.classList.toggle('active', active === 'lab');
    window.scrollTo(0, 0);
  }

  private disposePlay(): void {
    if (this.outcomeTimer !== null) {
      window.clearTimeout(this.outcomeTimer);
      this.outcomeTimer = null;
    }
    if (this.labView) {
      this.labView.dispose();
      this.labView = null;
    }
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

  startLevel(levelId: number): void {
    const level = LEVEL_MAP[levelId];
    if (!level) return;
    if (levelId > this.save.unlockedLevel) {
      this.toast(`完成第 ${levelId - 1} 关后解锁`);
      return;
    }
    if (this.modalOpen) this.closeModal();
    this.disposePlay();
    this.ensureFeForLevel(levelId);

    this.session = new GameController(level, this.inventory, this.engine);
    this.sessionResultShown = false;
    this.sessionUnlocks = [];
    this.save.lastLevel = levelId;
    this.save.unlockedLevel = Math.max(this.save.unlockedLevel, levelId);
    this.persist();

    this.applyScreenVisibility('game');
    this.gameView = new GameView(this, this.session);
  }

  /** 第 10 关需要铁催化剂；若玩家因旧进度 / 存档异常而缺少 Fe，则在进入时补发，避免卡关 */
  private ensureFeForLevel(levelId: number): void {
    if (levelId === 10 && this.inventory.count('Fe') < 1) {
      this.inventory.add('Fe', 1);
      const added = this.unlockSpecies(['Fe']);
      if (added.length) {
        this.toast('铁催化剂 Fe 已放入试剂架（可在实验台条件区启用）', 'unlock');
      }
    }
  }

  openLab(): void {
    if (!this.session || !this.gameView || this.session.outcome !== 'playing') return;
    if (this.labView) return;
    this.gameView.setOverlay(true);
    this.applyScreenVisibility('lab');
    this.audio.play('lab');
    this.labView = new LabView(this, this.session);
  }

  closeLab(): void {
    if (!this.labView) return;
    this.labView.dispose();
    this.labView = null;
    this.applyScreenVisibility('game');
    this.gameView?.setOverlay(false);
    this.gameView?.refreshHud();
  }

  // -------------------------------------------------------------------------
  // 存档与图鉴
  // -------------------------------------------------------------------------

  private syncCodexArray(): void {
    this.save.codex = SUBSTANCES.filter((s) => this.codexSet.has(s.id)).map((s) => s.id);
  }

  /** 解锁图鉴条目，返回本次新解锁的 id 列表（不播放音效 / 提示，由调用方决定） */
  unlockSpecies(ids: string[]): string[] {
    const added: string[] = [];
    for (const id of ids) {
      if (SUBSTANCE_MAP[id] && !this.codexSet.has(id)) {
        this.codexSet.add(id);
        added.push(id);
      }
    }
    if (added.length) this.syncCodexArray();
    return added;
  }

  persist(): void {
    this.save.inventory = this.inventory.snapshot();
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

  resetProgress(): void {
    clearSave(this.storage, SAVE_KEY);
    try {
      this.storage.removeItem(`${SAVE_KEY}.backup`);
    } catch {
      /* ignore */
    }
    this.save = createDefaultSave({ defaultCodex: DEFAULT_UNLOCKED_CODEX });
    this.inventory = new Inventory(SUBSTANCES);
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
  // 反应处理（棋盘自动反应与实验台共用）
  // -------------------------------------------------------------------------

  /**
   * 统一处理一次反应结算：解锁图鉴、播放音效与横幅、弹出提示、保存、并检查关卡结果。
   * 返回本次新解锁的物质 id。
   */
  onSessionReactions(events: ReactionEvent[], chainBonus: number): { newUnlocks: string[] } {
    const produced = new Set<string>();
    for (const ev of events) for (const id of Object.keys(ev.produced)) produced.add(id);
    const newUnlocks = this.unlockSpecies([...produced]);
    if (newUnlocks.length) this.sessionUnlocks.push(...newUnlocks);

    if (events.length) {
      const hasChain = events.some((e) => e.chained);
      this.audio.play(hasChain ? 'chain' : 'reaction');
      this.enqueueReactionBanners(events, chainBonus);
    }
    if (newUnlocks.length) {
      const names = newUnlocks.map((id) => {
        const s = SUBSTANCE_MAP[id];
        return s ? `${s.displayFormula} ${s.nameZh}` : id;
      });
      window.setTimeout(() => {
        if (this.audio.isEnabled) this.audio.play('unlock');
        this.toast(`图鉴新收录：${names.join('、')}`, 'unlock');
      }, 240);
    }

    this.persist();
    this.scheduleOutcomeCheck();
    return { newUnlocks };
  }

  private scheduleOutcomeCheck(): void {
    if (!this.session || this.session.outcome === 'playing' || this.sessionResultShown) return;
    if (this.outcomeTimer !== null) window.clearTimeout(this.outcomeTimer);
    const session = this.session;
    this.outcomeTimer = window.setTimeout(() => {
      this.outcomeTimer = null;
      if (this.session !== session || session.outcome === 'playing' || this.sessionResultShown) return;
      this.showResult();
    }, 900);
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
      catalystUnlocked: null,
      isNewBest: false
    };

    if (cleared) {
      this.sessionResultShown = true;
      const record = recordLevelClear(this.save, level.id, controller.stars, controller.score, TOTAL_LEVELS);
      extras.nextLevel = record.nextLevel;
      extras.isNewBest = record.newBest;

      if (level.unlockCatalyst) {
        const cat = level.unlockCatalyst;
        let granted = false;
        if (this.inventory.count(cat) === 0) {
          this.inventory.add(cat, 1);
          granted = true;
        }
        const added = this.unlockSpecies([cat]);
        if (added.length) this.sessionUnlocks.push(...added);
        if (granted) extras.catalystUnlocked = cat;
      }
      extras.newlyUnlocked = [...this.sessionUnlocks];
      this.audio.play('levelComplete');
      this.persist();
    } else {
      this.sessionResultShown = true;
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
    }, 3000);
    while (root.children.length > 3) root.firstElementChild?.remove();
  }

  private enqueueReactionBanners(events: ReactionEvent[], chainBonus: number): void {
    for (const ev of events) {
      const r = this.engine.getReaction(ev.reactionId);
      if (!r) continue;
      const tag = ev.round > 1 ? `连锁 ${ev.round}` : '反应触发';
      const html = `
        <div class="banner-card ${ev.chained ? 'chained' : ''}">
          <span class="banner-tag">${tag}</span>
          <span class="banner-eq">${escapeHtml(r.equation)}</span>
          <span class="banner-name">${escapeHtml(r.nameZh)}</span>
          <span class="banner-score">+${r.baseScore}</span>
        </div>`;
      this.bannerQueue.push({ html, kind: ev.chained ? 'chained' : 'normal' });
    }
    if (chainBonus > 0) {
      this.bannerQueue.push({
        html: `
          <div class="banner-card bonus">
            <span class="banner-tag">连锁奖励</span>
            <span class="banner-eq">连锁反应 ×${events.length}</span>
            <span class="banner-score">+${chainBonus}</span>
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
      }, 240);
    }, 1150);
  }

  // 供调试/未来的测试钩子使用
  totalStars(): number {
    return totalStars(this.save, TOTAL_LEVELS);
  }
}
