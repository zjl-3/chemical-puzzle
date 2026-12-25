/**
 * 本地存档系统（LocalStorage）。
 * 保存：解锁关卡、各关成绩（星级/最佳分数）、元素与物质库存、图鉴解锁、设置、累计反应次数。
 * 具备版本号、旧版本迁移、字段清洗（clamp/过滤未知物质）与损坏存档恢复（损坏原文备份到 .backup 键）。
 */
export const SAVE_KEY = 'chem-reaction-lab.save';
export const SAVE_VERSION = 1;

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

export interface GameSettings {
  sound: boolean;
}

export interface SaveData {
  version: number;
  /** 已解锁的最高关卡编号（1..totalLevels） */
  unlockedLevel: number;
  /** 最近游玩的关卡（“继续游戏”入口） */
  lastLevel: number;
  levels: Record<string, LevelRecord>;
  inventory: Record<string, number>;
  codex: string[];
  settings: GameSettings;
  totalReactions: number;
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
  /** 存档损坏并已恢复为默认值 */
  recovered: boolean;
  /** 从旧版本迁移 */
  migrated: boolean;
  reason?: string;
}

export function createDefaultSave(opts: Pick<SaveLoadOptions, 'defaultCodex'>): SaveData {
  return {
    version: SAVE_VERSION,
    unlockedLevel: 1,
    lastLevel: 1,
    levels: {},
    inventory: {},
    codex: [...opts.defaultCodex],
    settings: { sound: true },
    totalReactions: 0,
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

/** 清洗任意来源的存档数据，保证返回结构完整、数值合法、不出现未知物质与负库存 */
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

  const inventory: Record<string, number> = {};
  for (const [id, value] of Object.entries(asRecord(src.inventory))) {
    if (!known.has(id)) continue;
    const qty = toInt(value, 0, 0, 999_999);
    if (qty > 0) inventory[id] = qty;
  }

  const codexSet = new Set<string>(opts.defaultCodex);
  codexSet.add('H');
  codexSet.add('O');
  codexSet.add('C');
  codexSet.add('N');
  codexSet.add('Na');
  codexSet.add('Cl');
  const rawCodex = Array.isArray(src.codex) ? src.codex : [];
  for (const item of rawCodex) {
    if (typeof item === 'string' && known.has(item)) codexSet.add(item);
  }
  const codex = opts.knownSpecies.filter((id) => codexSet.has(id));

  const rawSettings = asRecord(src.settings);
  const sound = typeof rawSettings.sound === 'boolean' ? rawSettings.sound : base.settings.sound;

  return {
    version: SAVE_VERSION,
    unlockedLevel,
    lastLevel,
    levels,
    inventory,
    codex,
    settings: { sound },
    totalReactions: toInt(src.totalReactions, 0, 0, 9_999_999),
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : Date.now()
  };
}

/** 旧版（无版本号 / version 0）存档迁移：兼容 unlocked、scores、stock、unlockedSpecies 等旧字段名 */
export function migrateLegacy(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    version: SAVE_VERSION,
    unlockedLevel: raw.unlockedLevel ?? raw.unlocked ?? 1,
    lastLevel: raw.lastLevel ?? raw.currentLevel ?? raw.unlockedLevel ?? raw.unlocked ?? 1,
    levels: raw.levels ?? raw.scores ?? {},
    inventory: raw.inventory ?? raw.stock ?? {},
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
      /* 备份失败时忽略，不影响恢复流程 */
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

/** 记录一次通关：保留历史最高星级与最高分，解锁下一关，并更新“继续游戏”关卡 */
export function recordLevelClear(save: SaveData, levelId: number, stars: number, score: number, totalLevels: number): ClearResult {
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
  for (let i = 1; i <= totalLevels; i += 1) {
    sum += save.levels[String(i)]?.stars ?? 0;
  }
  return sum;
}

export function clearedLevels(save: SaveData, totalLevels: number): number {
  let count = 0;
  for (let i = 1; i <= totalLevels; i += 1) {
    if (save.levels[String(i)]?.cleared) count += 1;
  }
  return count;
}
