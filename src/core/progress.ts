/**
 * 本地存档系统（LocalStorage）。
 * 保存：解锁关卡、各关成绩（星级/最佳分数）、图鉴解锁、设置、累计反应次数、上次游玩关卡。
 * 具有版本号（v2：移除旧版库存 / 实验台数据）、v1→v2 迁移、字段清洗与损坏存档恢复（备份原文到 .backup 键）。
 */
import type { SessionSnapshot } from './game/GameController';
import type { RunCounters } from './goals';

export const SAVE_KEY = 'chem-reaction-lab.save';
export const SAVE_VERSION = 2;
export const GRID_SIZE = 8;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LevelRecord {
  cleared: boolean;
  stars: number;
  bestScore: number;
}

export type AnimationSpeed = 'normal' | 'fast';

export interface GameSettings {
  sound: boolean;
  /** 演出速度：normal 标准 / fast 快速（缩短连锁动画等待） */
  animationSpeed: AnimationSpeed;
  /** 镜头震动开关（关闭可减少眩晕 / 适配 prefers-reduced-motion） */
  screenShake: boolean;
}

export interface SaveData {
  version: number;
  /** 已解锁的最高关卡编号（1..totalLevels） */
  unlockedLevel: number;
  /** 最近游玩的关卡（“继续游戏”入口） */
  lastLevel: number;
  levels: Record<string, LevelRecord>;
  codex: string[];
  settings: GameSettings;
  totalReactions: number;
  /** 进行中的单局快照（刷新 / 退出后“继续游戏”恢复同一棋盘） */
  resume: SessionSnapshot | null;
  /** 已看过关卡开场导览的关卡编号 */
  introSeen: number[];
  updatedAt: number;
}

export interface SaveLoadOptions {
  knownSpecies: string[];
  defaultCodex: string[];
  totalLevels: number;
  key?: string;
}

export interface LoadResult {
  save: SaveData;
  recovered: boolean;
  migrated: boolean;
  reason?: string;
}

export function createDefaultSave(opts: Pick<SaveLoadOptions, 'defaultCodex'>): SaveData {
  return {
    version: SAVE_VERSION,
    unlockedLevel: 1,
    lastLevel: 1,
    levels: {},
    codex: [...opts.defaultCodex],
    settings: { sound: true, animationSpeed: 'normal', screenShake: true },
    totalReactions: 0,
    resume: null,
    introSeen: [],
    updatedAt: Date.now()
  };
}

function toInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function sanitizeCounterMap(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(asRecord(value))) {
    const n = toInt(raw, 0, 0, 9_999_999);
    if (n > 0) out[key] = n;
  }
  return out;
}

function sanitizeCounters(raw: unknown, movesLeft: number): RunCounters {
  const src = asRecord(raw);
  return {
    produced: sanitizeCounterMap(src.produced),
    cleared: sanitizeCounterMap(src.cleared),
    reactions: sanitizeCounterMap(src.reactions),
    reactionsTotal: toInt(src.reactionsTotal, 0, 0, 9_999_999),
    chains: toInt(src.chains, 0, 0, 9_999_999),
    bestChain: toInt(src.bestChain, 0, 0, 999),
    electricChains: toInt(src.electricChains, 0, 0, 9_999_999),
    electricCleared: toInt(src.electricCleared, 0, 0, 9_999_999),
    nuclear: toInt(src.nuclear, 0, 0, 9_999_999),
    fissionCount: toInt(src.fissionCount, 0, 0, 9_999_999),
    fusionCount: toInt(src.fusionCount, 0, 0, 9_999_999),
    combos: toInt(src.combos, 0, 0, 9_999_999),
    movesLeft
  };
}

