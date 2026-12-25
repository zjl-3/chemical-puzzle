/**
 * 棋盘贴图：全部用 Canvas 动态绘制生成，无需任何外部图片资源。
 * 统一色觉友好规范：颜色只作辅助，元素符号与原子序数始终显示。
 */
import Phaser from 'phaser';
import { ELEMENT_VISUALS } from '../data/elements';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 把 color 与 base 按 amount（0..1，amount 越大越接近 base）混合 */
function mix(color: string, base: string, amount: number): string {
  const [r1, g1, b1] = hexToRgb(color);
  const [r2, g2, b2] = hexToRgb(base);
  const r = Math.round(r1 + (r2 - r1) * amount);
  const g = Math.round(g1 + (g2 - g1) * amount);
  const b = Math.round(b1 + (b2 - b1) * amount);
  return `rgb(${r}, ${g}, ${b})`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function createTileTexture(scene: Phaser.Scene, symbol: string, color: string, atomicNumber: number): void {
  const key = `tile-${symbol}`;
  if (scene.textures.exists(key)) return;
  const size = 160;
  const tex = scene.textures.createCanvas(key, size, size);
  if (!tex) return;
  const ctx = tex.getContext();

  // 外发光 + 渐变底板
  ctx.save();
  ctx.shadowColor = rgba(color, 0.7);
  ctx.shadowBlur = 20;
  roundRectPath(ctx, 10, 10, 140, 140, 32);
  const gradient = ctx.createLinearGradient(0, 10, 0, 150);
  gradient.addColorStop(0, mix(color, '#0c1626', 0.68));
  gradient.addColorStop(0.55, mix(color, '#0a1322', 0.8));
  gradient.addColorStop(1, mix(color, '#05090f', 0.9));
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();

  // 边框
  roundRectPath(ctx, 11.5, 11.5, 137, 137, 30);
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = rgba(color, 0.86);
  ctx.stroke();

  // 顶部高光
  ctx.save();
  roundRectPath(ctx, 12, 12, 136, 136, 30);
  ctx.clip();
  const gloss = ctx.createLinearGradient(0, 10, 0, 74);
  gloss.addColorStop(0, 'rgba(255,255,255,0.17)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(10, 10, 140, 70);
  ctx.restore();

  // 内描边（提升立体感）
  roundRectPath(ctx, 21, 21, 118, 118, 22);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  // 元素符号（颜色差异用户可完全依赖符号识别）
  ctx.save();
  ctx.font = `800 ${symbol.length > 1 ? 62 : 82}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(symbol, 80, symbol.length > 1 ? 88 : 84);
  ctx.restore();

  // 原子序数（左上角）
  ctx.font = '700 20px Consolas, "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = rgba(color, 0.95);
  ctx.fillText(String(atomicNumber), 26, 22);

  // 右下角小圆点装饰
  ctx.beginPath();
  ctx.arc(131, 131, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = rgba(color, 0.85);
  ctx.fill();

  tex.refresh();
}

function createSparkTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('spark')) return;
  const size = 64;
  const tex = scene.textures.createCanvas('spark', size, size);
  if (!tex) return;
  const ctx = tex.getContext();
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  tex.refresh();
}

function createRingTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('ring')) return;
  const size = 160;
  const tex = scene.textures.createCanvas('ring', size, size);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.save();
  ctx.shadowColor = 'rgba(34, 211, 238, 0.9)';
  ctx.shadowBlur = 16;
  roundRectPath(ctx, 8, 8, 144, 144, 34);
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.95)';
  ctx.stroke();
  ctx.restore();
  tex.refresh();
}

export function ensureBoardTextures(scene: Phaser.Scene): void {
  for (const visual of Object.values(ELEMENT_VISUALS)) {
    createTileTexture(scene, visual.symbol, visual.color, visual.atomicNumber);
  }
  createSparkTexture(scene);
  createRingTexture(scene);
}

export function hexColorToInt(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (r << 16) | (g << 8) | b;
}
