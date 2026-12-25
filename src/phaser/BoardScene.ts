/**
 * Phaser 3 棋盘场景：负责 8×8 棋盘的渲染、鼠标 / 触摸输入与全部棋盘动画
 * （交换、消除爆裂、下落补充、无效回退、死局洗牌、反应光效）。
 * 所有规则判定由 core/board 与 GameController 完成，本文件只做表现层。
 */
import Phaser from 'phaser';
import { isAdjacent, samePos, type CascadeStep, type Grid, type Pos } from '../core/board';
import type { ReactionEvent } from '../core/chemistry/engine';
import { ELEMENT_VISUALS } from '../data/elements';
import { ensureBoardTextures, hexColorToInt } from './textures';
import type { BoardBridge } from './types';

const SIZE = 8;
const CELL = 80;
const MARGIN = 40;
const TILE_SIZE = 76;
const SWAP_MS = 135;

function centerOf(index: number): number {
  return MARGIN + index * CELL + CELL / 2;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export class BoardScene extends Phaser.Scene {
  private readonly bridge: BoardBridge;
  private sprites: Array<Array<Phaser.GameObjects.Image | null>> = [];
  private selected: Pos | null = null;
  private selRing: Phaser.GameObjects.Image | null = null;
  private busy = false;
  private locked = false;
  private alive = true;
  private pointerStart: { x: number; y: number; cell: Pos | null } | null = null;

  constructor(bridge: BoardBridge) {
    super({ key: 'BoardScene' });
    this.bridge = bridge;
  }

  create(): void {
    this.alive = true;
    this.busy = false;
    this.locked = false;
    this.selected = null;
    ensureBoardTextures(this);
    this.cameras.main.setBackgroundColor('#0a1120');
    this.drawBackdrop();

    this.sprites = Array.from({ length: SIZE }, () => new Array<Phaser.GameObjects.Image | null>(SIZE).fill(null));
    this.buildFromGrid(this.bridge.getGrid());

    this.selRing = this.add
      .image(0, 0, 'ring')
      .setDisplaySize(90, 90)
      .setDepth(4)
      .setVisible(false);
    this.tweens.add({
      targets: this.selRing,
      alpha: { from: 0.55, to: 1 },
      duration: 480,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.pointerStart = { x: pointer.x, y: pointer.y, cell: this.pointerToCell(pointer.x, pointer.y) };
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      this.handlePointerUp(pointer);
    });

    this.events.once('shutdown', () => {
      this.alive = false;
      this.sprites = [];
      this.selected = null;
    });
  }

  /** 覆盖层（实验台 / 暂停）显示时锁定输入并暂停动画时间轴 */
  setOverlayOpen(open: boolean): void {
    this.locked = open;
    if (open) {
      this.clearSelection();
      this.scene.pause();
    } else {
      this.scene.resume();
    }
  }

  // -------------------------------------------------------------------------
  // 渲染基础
  // -------------------------------------------------------------------------

  private drawBackdrop(): void {
    const g = this.add.graphics();
    g.setDepth(0);
    g.fillStyle(0x0b1426, 1);
    g.fillRoundedRect(12, 12, 696, 696, 30);
    g.lineStyle(2, 0x1d3a5c, 0.85);
    g.strokeRoundedRect(12, 12, 696, 696, 30);
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        g.fillStyle(0x101d33, 0.72);
        g.fillRoundedRect(MARGIN + c * CELL + 5, MARGIN + r * CELL + 5, CELL - 10, CELL - 10, 14);
        g.lineStyle(1, 0x1b3350, 0.5);
        g.strokeRoundedRect(MARGIN + c * CELL + 5, MARGIN + r * CELL + 5, CELL - 10, CELL - 10, 14);
      }
    }
  }

  private makeSprite(r: number, c: number, symbol: string, withIntro = false): Phaser.GameObjects.Image {
    const img = this.add
      .image(centerOf(c), centerOf(r), `tile-${symbol}`)
      .setDisplaySize(TILE_SIZE, TILE_SIZE)
      .setDepth(2);
    img.setData('symbol', symbol);
    if (withIntro) {
      const baseX = img.scaleX;
      const baseY = img.scaleY;
      img.setScale(baseX * 0.6, baseY * 0.6).setAlpha(0);
      this.tweens.add({
        targets: img,
        scaleX: baseX,
        scaleY: baseY,
        alpha: 1,
        duration: 260,
        delay: (r + c) * 18,
        ease: 'Back.easeOut'
      });
    }
    return img;
  }

  private buildFromGrid(grid: Grid, withIntro = true): void {
    for (const row of this.sprites) {
      for (const sprite of row) sprite?.destroy();
    }
    this.sprites = Array.from({ length: SIZE }, () => new Array<Phaser.GameObjects.Image | null>(SIZE).fill(null));
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const symbol = grid[r]?.[c];
        if (symbol) this.sprites[r][c] = this.makeSprite(r, c, symbol, withIntro);
      }
    }
  }

  /** 让精灵表与逻辑棋盘完全一致（容错同步） */
  private syncSprites(grid: Grid): void {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const symbol = grid[r][c];
        let sprite = this.sprites[r][c];
        if (!symbol) {
          sprite?.destroy();
          this.sprites[r][c] = null;
          continue;
        }
        if (sprite && sprite.getData('symbol') !== symbol) {
          sprite.destroy();
          sprite = null;
        }
        if (!sprite) {
          sprite = this.makeSprite(r, c, symbol, false);
          this.sprites[r][c] = sprite;
        }
        sprite.setPosition(centerOf(c), centerOf(r)).setAlpha(1).setDisplaySize(TILE_SIZE, TILE_SIZE).setDepth(2);
      }
    }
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
      // 滑动操作：按滑动方向与起点格子计算相邻目标
      const from = start.cell;
      if (!from) return;
      const dir: Pos =
        Math.abs(dx) > Math.abs(dy) ? { r: 0, c: dx > 0 ? 1 : -1 } : { r: dy > 0 ? 1 : -1, c: 0 };
      const to: Pos = { r: from.r + dir.r, c: from.c + dir.c };
      if (to.r < 0 || to.r >= SIZE || to.c < 0 || to.c >= SIZE) return;
      this.clearSelection();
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

  private select(cell: Pos): void {
    this.selected = cell;
    this.selRing?.setPosition(centerOf(cell.c), centerOf(cell.r)).setVisible(true);
    this.bridge.onTileSelected?.();
  }

  private clearSelection(): void {
    this.selected = null;
    this.selRing?.setVisible(false);
  }

  // -------------------------------------------------------------------------
  // 交换与动画主流程
  // -------------------------------------------------------------------------

  private async attemptSwap(a: Pos, b: Pos): Promise<void> {
    if (this.busy || this.locked || !this.alive) return;
    this.busy = true;
    this.clearSelection();

    const result = this.bridge.trySwap(a, b);
    if (!result.valid) {
      this.bridge.onInvalidSwap();
      await this.animateSwapSprites(a, b);
      if (!this.alive) return;
      await this.animateSwapSprites(a, b);
      this.busy = false;
      return;
    }

    await this.animateSwapSprites(a, b);
    if (!this.alive) return;

    for (const step of result.steps) {
      await this.playStep(step);
      if (!this.alive) return;
    }

    if (result.reshuffled) {
      await this.playReshuffle(result.finalGrid);
      if (!this.alive) return;
    }

    this.syncSprites(result.finalGrid);
    this.busy = false;
    this.bridge.onMoveResolved(result);

    if (result.reactions.length) {
      this.playReactionFx(result.reactions, result.chainLinks > 0);
    }
  }

  private tweenP(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    const done = config.onComplete;
    return new Promise((resolve) => {
      if (!this.alive || !this.tweens) {
        resolve();
        return;
      }
      this.tweens.add({
        ...config,
        onComplete: () => {
          if (typeof done === 'function') (done as unknown as () => void)();
          resolve();
        }
      });
    });
  }

  /** 交换两个精灵的位置并同步精灵表（不改变逻辑棋盘） */
  private async animateSwapSprites(a: Pos, b: Pos): Promise<void> {
    const sa = this.sprites[a.r][a.c];
    const sb = this.sprites[b.r][b.c];
    if (!sa || !sb) return;
    const ax = sa.x;
    const ay = sa.y;
    const bx = sb.x;
    const by = sb.y;
    this.sprites[a.r][a.c] = sb;
    this.sprites[b.r][b.c] = sa;
    await Promise.all([
      this.tweenP({ targets: sa, x: bx, y: by, duration: SWAP_MS, ease: 'Sine.easeInOut' }),
      this.tweenP({ targets: sb, x: ax, y: ay, duration: SWAP_MS, ease: 'Sine.easeInOut' })
    ]);
  }

  private async playStep(step: CascadeStep): Promise<void> {
    // 1) 消除：放大淡出 + 粒子爆裂
    const clearTasks: Array<Promise<void>> = [];
    for (const tile of step.cleared) {
      const img = this.sprites[tile.r][tile.c];
      this.sprites[tile.r][tile.c] = null;
      if (!img) continue;
      const color = ELEMENT_VISUALS[tile.symbol]?.color ?? '#22d3ee';
      this.burst(centerOf(tile.c), centerOf(tile.r), color, 7, 1);
      clearTasks.push(
        this.tweenP({
          targets: img,
          scaleX: img.scaleX * 1.18,
          scaleY: img.scaleY * 1.18,
          alpha: 0,
          duration: 135,
          ease: 'Quad.easeIn',
          onComplete: () => img.destroy()
        })
      );
    }
    await Promise.all(clearTasks);
    if (!this.alive) return;
    if (!step.falls.length && !step.spawned.length) return;
    await wait(20);

    // 2) 下落与补充：先登记所有目标位置，再统一补间
    const moving: Array<{ img: Phaser.GameObjects.Image; to: Pos; duration: number; delay: number; ease: string }> = [];

    const fallImgs = step.falls.map((f) => ({ fall: f, img: this.sprites[f.from.r][f.from.c] }));
    for (const { fall } of fallImgs) this.sprites[fall.from.r][fall.from.c] = null;
    for (const { fall, img } of fallImgs) {
      if (!img) continue;
      this.sprites[fall.to.r][fall.to.c] = img;
      moving.push({
        img,
        to: fall.to,
        duration: 150 + (fall.to.r - fall.from.r) * 26,
        delay: 0,
        ease: 'Quad.easeIn'
      });
    }

    const spawnedPerCol = new Map<number, number>();
    for (const spawn of step.spawned) {
      const indexInCol = spawnedPerCol.get(spawn.c) ?? 0;
      spawnedPerCol.set(spawn.c, indexInCol + 1);
      const startX = centerOf(spawn.c);
      // 从棋盘上方依次落入（同一列多出的元素排在更高处）
      const startY = -70 - indexInCol * CELL;
      const img = this.add
        .image(startX, startY, `tile-${spawn.symbol}`)
        .setDisplaySize(TILE_SIZE, TILE_SIZE)
        .setDepth(2)
        .setAlpha(0.96);
      img.setData('symbol', spawn.symbol);
      this.sprites[spawn.r][spawn.c] = img;
      moving.push({
        img,
        to: { r: spawn.r, c: spawn.c },
        duration: 190 + spawn.r * 22,
        delay: (spawnedPerCol.get(spawn.c)! - 1) * 40,
        ease: 'Quad.easeOut'
      });
    }

    if (!moving.length) return;
    await Promise.all(
      moving.map((m) =>
        this.tweenP({
          targets: m.img,
          x: centerOf(m.to.c),
          y: centerOf(m.to.r),
          duration: m.duration,
          delay: m.delay,
          ease: m.ease,
          onComplete: () => {
            m.img.setPosition(centerOf(m.to.c), centerOf(m.to.r));
          }
        })
      )
    );
  }

  private async playReshuffle(grid: Grid): Promise<void> {
    const all: Phaser.GameObjects.Image[] = [];
    for (const row of this.sprites) for (const s of row) if (s) all.push(s);
    this.sprites = Array.from({ length: SIZE }, () => new Array<Phaser.GameObjects.Image | null>(SIZE).fill(null));
    await Promise.all(
      all.map((img) =>
        this.tweenP({ targets: img, alpha: 0, scaleX: img.scaleX * 0.6, scaleY: img.scaleY * 0.6, duration: 180, ease: 'Quad.easeIn', onComplete: () => img.destroy() })
      )
    );
    if (!this.alive) return;
    this.cameras.main.flash(200, 34, 211, 238, false);
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        this.sprites[r][c] = this.makeSprite(r, c, grid[r][c], true);
      }
    }
    await wait(520);
  }

  // -------------------------------------------------------------------------
  // 粒子与反应光效
  // -------------------------------------------------------------------------

  private burst(x: number, y: number, color: string, count: number, scale = 1): void {
    if (!this.alive) return;
    const tint = hexColorToInt(color);
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 22 + Math.random() * 40 * scale;
      const spark = this.add
        .image(x, y, 'spark')
        .setDepth(6)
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
        duration: 260 + Math.random() * 200,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy()
      });
    }
  }

  private playReactionFx(events: ReactionEvent[], hasChain: boolean): void {
    if (!this.alive) return;
    const maxShown = Math.min(events.length, 4);
    for (let i = 0; i < maxShown; i += 1) {
      this.time.delayedCall(i * 230, () => {
        if (!this.alive) return;
        this.cameras.main.flash(230, 34, 211, 238, false);
        if (hasChain) this.cameras.main.shake(160, 0.0035);
        this.burst(360, 360, hasChain ? '#fbbf24' : '#22d3ee', 22, 1.6);
        this.burst(360, 360, '#38bdf8', 12, 2.2);
      });
    }
  }
}