/** 清洗进行中的单局快照；任何结构不合法 / 未知物质 / 已结束对局都返回 null */
function sanitizeResume(raw: unknown, known: Set<string>, totalLevels: number): SessionSnapshot | null {
  const src = asRecord(raw);
  const levelId = toInt(src.levelId, 0, 0, totalLevels);
  if (levelId < 1) return null;
  if (src.outcome !== 'playing') return null;
  const rawGrid = Array.isArray(src.grid) ? src.grid : null;
  if (!rawGrid || rawGrid.length !== GRID_SIZE) return null;

  const grid: SessionSnapshot['grid'] = [];
  let tileCount = 0;
  for (let r = 0; r < GRID_SIZE; r += 1) {
    const rawRow = Array.isArray(rawGrid[r]) ? (rawGrid[r] as unknown[]) : null;
    if (!rawRow || rawRow.length !== GRID_SIZE) return null;
    const row: SessionSnapshot['grid'][number] = [];
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const cell = rawRow[c];
      if (cell === null || cell === undefined) {
        row.push(null);
        continue;
      }
      const rec = asRecord(cell);
      const species = typeof rec.species === 'string' ? rec.species : '';
      if (!known.has(species)) return null;
      row.push({ species, charge: toInt(rec.charge, 0, 0, 3) });
      tileCount += 1;
    }
    grid.push(row);
  }
  if (tileCount === 0) return null;

  const rawTemp = Array.isArray(src.temp) ? src.temp : [];
  const temp: number[][] = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    const row: number[] = [];
    const rawRow = Array.isArray(rawTemp[r]) ? (rawTemp[r] as unknown[]) : [];
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const value = Number(rawRow[c]);
      row.push(Number.isFinite(value) ? Math.min(1500, Math.max(-120, Math.round(value))) : 20);
    }
    temp.push(row);
  }

  const movesLeft = toInt(src.movesLeft, 0, 0, 9999);
  if (movesLeft < 1) return null;
  const score = toInt(src.score, 0, 0, 1_000_000_000);
  const stars = toInt(src.stars, 0, 0, 3);
  const counters = sanitizeCounters(src.counters, movesLeft);
  const rngState =
    typeof src.rngState === 'number' && Number.isFinite(src.rngState) ? (src.rngState >>> 0) : undefined;

  return {
    levelId,
    grid,
    temp,
    movesLeft,
    score,
    outcome: 'playing',
    stars,
    counters,
    ...(rngState !== undefined ? { rngState } : {}),
    savedAt: typeof src.savedAt === 'number' && Number.isFinite(src.savedAt) ? src.savedAt : Date.now()
  };
}

/** 清洗任意来源的存档数据：保证结构完整、数值合法、只保留已知物质 id */
export function sanitizeSave(raw: unknown, opts: SaveLoadOptions, defaults?: SaveData): SaveData {
  const base = defaults ?? createDefaultSave(opts);
  const src = asRecord(raw);
  const known = new Set(opts.knownSpecies);

  const unlockedLevel = toInt(src.unlockedLevel, base.unlockedLevel, 1, opts.totalLevels);
  const lastLevel = toInt(src.lastLevel, Math.min(base.lastLevel, unlockedLevel), 1, unlockedLevel);

  const levels: Record<string, LevelRecord> = {};
  for (const [key, value] of Object.entries(asRecord(src.levels))) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || id > opts.totalLevels) continue;
    const rec = asRecord(value);
    const stars = toInt(rec.stars, 0, 0, 3);
    const bestScore = toInt(rec.bestScore, 0, 0, 100_000_000);
    const cleared = Boolean(rec.cleared) || stars > 0 || bestScore > 0;
    levels[String(id)] = { cleared, stars, bestScore };
  }

  const codexSet = new Set<string>(opts.defaultCodex);
  const rawCodex = Array.isArray(src.codex) ? src.codex : [];
  for (const item of rawCodex) {
    if (typeof item === 'string' && known.has(item)) codexSet.add(item);
  }
  const codex = opts.knownSpecies.filter((id) => codexSet.has(id));

  const rawSettings = asRecord(src.settings);
  const sound = typeof rawSettings.sound === 'boolean' ? rawSettings.sound : base.settings.sound;
  const animationSpeed: AnimationSpeed = rawSettings.animationSpeed === 'fast' ? 'fast' : 'normal';
  const screenShake =
    typeof rawSettings.screenShake === 'boolean' ? rawSettings.screenShake : base.settings.screenShake;

  const introSet = new Set<number>();
  if (Array.isArray(src.introSeen)) {
    for (const item of src.introSeen) {
      if (typeof item === 'number' && Number.isInteger(item) && item >= 1 && item <= opts.totalLevels) {
        introSet.add(item);
      }
    }
  }
  const introSeen = [...introSet].sort((a, b) => a - b);

  const resume = sanitizeResume(src.resume, known, opts.totalLevels);

  return {
    version: SAVE_VERSION,
    unlockedLevel,
    lastLevel,
    levels,
    codex,
    settings: { sound, animationSpeed, screenShake },
    totalReactions: toInt(src.totalReactions, 0, 0, 9_999_999),
    resume,
    introSeen,
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : Date.now()
  };
}

