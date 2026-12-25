import { describe, expect, it } from 'vitest';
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

const OPTS: SaveLoadOptions = {
  knownSpecies: ['H', 'O', 'C', 'N', 'Na', 'Cl', 'H2', 'O2', 'N2', 'Cl2', 'H2O', 'CO2', 'NaCl', 'NH3', 'H2CO3', 'Fe'],
  defaultCodex: ['H', 'O', 'C', 'N', 'Na', 'Cl'],
  totalLevels: 10
};

describe('存档：默认值与读写', () => {
  it('空存储读取默认存档', () => {
    const storage = new MemoryStorage();
    const result = loadSave(storage, OPTS);
    expect(result.recovered).toBe(false);
    expect(result.migrated).toBe(false);
    expect(result.save.version).toBe(SAVE_VERSION);
    expect(result.save.unlockedLevel).toBe(1);
    expect(result.save.lastLevel).toBe(1);
    expect(result.save.inventory).toEqual({});
    expect(result.save.codex).toEqual(OPTS.defaultCodex);
    expect(result.save.settings.sound).toBe(true);
  });

  it('保存后可以完整恢复（关卡进度 / 成绩 / 库存 / 图鉴 / 设置）', () => {
    const storage = new MemoryStorage();
    const save = createDefaultSave(OPTS);
    recordLevelClear(save, 1, 3, 2000, 10);
    recordLevelClear(save, 2, 2, 1800, 10);
    save.inventory = { H: 4, H2O: 2, NH3: 1, Fe: 1 };
    save.codex = ['H', 'O', 'C', 'N', 'Na', 'Cl', 'H2', 'O2', 'H2O', 'NH3', 'Fe'];
    save.settings.sound = false;
    save.totalReactions = 7;

    expect(saveGame(storage, save)).toBe(true);
    const loaded = loadSave(storage, OPTS);
    expect(loaded.recovered).toBe(false);
    expect(loaded.save.unlockedLevel).toBe(3);
    expect(loaded.save.lastLevel).toBe(2);
    expect(loaded.save.levels['1']).toEqual({ cleared: true, stars: 3, bestScore: 2000 });
    expect(loaded.save.levels['2']).toEqual({ cleared: true, stars: 2, bestScore: 1800 });
    expect(loaded.save.inventory).toEqual({ H: 4, H2O: 2, NH3: 1, Fe: 1 });
    expect(loaded.save.codex).toEqual(save.codex);
    expect(loaded.save.settings.sound).toBe(false);
    expect(loaded.save.totalReactions).toBe(7);
  });

  it('存储写入异常时返回 false 而不抛出', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
      removeItem: () => undefined
    };
    expect(saveGame(broken, createDefaultSave(OPTS))).toBe(false);
    const result = loadSave(broken, OPTS);
    expect(result.recovered).toBe(false);
  });
});

