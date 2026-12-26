import { describe, expect, it } from 'vitest';
import { SUBSTANCES } from '../src/data/substances';
import { DEFAULT_UNLOCKED_CODEX } from '../src/data/substances';
import { TOTAL_LEVELS } from '../src/data/levels';
import {
  SAVE_KEY,
  SAVE_VERSION,
  clearSave,
  createDefaultSave,
  loadSave,
  recordLevelClear,
  sanitizeSave,
  saveGame,
  totalStars,
  clearedLevels,
  type SaveData,
  type SaveLoadOptions
} from '../src/core/progress';
import { MemoryStorage } from './helpers';

const opts: SaveLoadOptions = {
  knownSpecies: SUBSTANCES.map((s) => s.id),
  defaultCodex: DEFAULT_UNLOCKED_CODEX,
  totalLevels: TOTAL_LEVELS,
  key: SAVE_KEY
};

describe('本地存档系统（v2）', () => {
  it('默认存档结构完整：仅第一关解锁、基础图鉴默认解锁、音效开启', () => {
    const save = createDefaultSave(opts);
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.unlockedLevel).toBe(1);
    expect(save.lastLevel).toBe(1);
    expect(save.levels).toEqual({});
    expect(save.codex).toEqual(DEFAULT_UNLOCKED_CODEX);
    expect(save.settings.sound).toBe(true);
    expect(save.totalReactions).toBe(0);
    expect('inventory' in save).toBe(false);
  });

  it('保存后读取完全一致（刷新页面后进度保留）', () => {
    const storage = new MemoryStorage();
    const save = createDefaultSave(opts);
    recordLevelClear(save, 1, 2, 1234, TOTAL_LEVELS);
    save.codex.push('H2O');
    save.totalReactions = 7;
    expect(saveGame(storage, save)).toBe(true);

    const loaded = loadSave(storage, opts);
    expect(loaded.recovered).toBe(false);
    expect(loaded.migrated).toBe(false);
    expect(loaded.save.unlockedLevel).toBe(2);
    expect(loaded.save.levels['1']).toEqual({ cleared: true, stars: 2, bestScore: 1234 });
    expect(loaded.save.codex).toContain('H2O');
    expect(loaded.save.totalReactions).toBe(7);
  });

  it('recordLevelClear：解锁下一关、保留历史最高星级与最高分、记录继续关卡', () => {
    const save = createDefaultSave(opts);
    const first = recordLevelClear(save, 1, 2, 900, TOTAL_LEVELS);
    expect(first).toEqual({ nextLevel: 2, newBest: true, improvedStars: true });
    expect(save.unlockedLevel).toBe(2);
    expect(save.lastLevel).toBe(1);

    const worse = recordLevelClear(save, 1, 1, 500, TOTAL_LEVELS);
    expect(worse.nextLevel).toBeNull();
    expect(worse.newBest).toBe(false);
    expect(worse.improvedStars).toBe(false);
    expect(save.levels['1']).toEqual({ cleared: true, stars: 2, bestScore: 900 });

    const better = recordLevelClear(save, 2, 3, 2000, TOTAL_LEVELS);
    expect(better.nextLevel).toBe(3);
    expect(save.unlockedLevel).toBe(3);
    expect(save.lastLevel).toBe(2);
    expect(totalStars(save, TOTAL_LEVELS)).toBe(5);
    expect(clearedLevels(save, TOTAL_LEVELS)).toBe(2);
  });

  it('最后一关通关不再解锁越界关卡', () => {
    const save = createDefaultSave(opts);
    save.unlockedLevel = TOTAL_LEVELS;
    const res = recordLevelClear(save, TOTAL_LEVELS, 3, 9999, TOTAL_LEVELS);
    expect(res.nextLevel).toBeNull();
    expect(save.unlockedLevel).toBe(TOTAL_LEVELS);
  });

  it('sanitizeSave 清洗非法数值与未知物质 id', () => {
    const dirty = {
      unlockedLevel: 999,
      lastLevel: -5,
      levels: {
        '0': { stars: 3, bestScore: 10, cleared: true },
        '1': { stars: 99, bestScore: -20, cleared: 1 },
        'abc': { stars: 1 },
        '999': { stars: 3 },
        '3': { stars: 'x', bestScore: 50 }
      },
      codex: ['H', 'UNKNOWN', 123, null, 'H2O', 'H2O'],
      settings: { sound: 'yes' },
      totalReactions: -3,
      inventory: { H: 999 } // 旧字段被丢弃
    };
    const save = sanitizeSave(dirty, opts);
    expect(save.unlockedLevel).toBe(TOTAL_LEVELS);
    expect(save.lastLevel).toBe(1);
    expect(save.levels['0']).toBeUndefined();
    expect(save.levels['1']).toEqual({ cleared: true, stars: 3, bestScore: 0 });
    expect(save.levels['999']).toBeUndefined();
    expect(save.levels['3']).toEqual({ cleared: true, stars: 0, bestScore: 50 });
    expect(save.codex.filter((x) => x === 'H2O')).toHaveLength(1);
    expect(save.codex).not.toContain('UNKNOWN');
    expect(save.settings.sound).toBe(true);
    expect(save.totalReactions).toBe(0);
    expect('inventory' in save).toBe(false);
  });

  it('设置项默认值与清洗：动画速度 / 镜头震动 / 导览记录', () => {
    const save = createDefaultSave(opts);
    expect(save.settings).toEqual({ sound: true, animationSpeed: 'normal', screenShake: true });
    expect(save.resume).toBeNull();
    expect(save.introSeen).toEqual([]);

    const dirty = sanitizeSave(
      {
        settings: { sound: false, animationSpeed: 'fast', screenShake: false },
        introSeen: [1, 1, 2, 99, 'x', 0, 3]
      },
      opts
    );
    expect(dirty.settings).toEqual({ sound: false, animationSpeed: 'fast', screenShake: false });
    expect(dirty.introSeen).toEqual([1, 2, 3]);

    const fallback = sanitizeSave({ settings: { animationSpeed: 'warp', screenShake: 'nope' } }, opts);
    expect(fallback.settings).toEqual({ sound: true, animationSpeed: 'normal', screenShake: true });
  });

  it('进行中的单局快照可以保存 / 读取，损坏或未知物质快照被安全丢弃', () => {
    const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({ species: 'H2O', charge: 0 })));
    grid[0][0] = { species: 'Zn', charge: 2 } as { species: string; charge: number };
    grid[1][1] = null as unknown as { species: string; charge: number };
    const resume = {
      levelId: 4,
      grid,
      temp: Array.from({ length: 8 }, () => new Array(8).fill(20)),
      movesLeft: 17,
      score: 3200,
      outcome: 'playing',
      stars: 0,
      counters: {
        produced: { H2: 2, H2O: 3 },
        cleared: { NaCl: 4 },
        reactions: { cl2_naoh: 1 },
        reactionsTotal: 2,
        chains: 1,
        bestChain: 3,
        electricChains: 1,
        electricCleared: 4,
        nuclear: 0,
        fissionCount: 0,
        fusionCount: 0,
        combos: 2,
        movesLeft: 17
      },
      rngState: 123456,
      savedAt: 123
    };
    const save = sanitizeSave({ resume }, opts);
    expect(save.resume).not.toBeNull();
    expect(save.resume?.levelId).toBe(4);
    expect(save.resume?.movesLeft).toBe(17);
    expect(save.resume?.grid[0][0]).toEqual({ species: 'Zn', charge: 2 });
    expect(save.resume?.grid[1][1]).toBeNull();
    expect(save.resume?.counters.produced.H2O).toBe(3);
    expect(save.resume?.rngState).toBe(123456);

    // 未知物质 → 整局快照丢弃
    const badSpecies = JSON.parse(JSON.stringify(resume));
    badSpecies.grid[0][1] = { species: 'UNKNOWN', charge: 0 };
    expect(sanitizeSave({ resume: badSpecies }, opts).resume).toBeNull();
    // 已结束对局不恢复
    expect(sanitizeSave({ resume: { ...resume, outcome: 'cleared' } }, opts).resume).toBeNull();
    // 步数为 0 / 棋盘尺寸异常 / 空棋盘丢弃
    expect(sanitizeSave({ resume: { ...resume, movesLeft: 0 } }, opts).resume).toBeNull();
    expect(sanitizeSave({ resume: { ...resume, grid: grid.slice(0, 4) } }, opts).resume).toBeNull();
    expect(
      sanitizeSave({ resume: { ...resume, grid: Array.from({ length: 8 }, () => new Array(8).fill(null)) } }, opts).resume
    ).toBeNull();
    // 温度越界被夹紧，非法电荷被夹紧
    const extreme = JSON.parse(JSON.stringify(resume));
    extreme.temp[0][0] = 99999;
    extreme.grid[0][0].charge = 99;
    const clamped = sanitizeSave({ resume: extreme }, opts).resume!;
    expect(clamped.temp[0][0]).toBe(1500);
    expect(clamped.grid[0][0]?.charge).toBe(3);
  });

  it('带进行中快照的存档往返读取后仍可恢复同一局', () => {
    const storage = new MemoryStorage();
    const save = createDefaultSave(opts);
    save.unlockedLevel = 3;
    save.lastLevel = 2;
    save.resume = {
      levelId: 2,
      grid: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({ species: 'H', charge: 0 }))),
      temp: Array.from({ length: 8 }, () => new Array(8).fill(20)),
      movesLeft: 12,
      score: 480,
      outcome: 'playing',
      stars: 0,
      counters: {
        produced: { H2: 1 },
        cleared: {},
        reactions: {},
        reactionsTotal: 0,
        chains: 0,
        bestChain: 0,
        electricChains: 0,
        electricCleared: 0,
        nuclear: 0,
        fissionCount: 0,
        fusionCount: 0,
        combos: 1,
        movesLeft: 12
      },
      savedAt: 1
    };
    saveGame(storage, save);
    const loaded = loadSave(storage, opts);
    expect(loaded.save.resume?.levelId).toBe(2);
    expect(loaded.save.resume?.movesLeft).toBe(12);
    expect(loaded.save.resume?.grid[7][7]).toEqual({ species: 'H', charge: 0 });
  });

  it('v1 旧版存档自动迁移：保留关卡 / 图鉴 / 设置，丢弃旧库存与实验台数据', () => {
    const storage = new MemoryStorage();
    const legacy = {
      version: 1,
      unlockedLevel: 5,
      lastLevel: 4,
      levels: { '1': { cleared: true, stars: 3, bestScore: 500 }, '4': { cleared: true, stars: 2, bestScore: 800 } },
      inventory: { H: 20, O2: 3, Fe: 1 },
      codex: ['H', 'O', 'H2O', 'Fe'],
      settings: { sound: false },
      totalReactions: 12,
      updatedAt: 1700000000000
    };
    storage.setItem(SAVE_KEY, JSON.stringify(legacy));
    const loaded = loadSave(storage, opts);
    expect(loaded.migrated).toBe(true);
    expect(loaded.recovered).toBe(false);
    expect(loaded.save.version).toBe(SAVE_VERSION);
    expect(loaded.save.unlockedLevel).toBe(5);
    expect(loaded.save.lastLevel).toBe(4);
    expect(loaded.save.levels['4']?.stars).toBe(2);
    expect(loaded.save.codex).toContain('H2O');
    expect(loaded.save.codex).toContain('Fe');
    expect(loaded.save.settings.sound).toBe(false);
    expect(loaded.save.totalReactions).toBe(12);
    expect('inventory' in loaded.save).toBe(false);
  });

  it('损坏 JSON 自动恢复默认值并备份原数据到 .backup', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{not valid json!!');
    const loaded = loadSave(storage, opts);
    expect(loaded.recovered).toBe(true);
    expect(loaded.reason).toBe('invalid-json');
    expect(loaded.save.unlockedLevel).toBe(1);
    expect(storage.getItem(`${SAVE_KEY}.backup`)).toBe('{not valid json!!');
  });

  it('结构异常（数组 / 非对象）同样恢复默认并备份', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '[1,2,3]');
    const loaded = loadSave(storage, opts);
    expect(loaded.recovered).toBe(true);
    expect(loaded.save.unlockedLevel).toBe(1);
    expect(storage.getItem(`${SAVE_KEY}.backup`)).toBe('[1,2,3]');
  });

  it('未来版本存档不盲目读取，备份后恢复默认', () => {
    const storage = new MemoryStorage();
    const future = { version: SAVE_VERSION + 5, unlockedLevel: 12 };
    storage.setItem(SAVE_KEY, JSON.stringify(future));
    const loaded = loadSave(storage, opts);
    expect(loaded.recovered).toBe(true);
    expect(loaded.reason).toBe('future-version');
    expect(loaded.save.unlockedLevel).toBe(1);
    expect(storage.getItem(`${SAVE_KEY}.backup`)).toContain('"unlockedLevel":12');
  });

  it('存储读取异常时降级返回默认存档', () => {
    const broken = {
      getItem: () => {
        throw new Error('storage unavailable');
      },
      setItem: () => undefined,
      removeItem: () => undefined
    };
    const loaded = loadSave(broken, opts);
    expect(loaded.recovered).toBe(true);
    expect(loaded.reason).toBe('storage-unavailable');
    expect(loaded.save.unlockedLevel).toBe(1);
  });

  it('写入异常时 saveGame 返回 false 而不是抛错；clearSave 安全移除', () => {
    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
      removeItem: () => undefined
    };
    const save: SaveData = createDefaultSave(opts);
    expect(saveGame(failing, save)).toBe(false);

    const storage = new MemoryStorage();
    saveGame(storage, save);
    clearSave(storage, SAVE_KEY);
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    expect(loadSave(storage, opts).save.unlockedLevel).toBe(1);
  });

  it('所有关卡解锁并保存后重新读取仍为全部解锁', () => {
    const storage = new MemoryStorage();
    const save = createDefaultSave(opts);
    for (let i = 1; i <= TOTAL_LEVELS; i += 1) recordLevelClear(save, i, 3, i * 100, TOTAL_LEVELS);
    saveGame(storage, save);
    const loaded = loadSave(storage, opts);
    expect(loaded.save.unlockedLevel).toBe(TOTAL_LEVELS);
    expect(clearedLevels(loaded.save, TOTAL_LEVELS)).toBe(TOTAL_LEVELS);
    expect(totalStars(loaded.save, TOTAL_LEVELS)).toBe(TOTAL_LEVELS * 3);
  });
});
