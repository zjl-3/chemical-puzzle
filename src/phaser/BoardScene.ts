/**
 * Phaser 3 棋盘场景（表现层）：
 * - 负责棋盘渲染、鼠标 / 触摸输入（点击选中 + 相邻交换 + 滑动交换）；
 * - 基于规则层输出的「帧序列 + 快照」做差分动画：消除、原子变形为分子、产物原位生成、重力下落与补充；
 * - 按 EffectEvent 演绎不同反应的差异化表现：爆炸、燃烧、腐蚀、中和、合成、电链闪电、核冲击、温度变化；
 * - 显示热量 / 电荷环境覆盖层、可反应提示、选中后的可交换目标提示与连锁文字反馈。
 * 所有规则判断都在 core/ 中完成，本文件只做表现。
 */
import Phaser from 'phaser';
import { SIZE, isAdjacent, samePos } from '../core/board';
import type { BoardFrame, EffectEvent, FrameAction } from '../core/effects';
import type { BoardSnapshot, Pos, TileSnapshot } from '../core/chemistry/types';
import { SUBSTANCE_MAP } from '../data/substances';
import { ensureBoardTextures, hexColorToInt } from './textures';
import type { BoardBridge } from './types';

const CELL = 80;
const MARGIN = 40;
const TILE_SIZE = 76;
const BASE_SCALE = TILE_SIZE / 160;
const SWAP_MS = 100;