/** 旧版（v1：实验台 / 库存版本）存档迁移：保留关卡进度、图鉴与设置，丢弃旧库存字段 */
export function migrateLegacy(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    version: SAVE_VERSION,
    unlockedLevel: raw.unlockedLevel ?? raw.unlocked ?? 1,
    lastLevel: raw.lastLevel ?? raw.currentLevel ?? raw.unlockedLevel ?? raw.unlocked ?? 1,
    levels: raw.levels ?? raw.scores ?? {},
    codex: raw.codex ?? raw.unlockedSpecies ?? [],
    settings: raw.settings ?? {},
    totalReactions: raw.totalReactions ?? 0,
    updatedAt: raw.updatedAt ?? Date.now()
  };
}

export function loadSave(storage: StorageLike, opts: SaveLoadOptions): LoadResult {
  const key = opts.key ?? SAVE_KEY;
  const defaults = createDefaultSave(opts);
  const backup = (text: string) => {
    try {
      storage.setItem(`${key}.backup`, text);
    } catch {
      /* 备份失败不影响恢复流程 */
    }
  };

  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return { save: defaults, recovered: true, migrated: false, reason: 'storage-unavailable' };
  }
  if (raw === null || raw === '') return { save: defaults, recovered: false, migrated: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backup(raw);
    return { save: defaults, recovered: true, migrated: false, reason: 'invalid-json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    backup(raw);
    return { save: defaults, recovered: true, migrated: false, reason: 'invalid-shape' };
  }

  const src = parsed as Record<string, unknown>;
  const version = src.version;
  if (typeof version === 'number' && version > SAVE_VERSION) {
    backup(raw);
    return { save: defaults, recovered: true, migrated: false, reason: 'future-version' };
  }
  const migrated = version !== SAVE_VERSION;
  const candidate = migrated ? migrateLegacy(src) : src;
  const save = sanitizeSave(candidate, opts, defaults);
  return { save, recovered: false, migrated, ...(migrated ? { reason: 'legacy-migrated' } : {}) };
}

export function saveGame(storage: StorageLike, save: SaveData, key = SAVE_KEY): boolean {
  try {
    storage.setItem(key, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage: StorageLike, key = SAVE_KEY): void {
  try {
    storage.removeItem(key);
  } catch {
    /* 忽略存储异常 */
  }
}

export interface ClearResult {
  nextLevel: number | null;
  newBest: boolean;
  improvedStars: boolean;
}

/** 记录一次通关：保留历史最高星级与最高分，解锁下一关并更新“继续游戏”关卡 */
export function recordLevelClear(
  save: SaveData,
  levelId: number,
  stars: number,
  score: number,
  totalLevels: number
): ClearResult {
  const key = String(levelId);
  const prev = save.levels[key] ?? { cleared: false, stars: 0, bestScore: 0 };
  const safeStars = Math.min(3, Math.max(0, Math.floor(stars)));
  const safeScore = Math.max(0, Math.floor(score));
  const newBest = safeScore > prev.bestScore;
  const improvedStars = safeStars > prev.stars;
  save.levels[key] = {
    cleared: true,
    stars: Math.max(prev.stars, safeStars),
    bestScore: Math.max(prev.bestScore, safeScore)
  };
  save.lastLevel = levelId;
  let nextLevel: number | null = null;
  if (levelId < totalLevels && save.unlockedLevel < levelId + 1) {
    save.unlockedLevel = levelId + 1;
    nextLevel = levelId + 1;
  }
  return { nextLevel, newBest, improvedStars };
}

export function totalStars(save: SaveData, totalLevels: number): number {
  let sum = 0;
  for (let i = 1; i <= totalLevels; i += 1) sum += save.levels[String(i)]?.stars ?? 0;
  return sum;
}

export function clearedLevels(save: SaveData, totalLevels: number): number {
  let count = 0;
  for (let i = 1; i <= totalLevels; i += 1) {
    if (save.levels[String(i)]?.cleared) count += 1;
  }
  return count;
}
