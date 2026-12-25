/**
 * 棋盘贴图：全部使用 Canvas 动态绘制生成（无外部图片）。
 * - 元素：原子核风格圆球 + 元素符号 + 原子序数；
 * - 分子 / 化合物：按组成绘制真实的原子连接结构（H₂O 弯曲、CO₂ 直线、NH₃ 三角锥…），而不是只写化学式；
 * - 特殊道具：各自独立的图标（点火、高温、低温、电荷、裂变、聚变、催化剂）。
 */
import Phaser from 'phaser';
import { ELEMENT_VISUALS } from '../data/elements';
import { SUBSTANCES } from '../data/substances';
import type { Substance } from '../core/chemistry/types';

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

function drawBase(ctx: CanvasRenderingContext2D, accent: string, variant: 'element' | 'molecule' | 'special'): void {
  ctx.save();
  ctx.shadowColor = rgba(accent, variant === 'special' ? 0.55 : 0.7);
  ctx.shadowBlur = 20;
  roundRectPath(ctx, 10, 10, 140, 140, 30);
  const gradient = ctx.createLinearGradient(0, 10, 0, 150);
  gradient.addColorStop(0, mix(accent, '#0c1626', variant === 'element' ? 0.66 : 0.78));
  gradient.addColorStop(0.55, mix(accent, '#0a1322', variant === 'element' ? 0.8 : 0.86));
  gradient.addColorStop(1, mix(accent, '#05090f', variant === 'element' ? 0.88 : 0.92));
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();

  roundRectPath(ctx, 11.5, 11.5, 137, 137, 29);
  ctx.lineWidth = variant === 'element' ? 3.4 : 3;
  ctx.strokeStyle = rgba(accent, variant === 'element' ? 0.9 : 0.72);
  ctx.stroke();

  if (variant === 'special') {
    ctx.save();
    roundRectPath(ctx, 19, 19, 122, 122, 22);
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(accent, 0.4);
    ctx.stroke();
    ctx.restore();
  }

  // 顶部高光
  ctx.save();
  roundRectPath(ctx, 12, 12, 136, 136, 29);
  ctx.clip();
  const gloss = ctx.createLinearGradient(0, 10, 0, 76);
  gloss.addColorStop(0, 'rgba(255,255,255,0.16)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(10, 10, 140, 72);
  ctx.restore();
}

function drawAtom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  symbol: string,
  color: string,
  fontSize?: number
): void {
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r);
  g.addColorStop(0, mix(color, '#ffffff', 0.25));
  g.addColorStop(0.6, mix(color, '#0b1424', 0.55));
  g.addColorStop(1, mix(color, '#050a12', 0.82));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.strokeStyle = rgba(color, 0.95);
  ctx.stroke();

  ctx.font = `800 ${fontSize ?? Math.round(r * 1.05)}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 4;
  ctx.fillText(symbol, x, y + 1);
  ctx.restore();
}

function drawElement(ctx: CanvasRenderingContext2D, sub: Substance): void {
  const color = sub.accent;
  // 电子轨道
  ctx.save();
  ctx.translate(80, 82);
  ctx.rotate(-0.5);
  ctx.strokeStyle = rgba(color, 0.32);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 56, 20, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(1.05);
  ctx.beginPath();
  ctx.ellipse(0, 0, 56, 20, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = rgba('#ffffff', 0.85);
  ctx.beginPath();
  ctx.arc(52, 4, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = rgba(color, 0.85);
  ctx.shadowBlur = 16;
  drawAtom(ctx, 80, 82, 39, sub.id, color, sub.id.length > 1 ? 42 : 50);
  ctx.restore();

  ctx.font = '700 19px Consolas, "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = rgba(color, 0.95);
  ctx.fillText(String(sub.atomicNumber ?? ''), 25, 22);

  // 右下角小标签：原子态
  ctx.font = '600 15px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.fillText(sub.tags?.includes('rare') ? '稀有' : '原子', 128, 137);

  if (sub.tags?.includes('rare')) {
    ctx.beginPath();
    ctx.arc(28, 132, 4, 0, Math.PI * 2);
    ctx.fillStyle = rgba(color, 0.95);
    ctx.fill();
  }
}

interface AtomNode {
  el: string;
  x: number;
  y: number;
  r: number;
}

function buildAtomGraph(sub: Substance): { atoms: AtomNode[]; bonds: Array<[number, number]>; fallback: boolean } {
  const comp = sub.composition;
  const elements = Object.keys(comp);
  const total = Object.values(comp).reduce((s, n) => s + n, 0);
  const center = { x: 80, y: 94 };

  if (total <= 1 || elements.length === 0) {
    // 单原子：直接显示
    const el = elements[0] ?? sub.id;
    return {
      atoms: [{ el, x: center.x, y: center.y, r: 24 }],
      bonds: [],
      fallback: false
    };
  }

  // 双原子没有 hub：两个原子左右排列
  if (total === 2 && elements.length === 2) {
    const [a, b] = elements;
    const ra = 15;
    return {
      atoms: [
        { el: a, x: center.x - 22, y: center.y - 2, r: ra },
        { el: b, x: center.x + 22, y: center.y - 2, r: ra }
      ],
      bonds: [[0, 1]],
      fallback: false
    };
  }
  if (total === 2 && elements.length === 1) {
    const el = elements[0];
    return {
      atoms: [
        { el, x: center.x - 19, y: center.y - 2, r: 16 },
        { el, x: center.x + 19, y: center.y - 2, r: 16 }
      ],
      bonds: [[0, 1]],
      fallback: false
    };
  }

  // 原子数过多（H₂SO₄ / 盐类等）：使用化学式主体 + 原子点装饰，避免过密无法辨认
  if (total > 6) {
    return { atoms: [], bonds: [], fallback: true };
  }

  const hubEl = sub.visual?.hub ?? elements.find((el) => el !== 'H') ?? elements[0];
  const hubCount = comp[hubEl] ?? 1;
  const hubAtom = { el: hubEl, x: center.x, y: center.y, r: 17 };
  const satellites: Array<{ el: string; count: number }> = [];
  for (const el of elements) {
    const n = comp[el] - (el === hubEl ? hubCount : 0);
    if (n > 0) satellites.push({ el, count: n });
  }
  const satList: string[] = [];
  for (const s of satellites) for (let i = 0; i < s.count; i += 1) satList.push(s.el);
  // 把较小的 H 放在最后（外侧），保持视觉对称
  satList.sort((a, b) => (a === 'H' ? 1 : 0) - (b === 'H' ? 1 : 0));

  const atoms: AtomNode[] = [{ ...hubAtom }];
  const bonds: Array<[number, number]> = [];
  const n = satList.length;
  const layout = sub.visual?.layout ?? 'hub';
  const radius = n <= 2 ? 34 : n === 3 ? 32 : 29;

  if (n === 1) {
    atoms.push({ el: satList[0], x: center.x + 33, y: center.y, r: 14 });
    bonds.push([0, 1]);
  } else if (layout === 'bent' && n === 2) {
    const angles = [215, 325].map((deg) => (deg * Math.PI) / 180);
    for (let i = 0; i < n; i += 1) {
      atoms.push({
        el: satList[i],
        x: center.x + Math.cos(angles[i]) * radius,
        y: center.y + Math.sin(angles[i]) * radius * 0.82,
        r: 12
      });
      bonds.push([0, i + 1]);
    }
  } else if (layout === 'linear') {
    const offsets = n === 2 ? [-1, 1] : n === 3 ? [-1.15, 0, 1.15] : [-1, 1, -1, 1, -1, 1].slice(0, n);
    for (let i = 0; i < n; i += 1) {
      atoms.push({
        el: satList[i],
        x: center.x + offsets[i] * radius,
        y: center.y,
        r: n <= 2 ? 14 : 11
      });
      bonds.push([0, i + 1]);
    }
  } else {
    const start = (200 * Math.PI) / 180;
    for (let i = 0; i < n; i += 1) {
      const angle = layout === 'triangular' ? ((-90 + (360 / 3) * i + 90) * Math.PI) / 180 : start + (Math.PI * 2 * i) / n;
      atoms.push({
        el: satList[i],
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius * 0.92,
        r: 12
      });
      bonds.push([0, i + 1]);
    }
  }
  return { atoms, bonds, fallback: false };
}

function drawMolecule(ctx: CanvasRenderingContext2D, sub: Substance): void {
  const accent = sub.accent;
  const graph = buildAtomGraph(sub);

  // 顶部化学式小标
  ctx.font = '700 19px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = rgba(accent, 0.92);
  ctx.fillText(sub.displayFormula, 22, 18);

  // 右下角类别点
  ctx.beginPath();
  ctx.arc(132, 130, 4, 0, Math.PI * 2);
  ctx.fillStyle = rgba(accent, 0.8);
  ctx.fill();

  if (graph.fallback) {
    // 复杂物质：化学式为主体 + 原子环
    ctx.save();
    ctx.strokeStyle = rgba(accent, 0.25);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(80, 94, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(80, 94, 36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.font = `800 ${sub.displayFormula.length > 5 ? 30 : 36}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.shadowColor = rgba(accent, 0.9);
    ctx.shadowBlur = 12;
    ctx.fillText(sub.displayFormula, 80, 94);
    ctx.restore();
    return;
  }

  // 化学键
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
  ctx.lineWidth = 5;
  for (const [a, b] of graph.bonds) {
    const na = graph.atoms[a];
    const nb = graph.atoms[b];
    const dx = nb.x - na.x;
    const dy = nb.y - na.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const x1 = na.x + ux * (na.r - 1);
    const y1 = na.y + uy * (na.r - 1);
    const x2 = nb.x - ux * (nb.r - 1);
    const y2 = nb.y - uy * (nb.r - 1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    // 双键第二条线（CO₂ / O₂ 等）
    if (sub.id === 'CO2' || sub.id === 'O2') {
      const nx = -uy * 4;
      const ny = ux * 4;
      ctx.beginPath();
      ctx.moveTo(x1 + nx, y1 + ny);
      ctx.lineTo(x2 + nx, y2 + ny);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 原子
  for (const atom of graph.atoms) {
    const color = ELEMENT_VISUALS[atom.el]?.color ?? accent;
    const fs = atom.r >= 16 ? Math.round(atom.r * 1.05) : Math.round(atom.r * 1.15);
    drawAtom(ctx, atom.x, atom.y, atom.r, atom.el, color, fs);
  }
}

function drawPropIcon(ctx: CanvasRenderingContext2D, sub: Substance): void {
  const accent = sub.accent;
  const cx = 80;
  const cy = 76;
  const icon = sub.visual?.icon ?? 'default';

  ctx.save();
  ctx.translate(cx, cy);

  if (icon === 'flame') {
    const g = ctx.createRadialGradient(0, 10, 2, 0, 0, 46);
    g.addColorStop(0, '#fff7ed');
    g.addColorStop(0.35, '#fdba74');
    g.addColorStop(0.75, '#f97316');
    g.addColorStop(1, 'rgba(239,68,68,0.1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.bezierCurveTo(20, -18, 36, 0, 24, 24);
    ctx.bezierCurveTo(14, 42, -18, 44, -26, 22);
    ctx.bezierCurveTo(-32, 4, -12, -6, -10, -22);
    ctx.bezierCurveTo(-4, -12, 4, -20, 0, -44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(0, 18, 10, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'heat') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const dx of [-24, 0, 24]) {
      ctx.beginPath();
      ctx.moveTo(dx, 26);
      ctx.quadraticCurveTo(dx - 12, 8, dx, -4);
      ctx.quadraticCurveTo(dx + 12, -16, dx, -32);
      ctx.stroke();
    }
    ctx.fillStyle = rgba('#fef08a', 0.9);
    ctx.beginPath();
    ctx.arc(0, 24, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'cold') {
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI * 2 * i) / 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 38);
      ctx.stroke();
      const bx = Math.cos(a) * 26;
      const by = Math.sin(a) * 26;
      for (const s of [-0.6, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a + s) * 11, by + Math.sin(a + s) * 11);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'charge') {
    ctx.fillStyle = '#fde047';
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(8, -46);
    ctx.lineTo(-24, 4);
    ctx.lineTo(-2, 4);
    ctx.lineTo(-10, 46);
    ctx.lineTo(26, -8);
    ctx.lineTo(4, -8);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'fission') {
    // 三叶辐射标志
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    for (let i = 0; i < 3; i += 1) {
      const base = (Math.PI * 2 * i) / 3 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 42, base - 0.5, base + 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1b1206';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'fusion') {
    // 星芒
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8 - Math.PI / 2;
      const r = i % 2 === 0 ? 44 : 16;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'catalyst') {
    ctx.strokeStyle = rgba(accent, 0.4);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.stroke();
    drawAtom(ctx, 0, 0, 30, 'Fe', accent, 30);
    // 小星点表示催化活性位
    for (let i = 0; i < 4; i += 1) {
      const a = (Math.PI * 2 * i) / 4 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 46, Math.sin(a) * 46, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fef3c7';
      ctx.fill();
    }
  } else {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 底部中文名称
  ctx.font = '700 18px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  ctx.fillText(sub.nameZh, 80, 147);
}

function createTileTexture(scene: Phaser.Scene, sub: Substance): void {
  const key = `tile-${sub.id}`;
  if (scene.textures.exists(key)) return;
  const size = 160;
  const tex = scene.textures.createCanvas(key, size, size);
  if (!tex) return;
  const ctx = tex.getContext();

  if (sub.category === 'special' || sub.category === 'catalyst') {
    drawBase(ctx, sub.accent, 'special');
    drawPropIcon(ctx, sub);
  } else if (sub.category === 'element') {
    drawBase(ctx, sub.accent, 'element');
    drawElement(ctx, sub);
  } else {
    drawBase(ctx, sub.accent, 'molecule');
    drawMolecule(ctx, sub);
  }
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

function createShockTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('shock')) return;
  const size = 256;
  const tex = scene.textures.createCanvas('shock', size, size);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,0.8)';
  ctx.shadowBlur = 14;
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  tex.refresh();
}

function createGlowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('glow')) return;
  const size = 128;
  const tex = scene.textures.createCanvas('glow', size, size);
  if (!tex) return;
  const ctx = tex.getContext();
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.4)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  tex.refresh();
}

export function ensureBoardTextures(scene: Phaser.Scene): void {
  for (const sub of SUBSTANCES) createTileTexture(scene, sub);
  createSparkTexture(scene);
  createRingTexture(scene);
  createShockTexture(scene);
  createGlowTexture(scene);
}

export function hexColorToInt(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (r << 16) | (g << 8) | b;
}