function centerOf(index: number): number {
  return MARGIN + index * CELL + CELL / 2;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function cloneSnapshot(snapshot: BoardSnapshot): BoardSnapshot {
  return snapshot.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function accentOf(species: string): string {
  return SUBSTANCE_MAP[species]?.accent ?? '#22d3ee';
}

interface SpriteEntry {
  img: Phaser.GameObjects.Image;
  species: string;
}

export class BoardScene extends Phaser.Scene {
  private readonly bridge: BoardBridge;
  private sprites = new Map<number, SpriteEntry>();
  private display: BoardSnapshot = [];
  private temp: number[][] = [];
  private selected: Pos | null = null;
  private selRing: Phaser.GameObjects.Image | null = null;
  private hintGfx: Phaser.GameObjects.Graphics | null = null;
  private overlayGfx: Phaser.GameObjects.Graphics | null = null;
  private busy = false;
  private locked = false;
  private alive = true;
  private pointerStart: { x: number; y: number; cell: Pos | null } | null = null;
  /** 动画时长倍率：<1 表示缩短时长（快进）；长连锁自动加速 */
  private animSpeed = 1;
  /** 键盘光标与可见性（与鼠标 / 触摸并行可用） */
  private cursor: Pos = { r: 3, c: 3 };
  private keyboardVisible = false;
  private shakeEnabled = true;
  private domKeyHandler: ((event: KeyboardEvent) => void) | null = null;

  constructor(bridge: BoardBridge) {
    super({ key: 'BoardScene' });
    this.bridge = bridge;
  }

  create(): void {
    if (this.domKeyHandler) window.removeEventListener('keydown', this.domKeyHandler);
    this.alive = true;
    this.busy = false;
    this.locked = false;
    this.selected = null;
    this.sprites = new Map();
    ensureBoardTextures(this);
    this.cameras.main.setBackgroundColor('#081120');
    this.drawBackdrop();

    this.overlayGfx = this.add.graphics().setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
    this.hintGfx = this.add.graphics().setDepth(4.5);
    this.tweens.add({
      targets: this.hintGfx,
      alpha: { from: 0.55, to: 1 },
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    this.selRing = this.add
      .image(0, 0, 'ring')
      .setDisplaySize(92, 92)
      .setDepth(4.2)
      .setVisible(false);

    this.display = cloneSnapshot(this.bridge.getSnapshot());
    const bridgeTemp = this.bridge.getTemp();
    this.temp = bridgeTemp.map((row) => row.slice());
    this.buildInitialSprites();

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.keyboardVisible = false;
      this.pointerStart = { x: pointer.x, y: pointer.y, cell: this.pointerToCell(pointer.x, pointer.y) };
    });
    // 直接监听 DOM 键盘事件：每个物理按键只触发一次，避免引擎层重复派发造成光标跳两格
    this.domKeyHandler = (event: KeyboardEvent) => this.handleKey(event);
    window.addEventListener('keydown', this.domKeyHandler);
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      this.handlePointerUp(pointer);
    });

    this.events.once('shutdown', () => {
      this.alive = false;
      if (this.domKeyHandler) window.removeEventListener('keydown', this.domKeyHandler);
      this.domKeyHandler = null;
      this.sprites.clear();
      this.selected = null;
    });
  }

  /** 覆盖层（暂停 / 结算弹窗）显示时锁定输入并暂停场景时间轴 */
  setOverlayOpen(open: boolean): void {
    this.locked = open;
    if (!this.alive) return;
    if (open) {
      this.selected = null;
      this.selRing?.setVisible(false);
      this.hintGfx?.clear();
      this.scene.pause();
    } else {
      this.scene.resume();
      this.redrawHints();
    }
  }

  // -------------------------------------------------------------------------
  // 背景 / 精灵基础
  // -------------------------------------------------------------------------

  private drawBackdrop(): void {
    const g = this.add.graphics();
    g.setDepth(0);
    g.fillStyle(0x0b1426, 1);
    g.fillRoundedRect(12, 12, 696, 696, 30);
    g.lineStyle(2, 0x1d3a5c, 0.9);
    g.strokeRoundedRect(12, 12, 696, 696, 30);
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        g.fillStyle(0x0f1b30, 0.78);
        g.fillRoundedRect(MARGIN + c * CELL + 5, MARGIN + r * CELL + 5, CELL - 10, CELL - 10, 14);
        g.lineStyle(1, 0x1b3350, 0.55);
        g.strokeRoundedRect(MARGIN + c * CELL + 5, MARGIN + r * CELL + 5, CELL - 10, CELL - 10, 14);
      }
    }
  }

  private makeSprite(tile: TileSnapshot, r: number, c: number, intro = false): SpriteEntry | null {
    const sub = SUBSTANCE_MAP[tile.species];
    if (!sub) return null;
    const img = this.add
      .image(centerOf(c), centerOf(r), `tile-${tile.species}`)
      .setDisplaySize(TILE_SIZE, TILE_SIZE)
      .setDepth(2);
    const entry: SpriteEntry = { img, species: tile.species };
    this.sprites.set(tile.uid, entry);
    if (intro) {
      img.setScale(BASE_SCALE * 0.55).setAlpha(0);
      this.tweens.add({
        targets: img,
        scaleX: BASE_SCALE,
        scaleY: BASE_SCALE,
        alpha: 1,
        duration: 240,
        delay: (r + c) * 12,
        ease: 'Back.easeOut'
      });
    }
    return entry;
  }

  private buildInitialSprites(): void {
    for (const entry of this.sprites.values()) entry.img.destroy();
    this.sprites.clear();
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const tile = this.display[r]?.[c];
        if (tile) this.makeSprite(tile, r, c, true);
      }
    }
    this.updateEnvOverlay();
    this.redrawHints();
  }

  // -------------------------------------------------------------------------
  // 输入处理
  // -------------------------------------------------------------------------

  private pointerToCell(x: number, y: number): Pos | null {
    const c = Math.floor((x - MARGIN) / CELL);
    const r = Math.floor((y - MARGIN) / CELL);
    if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return null;
    return { r, c };
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer): void {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (this.locked || this.busy || !start) return;

    const dx = pointer.x - start.x;
    const dy = pointer.y - start.y;
    if (Math.hypot(dx, dy) > 18) {
      const from = start.cell;
      if (!from) return;
      const dir: Pos =
        Math.abs(dx) > Math.abs(dy) ? { r: 0, c: dx > 0 ? 1 : -1 } : { r: dy > 0 ? 1 : -1, c: 0 };
      const to: Pos = { r: from.r + dir.r, c: from.c + dir.c };
      if (to.r < 0 || to.r >= SIZE || to.c < 0 || to.c >= SIZE) return;
      void this.attemptSwap(from, to);
      return;
    }

    const cell = start.cell ?? this.pointerToCell(pointer.x, pointer.y);
    if (!cell) {
      this.clearSelection();
      return;
    }
    this.handleTap(cell);
  }

  private handleTap(cell: Pos): void {
    if (this.busy || this.locked) return;
    if (!this.selected) {
      this.select(cell);
      return;
    }
    if (samePos(cell, this.selected)) {
      this.clearSelection();
      return;
    }
    if (isAdjacent(this.selected, cell)) {
      const from = this.selected;
      this.clearSelection();
      void this.attemptSwap(from, cell);
      return;
    }
    this.select(cell);
  }

  /**
   * 键盘操作（与鼠标 / 触摸等价）：
   * - 方向键：未选中时移动光标；已选中棋子时直接与相邻方向交换
   * - 空格 / 回车：选中光标处棋子；已选中则取消 / 相邻交换
   * - Esc：取消当前选中（不关闭暂停等覆盖层）
   */
  private handleKey(event: KeyboardEvent): void {
    if (!this.alive || this.locked || this.busy) return;
    const key = event.code;
    const dirs: Record<string, Pos> = {
      ArrowUp: { r: -1, c: 0 },
      ArrowDown: { r: 1, c: 0 },
      ArrowLeft: { r: 0, c: -1 },
      ArrowRight: { r: 0, c: 1 }
    };
    if (key in dirs) {
      event.preventDefault();
      this.keyboardVisible = true;
      const d = dirs[key];
      if (this.selected) {
        const from = this.selected;
        const to = { r: from.r + d.r, c: from.c + d.c };
        if (to.r < 0 || to.r >= SIZE || to.c < 0 || to.c >= SIZE) return;
        this.cursor = to;
        this.redrawHints();
        void this.attemptSwap(from, to);
      } else {
        this.cursor = {
          r: Math.min(SIZE - 1, Math.max(0, this.cursor.r + d.r)),
          c: Math.min(SIZE - 1, Math.max(0, this.cursor.c + d.c))
        };
        this.redrawHints();
      }
      return;
    }
    if (key === 'Space' || key === 'Enter') {
      event.preventDefault();
      this.keyboardVisible = true;
      if (!this.selected) {
        this.select(this.cursor);
        return;
      }
      if (samePos(this.selected, this.cursor)) {
        this.clearSelection();
        return;
      }
      if (isAdjacent(this.selected, this.cursor)) {
        const from = this.selected;
        this.clearSelection();
        void this.attemptSwap(from, this.cursor);
      } else {
        this.select(this.cursor);
      }
      return;
    }
    if (key === 'Escape' && this.selected) {
      this.clearSelection();
    }
  }

  private select(cell: Pos): void {
    this.selected = cell;
    this.selRing?.setPosition(centerOf(cell.c), centerOf(cell.r)).setVisible(true);
    this.redrawHints();
    this.bridge.onTileSelected?.();
  }

  private clearSelection(): void {
    this.selected = null;
    this.selRing?.setVisible(false);
    this.redrawHints();
  }

  // -------------------------------------------------------------------------
  // 提示层（可反应高亮 / 可交换目标）
  // -------------------------------------------------------------------------

  private redrawHints(): void {
    const g = this.hintGfx;
    if (!g || !this.alive) return;
    g.clear();

    // 当前棋盘上已经满足条件的反应： reactant 间连线 + 右上角小菱形标记
    const hints = this.bridge.getReactiveHints();
    for (const hint of hints) {
      const sub = SUBSTANCE_MAP[hint.cells.length ? (this.display[hint.cells[0].r]?.[hint.cells[0].c]?.species ?? '') : ''];
      void sub;
      for (let i = 0; i < hint.cells.length; i += 1) {
        const p = hint.cells[i];
        const cx = centerOf(p.c);
        const cy = centerOf(p.r);
        // 连线到相邻的同组反应物
        for (let j = i + 1; j < hint.cells.length; j += 1) {
          const q = hint.cells[j];
          if (Math.abs(p.r - q.r) + Math.abs(p.c - q.c) === 1) {
            g.lineStyle(2.5, 0xfbbf24, 0.32);
            g.beginPath();
            g.moveTo(cx, cy);
            g.lineTo(centerOf(q.c), centerOf(q.r));
            g.strokePath();
          }
        }
        g.fillStyle(0xfbbf24, 0.9);
        const dx = cx + 25;
        const dy = cy - 25;
        g.fillTriangle(dx, dy - 6, dx + 6, dy, dx, dy + 6);
        g.fillTriangle(dx, dy + 6, dx - 6, dy, dx, dy - 6);
      }
    }

    // 选中棋子后：高亮可以交换的有效相邻目标
    if (this.selected) {
      const s = this.selected;
      for (const d of [
        { r: -1, c: 0 },
        { r: 1, c: 0 },
        { r: 0, c: -1 },
        { r: 0, c: 1 }
      ]) {
        const q = { r: s.r + d.r, c: s.c + d.c };
        if (q.r < 0 || q.r >= SIZE || q.c < 0 || q.c >= SIZE) continue;
        const preview = this.bridge.previewSwap(s, q);
        if (!preview.valid) continue;
        const cx = centerOf(q.c);
        const cy = centerOf(q.r);
        const color = preview.createsMatch ? 0x22d3ee : preview.reactions.length ? 0xfbbf24 : 0xa78bfa;
        g.lineStyle(3.5, color, 0.9);
        g.strokeRoundedRect(cx - 34, cy - 34, 68, 68, 16);
        if (preview.reactions.length) {
          g.fillStyle(0xfbbf24, 0.95);
          g.fillCircle(cx, cy - 39, 5);
        }
      }
    }

    // 键盘光标
    if (this.keyboardVisible) {
      const cx = centerOf(this.cursor.c);
      const cy = centerOf(this.cursor.r);
      g.lineStyle(2.5, 0x93c5fd, 0.95);
      g.strokeRoundedRect(cx - 36, cy - 36, 72, 72, 17);
      g.lineStyle(1.5, 0xf8fafc, 0.7);
      g.strokeRoundedRect(cx - 39, cy - 39, 78, 78, 19);
    }
  }

  // -------------------------------------------------------------------------
  // 环境覆盖层（热量 / 电荷）
  // -------------------------------------------------------------------------

  private updateEnvOverlay(): void {
    const g = this.overlayGfx;
    if (!g) return;
    g.clear();
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const t = this.temp[r]?.[c] ?? 20;
        const x = MARGIN + c * CELL + 5;
        const y = MARGIN + r * CELL + 5;
        if (t > 60) {
          const alpha = Math.min(0.42, 0.1 + (t - 60) / 900);
          g.fillStyle(0xff6b35, alpha);
          g.fillRoundedRect(x, y, CELL - 10, CELL - 10, 14);
        } else if (t < 0) {
          const alpha = Math.min(0.34, 0.08 + -t / 500);
          g.fillStyle(0x38bdf8, alpha);
          g.fillRoundedRect(x, y, CELL - 10, CELL - 10, 14);
        }
        const tile = this.display[r]?.[c];
        if (tile && tile.charge > 0) {
          g.fillStyle(0xfde047, 0.1 + tile.charge * 0.04);
          g.fillRoundedRect(x, y, CELL - 10, CELL - 10, 14);
          g.lineStyle(3, 0xfde047, 0.85);
          g.strokeRoundedRect(x + 1.5, y + 1.5, CELL - 13, CELL - 13, 13);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 交换与帧动画主流程
  // -------------------------------------------------------------------------

  private async attemptSwap(a: Pos, b: Pos): Promise<void> {
    if (this.busy || this.locked || !this.alive) return;
    this.busy = true;
    this.selected = null;
    this.selRing?.setVisible(false);
    this.hintGfx?.clear();

    const prefs = this.bridge.getPreferences?.() ?? { animSpeed: 1, shake: true };
    this.shakeEnabled = prefs.shake;
    const result = this.bridge.trySwap(a, b);
    if (!result.valid) {
      this.bridge.onInvalidSwap();
      await this.animateInvalidSwap(a, b);
      if (!this.alive) return;
      this.busy = false;
      this.redrawHints();
      return;
    }

    this.animSpeed = (result.frames.length > 8 ? 0.55 : 1) * prefs.animSpeed;
    await this.animateSwapSprites(a, b);
    if (!this.alive) return;

    for (let i = 0; i < result.frames.length; i += 1) {
      if (!this.alive) return;
      this.bridge.onFrameAction?.(i, result);
      const frame = result.frames[i];
      const delay = await this.renderFrame(frame);
      if (!this.alive) return;
      if (delay > 0) await wait(Math.round(delay * this.animSpeed));
    }
    this.animSpeed = 1;

    if (result.reshuffled) {
      await this.playReshuffle(result.finalGrid);
    } else if (JSON.stringify(this.display) !== JSON.stringify(result.finalGrid)) {
      await this.syncToSnapshot(result.finalGrid, false);
    }
    if (!this.alive) return;
    this.busy = false;
    this.redrawHints();
    this.bridge.onSwapResolved(result);
  }

  private shakeCam(duration: number, intensity: number): void {
    if (this.shakeEnabled) this.cameras.main.shake(duration, intensity);
  }

  private tweenP(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    const done = config.onComplete;
    return new Promise((resolve) => {
      if (!this.alive || !this.tweens) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (typeof done === 'function') (done as unknown as () => void)();
        resolve();
      };
      const rawDuration = typeof config.duration === 'number' ? config.duration : 160;
      const rawDelay = typeof config.delay === 'number' ? config.delay : 0;
      const duration = Math.max(30, Math.round(rawDuration * this.animSpeed));
      const delay = Math.round(rawDelay * this.animSpeed);
      this.tweens.add({
        ...config,
        duration,
        delay,
        onComplete: finish
      });
      // 兜底：低帧率环境下 tween 帧回调可能被拉长，用真实计时器保证连锁流程不被卡住
      window.setTimeout(finish, duration + delay + 55);
    });
  }

  private async animateInvalidSwap(a: Pos, b: Pos): Promise<void> {
    const ta = this.display[a.r]?.[a.c];
    const tb = this.display[b.r]?.[b.c];
    if (!ta || !tb) return;
    const sa = this.sprites.get(ta.uid)?.img;
    const sb = this.sprites.get(tb.uid)?.img;
    if (!sa || !sb) return;
    const ax = centerOf(a.c);
    const ay = centerOf(a.r);
    const bx = centerOf(b.c);
    const by = centerOf(b.r);
    await Promise.all([
      this.tweenP({ targets: sa, x: bx, y: by, duration: 85, ease: 'Sine.easeInOut' }),
      this.tweenP({ targets: sb, x: ax, y: ay, duration: 85, ease: 'Sine.easeInOut' })
    ]);
    if (!this.alive) return;
    await Promise.all([
      this.tweenP({ targets: sa, x: ax, y: ay, duration: 95, ease: 'Sine.easeInOut' }),
      this.tweenP({ targets: sb, x: bx, y: by, duration: 95, ease: 'Sine.easeInOut' })
    ]);
  }

  /** 视觉上交换两个棋子的精灵，并同步 display 快照（仅位置交换） */
  private async animateSwapSprites(a: Pos, b: Pos): Promise<void> {
    const ta = this.display[a.r][a.c];
    const tb = this.display[b.r][b.c];
    this.display[a.r][a.c] = tb;
    this.display[b.r][b.c] = ta;
    if (!ta || !tb) return;
    const sa = this.sprites.get(ta.uid)?.img;
    const sb = this.sprites.get(tb.uid)?.img;
    if (!sa || !sb) return;
    sa.setDepth(2.4);
    sb.setDepth(2.3);
    await Promise.all([
      this.tweenP({ targets: sa, x: centerOf(b.c), y: centerOf(b.r), duration: SWAP_MS, ease: 'Sine.easeInOut' }),
      this.tweenP({ targets: sb, x: centerOf(a.c), y: centerOf(a.r), duration: SWAP_MS, ease: 'Sine.easeInOut' })
    ]);
    if (sa.active) sa.setDepth(2);
    if (sb.active) sb.setDepth(2);
  }

  /** 按快照差分渲染一帧，返回需要等待的时长（ms） */
  private async renderFrame(frame: BoardFrame): Promise<number> {
    const next = frame.grid;
    const prev = this.display;
    const prevMap = new Map<number, { tile: TileSnapshot; r: number; c: number }>();
    const nextMap = new Map<number, { tile: TileSnapshot; r: number; c: number }>();
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const pt = prev[r]?.[c];
        if (pt) prevMap.set(pt.uid, { tile: pt, r, c });
        const nt = next[r]?.[c];
        if (nt) nextMap.set(nt.uid, { tile: nt, r, c });
      }
    }

    const tasks: Array<Promise<void>> = [];

    // 1) 被移除 / 被消耗的棋子
    for (const [uid, info] of prevMap) {
      if (nextMap.has(uid)) continue;
      const entry = this.sprites.get(uid);
      if (!entry) continue;
      const x = centerOf(info.c);
      const y = centerOf(info.r);
      this.burst(x, y, accentOf(info.tile.species), 5, 0.8);
      tasks.push(
        this.tweenP({
          targets: entry.img,
          alpha: 0,
          scaleX: entry.img.scaleX * 1.25,
          scaleY: entry.img.scaleY * 1.25,
          duration: 90,
          ease: 'Quad.easeIn',
          onComplete: () => entry.img.destroy()
        })
      );
      this.sprites.delete(uid);
    }

    // 2) 变形 / 移动 / 新增
    for (const [uid, info] of nextMap) {
      const nt = info.tile;
      const prevInfo = prevMap.get(uid);
      const entry = this.sprites.get(uid);
      const tx = centerOf(info.c);
      const ty = centerOf(info.r);

      if (entry && prevInfo && prevInfo.tile.species !== nt.species) {
        // 原子 / 反应物在格子内变形为新物质：旧精灵爆散，新精灵弹出
        const x = centerOf(prevInfo.c);
        const y = centerOf(prevInfo.r);
        const old = entry.img;
        this.burst(x, y, accentOf(prevInfo.tile.species), 6, 0.9);
        this.burst(x, y, accentOf(nt.species), 6, 0.9);
        old.destroy();
        this.sprites.delete(uid);
        const fresh = this.makeSprite(nt, info.r, info.c, false);
        if (fresh) {
          fresh.img.setPosition(tx, ty).setScale(BASE_SCALE * 0.4).setAlpha(0.2);
          this.tweens.add({
            targets: fresh.img,
            scaleX: BASE_SCALE,
            scaleY: BASE_SCALE,
            alpha: 1,
            duration: 170,
            ease: 'Back.easeOut'
          });
          this.glowFlash(x, y, accentOf(nt.species), 0.75, 260);
        }
      } else if (entry && prevInfo && (prevInfo.r !== info.r || prevInfo.c !== info.c)) {
        entry.species = nt.species;
        tasks.push(
          this.tweenP({
            targets: entry.img,
            x: tx,
            y: ty,
            duration: 105,
            ease: 'Cubic.easeOut'
          })
        );
      } else if (!entry) {
        // 新生成（下落补充 / 反应产物以外的补充）：从上方落下
        const fresh = this.makeSprite(nt, info.r, info.c, false);
        if (fresh) {
          fresh.img.setPosition(tx, ty - 56).setAlpha(0.85);
          tasks.push(
            this.tweenP({
              targets: fresh.img,
              x: tx,
              y: ty,
              alpha: 1,
              duration: 115,
              ease: 'Quad.easeOut'
            })
          );
        }
      }
    }

    this.display = cloneSnapshot(next);
    this.temp = frame.temp.map((row) => row.slice());
    this.updateEnvOverlay();
    this.playActionFx(frame.action);

    if (tasks.length) await Promise.all(tasks);
    // 基础位移动画已在 tasks 中等待完成；这里只追加少量停留时间给效果与反馈节奏
    switch (frame.action.kind) {
      case 'match':
        return 45;
      case 'reaction':
      case 'electric':
        return 85;
      case 'nuclear':
        return 110;
      case 'prop':
        return 50;
      default:
        return 0;
    }
  }

  // -------------------------------------------------------------------------
  // 效果播放
  // -------------------------------------------------------------------------

  private posOf(p: Pos): { x: number; y: number } {
    return { x: centerOf(p.c), y: centerOf(p.r) };
  }

  private burst(x: number, y: number, color: string, count: number, scale = 1): void {
    if (!this.alive) return;
    const tint = hexColorToInt(color);
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = (22 + Math.random() * 44) * scale;
      const spark = this.add
        .image(x, y, 'spark')
        .setDepth(7)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(16 * scale, 16 * scale);
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        scaleX: spark.scaleX * 0.2,
        scaleY: spark.scaleY * 0.2,
        duration: 260 + Math.random() * 220,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy()
      });
    }
  }

  private ringPulse(x: number, y: number, color: string, scale = 1, duration = 360): void {
    if (!this.alive) return;
    const img = this.add
      .image(x, y, 'shock')
      .setDepth(7)
      .setTint(hexColorToInt(color))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.12 * scale)
      .setAlpha(0.95);
    this.tweens.add({
      targets: img,
      scaleX: 2.6 * scale,
      scaleY: 2.6 * scale,
      alpha: 0,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => img.destroy()
    });
  }

  private glowFlash(x: number, y: number, color: string, scale = 1, duration = 260): void {
    if (!this.alive) return;
    const img = this.add
      .image(x, y, 'glow')
      .setDepth(6)
      .setTint(hexColorToInt(color))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(scale)
      .setAlpha(0.9);
    this.tweens.add({
      targets: img,
      scaleX: scale * 2.1,
      scaleY: scale * 2.1,
      alpha: 0,
      duration,
      ease: 'Quad.easeOut',
      onComplete: () => img.destroy()
    });
  }

  private floatText(x: number, y: number, text: string, color: string, size = 22, rise = 44, duration = 900): void {
    if (!this.alive) return;
    const label = this.add
      .text(x, y, text, {
        fontFamily: '"Microsoft YaHei", "Segoe UI", sans-serif',
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#050912',
        strokeThickness: 6,
        align: 'center'
      })
      .setOrigin(0.5)
      .setDepth(11);
    this.tweens.add({
      targets: label,
      y: y - rise,
      alpha: 0,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy()
    });
  }

  private flashChainText(text: string, color: string): void {
    if (!this.alive) return;
    const label = this.add
      .text(360, 34, text, {
        fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color,
        stroke: '#050912',
        strokeThickness: 8,
        align: 'center'
      })
      .setOrigin(0.5)
      .setDepth(12)
      .setScale(0.55)
      .setAlpha(0);
    this.tweens.add({
      targets: label,
      scaleX: 1.04,
      scaleY: 1.04,
      alpha: 1,
      duration: 130,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: label,
          y: 18,
          alpha: 0,
          delay: 360,
          duration: 280,
          onComplete: () => label.destroy()
        });
      }
    });
  }

  private drawTransientHeat(cells: Pos[], delta: number): void {
    if (!this.alive) return;
    const g = this.add.graphics().setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
    const color = delta >= 0 ? 0xff7a45 : 0x38bdf8;
    const alpha = Math.min(0.34, 0.1 + Math.abs(delta) / 900);
    g.fillStyle(color, alpha);
    for (const p of cells) {
      g.fillRoundedRect(MARGIN + p.c * CELL + 5, MARGIN + p.r * CELL + 5, CELL - 10, CELL - 10, 14);
    }
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 560,
      ease: 'Quad.easeOut',
      onComplete: () => g.destroy()
    });
    if (delta <= -100) {
      const c = cells[Math.floor(cells.length / 2)];
      if (c) {
        const { x, y } = this.posOf(c);
        this.burst(x, y, '#7dd3fc', 10, 1.1);
      }
    }
  }

  private drawLightning(eff: EffectEvent): void {
    if (!this.alive) return;
    const g = this.add.graphics().setDepth(8).setBlendMode(Phaser.BlendModes.ADD);
    const color = hexColorToInt(eff.palette ?? '#fde047');

    const jaggedPath = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segments = Math.max(3, Math.round(len / 18));
      const pts: Array<{ x: number; y: number }> = [from];
      for (let i = 1; i < segments; i += 1) {
        const t = i / segments;
        const jitter = (Math.random() - 0.5) * 22;
        pts.push({ x: from.x + dx * t + nx * jitter, y: from.y + dy * t + ny * jitter });
      }
      pts.push(to);
      g.lineStyle(8, color, 0.35);
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i].x, pts[i].y);
      g.strokePath();
      g.lineStyle(3, 0xffffff, 0.95);
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i].x, pts[i].y);
      g.strokePath();
    };

    if (eff.paths?.length) {
      for (const [a, b] of eff.paths) jaggedPath(this.posOf(a), this.posOf(b));
    } else if (eff.cells.length) {
      const first = this.posOf(eff.cells[0]);
      for (let i = 1; i < eff.cells.length; i += 1) jaggedPath(first, this.posOf(eff.cells[i]));
    }
    // 从每个带电格向外甩出电弧
    for (const p of eff.cells) {
      const from = this.posOf(p);
      for (let k = 0; k < 2; k += 1) {
        const angle = Math.random() * Math.PI * 2;
        jaggedPath(from, { x: from.x + Math.cos(angle) * 34, y: from.y + Math.sin(angle) * 34 });
      }
      this.burst(from.x, from.y, '#fde047', 8, 1.1);
      this.ringPulse(from.x, from.y, '#fde047', 0.75, 300);
    }
    this.cameras.main.flash(110, 253, 224, 71, false);
    this.shakeCam(120, 0.003);
    this.tweens.add({
      targets: g,
      alpha: 0,
      delay: 140,
      duration: 260,
      ease: 'Quad.easeOut',
      onComplete: () => g.destroy()
    });
  }

  private playEffect(eff: EffectEvent): void {
    if (!this.alive) return;
    const cells = eff.cells ?? [];
    const centerPos = eff.center ?? (cells.length ? cells[Math.floor(cells.length / 2)] : null);

    switch (eff.type) {
      case 'explosion': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        const scale = (eff.radius ?? 1) >= 2 ? 1.7 : 1.15;
        this.cameras.main.flash(150, 255, 190, 110, false);
        this.shakeCam(220, 0.008);
        this.glowFlash(x, y, '#ffb347', 2.4 * scale, 280);
        this.ringPulse(x, y, eff.palette ?? '#fb923c', 1.5 * scale, 400);
        this.ringPulse(x, y, '#fde68a', 0.9 * scale, 280);
        this.burst(x, y, '#fb923c', 15, 1.8);
        this.burst(x, y, '#fde68a', 8, 1.3);
        break;
      }
      case 'violent': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        this.cameras.main.flash(220, 255, 220, 180, false);
        this.shakeCam(420, 0.014);
        this.glowFlash(x, y, '#ff5747', 3.2, 320);
        this.ringPulse(x, y, '#ef4444', 2.1, 460);
        this.ringPulse(x, y, '#fb923c', 1.5, 360);
        this.ringPulse(x, y, '#fde68a', 0.9, 260);
        this.burst(x, y, '#ef4444', 20, 2.2);
        this.burst(x, y, '#fde68a', 10, 1.5);
        break;
      }
      case 'combustion': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        this.cameras.main.flash(110, 255, 180, 90, false);
        this.shakeCam(140, 0.004);
        this.glowFlash(x, y, '#f97316', 1.8, 250);
        this.ringPulse(x, y, '#f97316', 1.0, 320);
        this.burst(x, y, '#f97316', 11, 1.3);
        this.burst(x, y, '#fde68a', 5, 0.9);
        break;
      }
      case 'corrosion': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        this.ringPulse(x, y, '#4ade80', 1.0, 320);
        this.burst(x, y, '#4ade80', 10, 1.1);
        for (const p of cells) {
          const pc = this.posOf(p);
          this.burst(pc.x, pc.y, '#86efac', 4, 0.8);
        }
        if (eff.label) this.floatText(x, y - 32, eff.label, '#86efac', 18, 34, 760);
        break;
      }
      case 'neutralization': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        this.glowFlash(x, y, '#5eead4', 1.3, 280);
        this.ringPulse(x, y, '#2dd4bf', 0.95, 320);
        this.burst(x, y, '#99f6e4', 9, 1.0);
        break;
      }
      case 'disproportionation': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        this.glowFlash(x, y, '#fde68a', 1.35, 300);
        this.ringPulse(x, y, '#facc15', 1.0, 340);
        this.burst(x, y, '#fde047', 9, 1.0);
        this.burst(x, y, '#a3e635', 5, 0.85);
        break;
      }
      case 'synthesis': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        this.glowFlash(x, y, '#38bdf8', 1.4, 300);
        this.ringPulse(x, y, '#38bdf8', 0.95, 330);
        this.burst(x, y, '#7dd3fc', 8, 1.0);
        break;
      }
      case 'nuclear-fission':
      case 'nuclear-fusion': {
        if (!centerPos) break;
        const { x, y } = this.posOf(centerPos);
        const fusion = eff.type === 'nuclear-fusion';
        this.cameras.main.flash(fusion ? 280 : 200, fusion ? 200 : 255, fusion ? 250 : 210, 255, false);
        this.shakeCam(fusion ? 600 : 440, fusion ? 0.02 : 0.014);
        const rings = fusion ? 3 : 2;
        for (let i = 0; i < rings; i += 1) {
          this.time.delayedCall(i * 80, () => {
            this.ringPulse(x, y, fusion ? '#67e8f9' : '#fb923c', 2.6 + i * 0.9, 540);
          });
        }
        this.glowFlash(x, y, fusion ? '#cffafe' : '#fed7aa', 4.2, 460);
        this.burst(x, y, fusion ? '#67e8f9' : '#fb923c', 22, 2.8);
        this.burst(x, y, '#ffffff', 10, 2.0);
        this.floatText(360, 320, fusion ? '核聚变 · FUSION' : '核裂变 · FISSION', fusion ? '#a5f3fc' : '#fdba74', 30, 26, 1200);
        break;
      }
      default:
        break;
    }

    if (eff.type === 'heatwave') {
      this.drawTransientHeat(eff.cells, eff.delta ?? 0);
    }
    if (eff.type === 'lightning') {
      // 由 action 统一处理（含 paths）
    }
    if (eff.type === 'bond') {
      if (centerPos) {
        const { x, y } = this.posOf(centerPos);
        this.ringPulse(x, y, eff.palette ?? '#22d3ee', 0.85, 320);
        this.burst(x, y, eff.palette ?? '#22d3ee', 10, 1.0);
        if (eff.label) this.floatText(x, y - 30, eff.label, '#a5f3fc', 17, 32, 780);
      }
    }
    if (eff.type === 'prop') {
      if (centerPos) {
        const { x, y } = this.posOf(centerPos);
        this.ringPulse(x, y, eff.palette ?? '#fbbf24', 0.8, 300);
        this.burst(x, y, '#fbbf24', 8, 0.9);
        if (eff.label) this.floatText(x, y - 30, eff.label, '#fde68a', 17, 30, 760);
      }
    }
  }

  private playActionFx(action: FrameAction): void {
    if (!this.alive) return;
    if (action.kind === 'settle') return;

    if (action.kind === 'match') {
      if (action.combo >= 2) this.flashChainText(`COMBO ×${action.combo}`, '#67e8f9');
      for (const group of action.groups) {
        const centerCell = group.cells[Math.floor(group.cells.length / 2)];
        const { x, y } = this.posOf(centerCell);
        if (group.productSpecies) {
          const sub = SUBSTANCE_MAP[group.productSpecies];
          this.floatText(
            x,
            y - 26,
            `${sub?.nameZh ?? group.productSpecies} ${sub?.displayFormula ?? ''} ×${group.productCount}`,
            sub?.accent ?? '#67e8f9',
            18,
            34,
            860
          );
        } else if (group.cleared.length) {
          if (group.heat) this.floatText(x, y - 26, `+${group.heat}°C`, '#fdba74', 18, 32, 760);
          else if (group.charge) this.floatText(x, y - 26, `电子释放 ×${group.charge}`, '#fde047', 17, 32, 760);
        }
      }
      for (const eff of action.effects) this.playEffect(eff);
      return;
    }

    if (action.kind === 'reaction' || action.kind === 'electric' || action.kind === 'nuclear') {
      const round = action.round;
      if (action.kind === 'electric') {
        this.flashChainText(round >= 2 ? `CHAIN ×${round}` : 'ELECTRIC ×1', '#fde047');
        for (const eff of action.effects) {
          if (eff.type === 'lightning') this.drawLightning(eff);
          else this.playEffect(eff);
        }
        return;
      }
      if (action.kind === 'nuclear') {
        this.flashChainText(round >= 2 ? `CHAIN ×${round}` : 'REACTION ×1', '#a5f3fc');
        for (const eff of action.effects) this.playEffect(eff);
        return;
      }
      this.flashChainText(round >= 2 ? `CHAIN ×${round}` : 'REACTION ×1', '#fdba74');
      for (const eff of action.effects) this.playEffect(eff);
      return;
    }

    if (action.kind === 'prop') {
      for (const eff of action.effects) this.playEffect(eff);
      this.floatText(360, 320, action.detail, '#fde68a', 19, 28, 900);
    }
  }

  // -------------------------------------------------------------------------
  // 洗牌与同步
  // -------------------------------------------------------------------------

  private async playReshuffle(finalGrid: BoardSnapshot): Promise<void> {
    const imgs = [...this.sprites.values()].map((e) => e.img);
    this.sprites.clear();
    await Promise.all(
      imgs.map((img) =>
        this.tweenP({
          targets: img,
          alpha: 0,
          scaleX: img.scaleX * 0.6,
          scaleY: img.scaleY * 0.6,
          duration: 170,
          ease: 'Quad.easeIn',
          onComplete: () => img.destroy()
        })
      )
    );
    if (!this.alive) return;
    this.cameras.main.flash(180, 34, 211, 238, false);
    this.display = cloneSnapshot(finalGrid);
    this.buildInitialSprites();
    await wait(360);
  }

  private async syncToSnapshot(snapshot: BoardSnapshot, intro: boolean): Promise<void> {
    const imgs = [...this.sprites.values()].map((e) => e.img);
    this.sprites.clear();
    for (const img of imgs) img.destroy();
    this.display = cloneSnapshot(snapshot);
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const tile = this.display[r]?.[c];
        if (tile) this.makeSprite(tile, r, c, intro);
      }
    }
    this.updateEnvOverlay();
  }
}