describe('存档：损坏恢复与版本迁移', () => {
  it('损坏的 JSON 会恢复为默认存档，并把原文备份到 .backup 键', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{broken json!!');
    const result = loadSave(storage, OPTS);
    expect(result.recovered).toBe(true);
    expect(result.reason).toBe('invalid-json');
    expect(result.save.unlockedLevel).toBe(1);
    expect(storage.getItem(`${SAVE_KEY}.backup`)).toBe('{broken json!!');
  });

  it('非对象存档（数组/数字/null）同样安全恢复', () => {
    for (const raw of ['[]', '123', 'null', '"text"']) {
      const storage = new MemoryStorage();
      storage.setItem(SAVE_KEY, raw);
      const result = loadSave(storage, OPTS);
      expect(result.recovered, raw).toBe(true);
      expect(result.save.unlockedLevel).toBe(1);
    }
  });

  it('遇到更高版本的存档不会误读，备份后恢复默认', () => {
    const storage = new MemoryStorage();
    const raw = JSON.stringify({ version: 99, unlockedLevel: 8, inventory: { H: 100 } });
    storage.setItem(SAVE_KEY, raw);
    const result = loadSave(storage, OPTS);
    expect(result.recovered).toBe(true);
    expect(result.reason).toBe('future-version');
    expect(result.save.unlockedLevel).toBe(1);
    expect(result.save.inventory).toEqual({});
    expect(storage.getItem(`${SAVE_KEY}.backup`)).toBe(raw);
  });

  it('旧版本（无版本号）存档迁移：unlocked / scores / stock / unlockedSpecies', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SAVE_KEY,
      JSON.stringify({
        unlocked: 3,
        currentLevel: 2,
        scores: {
          '1': { stars: 2, bestScore: 900 },
          '2': { cleared: true, stars: 3, bestScore: 1500 }
        },
        stock: { H: 7, H2: 2, UnknownSubstance: 5, O: -3 },
        unlockedSpecies: ['H', 'H2', 'UnknownSubstance'],
        settings: { sound: false }
      })
    );
    const result = loadSave(storage, OPTS);
    expect(result.recovered).toBe(false);
    expect(result.migrated).toBe(true);
    expect(result.save.version).toBe(SAVE_VERSION);
    expect(result.save.unlockedLevel).toBe(3);
    expect(result.save.lastLevel).toBe(2);
    expect(result.save.levels['1']).toEqual({ cleared: true, stars: 2, bestScore: 900 });
    expect(result.save.levels['2']).toEqual({ cleared: true, stars: 3, bestScore: 1500 });
    expect(result.save.inventory).toEqual({ H: 7, H2: 2 });
    expect(result.save.codex).toContain('H2');
    expect(result.save.codex).not.toContain('UnknownSubstance');
    expect(result.save.codex.length).toBeGreaterThanOrEqual(OPTS.defaultCodex.length);
    expect(result.save.settings.sound).toBe(false);
  });

  it('字段清洗：越界值被 clamp，未知物质与非法关卡被丢弃', () => {
    const dirty = {
      version: 1,
      unlockedLevel: 999,
      lastLevel: 50,
      levels: {
        '0': { stars: 3 },
        '1': { stars: 9, bestScore: -100, cleared: false },
        '3': { stars: 0, bestScore: 500 },
        '11': { stars: 3, bestScore: 100 },
        abc: { stars: 3 }
      },
      inventory: { H: 10.9, O: -5, H2O: '3', Fe: 1, Fake: 99 },
      codex: [],
      settings: { sound: 'yes' },
      totalReactions: -7
    };
    const save = sanitizeSave(dirty, OPTS);
    expect(save.unlockedLevel).toBe(10);
    expect(save.lastLevel).toBe(10);
    expect(save.levels['0']).toBeUndefined();
    expect(save.levels['11']).toBeUndefined();
    expect(save.levels['abc']).toBeUndefined();
    expect(save.levels['1']).toEqual({ cleared: true, stars: 3, bestScore: 0 });
    expect(save.levels['3']).toEqual({ cleared: true, stars: 0, bestScore: 500 });
    expect(save.inventory).toEqual({ H: 10, H2O: 3, Fe: 1 });
    expect(save.codex).toEqual(OPTS.defaultCodex);
    expect(save.settings.sound).toBe(true);
    expect(save.totalReactions).toBe(0);
  });

  it('清空存档会移除存储键', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{}');
    clearSave(storage);
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });
});

describe('关卡成绩与解锁', () => {
  it('首次通关记录成绩并解锁下一关', () => {
    const save: SaveData = createDefaultSave(OPTS);
    const r1 = recordLevelClear(save, 1, 2, 1000, 10);
    expect(r1).toEqual({ nextLevel: 2, newBest: true, improvedStars: true });
    expect(save.unlockedLevel).toBe(2);
    expect(save.lastLevel).toBe(1);
    expect(save.levels['1']).toEqual({ cleared: true, stars: 2, bestScore: 1000 });
  });

  it('重复通关只保留最高星级与最高分', () => {
    const save = createDefaultSave(OPTS);
    recordLevelClear(save, 1, 3, 1500, 10);
    const worse = recordLevelClear(save, 1, 1, 900, 10);
    expect(worse).toEqual({ nextLevel: null, newBest: false, improvedStars: false });
    expect(save.levels['1']).toEqual({ cleared: true, stars: 3, bestScore: 1500 });

    const betterScore = recordLevelClear(save, 1, 2, 2000, 10);
    expect(betterScore.newBest).toBe(true);
    expect(betterScore.improvedStars).toBe(false);
    expect(save.levels['1']).toEqual({ cleared: true, stars: 3, bestScore: 2000 });

    const betterStars = recordLevelClear(save, 1, 3, 2100, 10);
    expect(betterStars.newBest).toBe(true);
    expect(save.levels['1']).toEqual({ cleared: true, stars: 3, bestScore: 2100 });
  });

  it('不会跳过未完成的前置关卡（只解锁下一关）', () => {
    const save = createDefaultSave(OPTS);
    recordLevelClear(save, 1, 1, 100, 10);
    expect(save.unlockedLevel).toBe(2);
    recordLevelClear(save, 1, 3, 300, 10);
    expect(save.unlockedLevel).toBe(2);
  });

  it('通关第 10 关不再解锁新关卡；星级与分数被限制在合法范围', () => {
    const save = createDefaultSave(OPTS);
    save.unlockedLevel = 10;
    const r = recordLevelClear(save, 10, 99, -50, 10);
    expect(r.nextLevel).toBeNull();
    expect(save.unlockedLevel).toBe(10);
    expect(save.levels['10']).toEqual({ cleared: true, stars: 3, bestScore: 0 });
  });

  it('统计总星数与通关数', () => {
    const save = createDefaultSave(OPTS);
    recordLevelClear(save, 1, 3, 1000, 10);
    recordLevelClear(save, 2, 2, 1200, 10);
    recordLevelClear(save, 3, 1, 800, 10);
    expect(totalStars(save, 10)).toBe(6);
    expect(clearedLevels(save, 10)).toBe(3);
  });
});
