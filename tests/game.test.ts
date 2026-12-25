import { describe, expect, it } from 'vitest';
import { createChemistryEngine } from '../src/data/index';
import { SUBSTANCES } from '../src/data/substances';
import { LEVELS, LEVEL_MAP, type Goal } from '../src/data/levels';
import { ELEMENT_VISUALS } from '../src/data/elements';
import { REACTION_CONDITIONS } from '../src/core/chemistry/types';
import { Inventory } from '../src/core/inventory';
import { GameController, CHAIN_BONUS_PER_LINK } from '../src/core/game/GameController';
import { createBoard, mulberry32, findMatches, cloneGrid, type Grid } from '../src/core/board';
import { findInvalidSwap, findValidSwap } from './helpers';

const engine = createChemistryEngine();

function newInventory(initial: Record<string, number> = {}): Inventory {
  return new Inventory(SUBSTANCES, initial);
}

/** 统计库存中各元素原子的总量（用于验证化学反应前后原子守恒） */
function atomTotals(inv: Inventory): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const { substance, qty } of inv.entries()) {
    for (const [el, n] of Object.entries(substance.composition)) {
      totals[el] = (totals[el] ?? 0) + n * qty;
    }
  }
  return totals;
}

// ---------------------------------------------------------------------------
describe('库存系统', () => {
  it('按元素 / 分子 / 化合物 / 催化剂分类管理，数量严格为非负整数', () => {
    const inv = newInventory({ H: 3, H2O: 2, NaCl: 1, Fe: 1, H2: 1 });
    expect(inv.count('H')).toBe(3);
    expect(inv.count('O')).toBe(0);
    expect(inv.byCategory('element').map((e) => e.substance.id)).toEqual(['H']);
    expect(inv.byCategory('molecule').map((e) => e.substance.id)).toEqual(['H2']);
    expect(inv.byCategory('compound').map((e) => e.substance.id).sort()).toEqual(['H2O', 'NaCl']);
    expect(inv.byCategory('catalyst').map((e) => e.substance.id)).toEqual(['Fe']);
    expect(inv.total()).toBe(8);
  });

  it('数量不足时 remove 返回 false 且不修改库存', () => {
    const inv = newInventory({ H: 2 });
    expect(inv.remove('H', 3)).toBe(false);
    expect(inv.count('H')).toBe(2);
    expect(inv.remove('O', 1)).toBe(false);
    expect(inv.remove('H', 0)).toBe(false);
    expect(inv.remove('H', -1)).toBe(false);
    expect(inv.remove('H', 1.5)).toBe(false);
    expect(inv.count('H')).toBe(2);
    expect(inv.remove('H', 2)).toBe(true);
    expect(inv.count('H')).toBe(0);
    expect(inv.entries()).toEqual([]);
  });

  it('add 校验物质与数量合法性；未知物质或非正整数会被拒绝', () => {
    const inv = newInventory();
    inv.add('O2', 2);
    expect(inv.count('O2')).toBe(2);
    expect(() => inv.add('Unknown', 1)).toThrow();
    expect(() => inv.add('O2', 0)).toThrow();
    expect(() => inv.add('O2', 1.5)).toThrow();
    expect(() => inv.add('O2', -2)).toThrow();
    expect(inv.count('O2')).toBe(2);
  });

  it('snapshot 是独立副本；恢复时忽略未知物质与非法数量', () => {
    const inv = newInventory({ H: 4, H2O: 1 });
    const snap = inv.snapshot();
    snap.H = 999;
    expect(inv.count('H')).toBe(4);

    const restored = new Inventory(SUBSTANCES, { H: 5, Fake: 10, O: -2, C: 1.8 });
    expect(restored.snapshot()).toEqual({ H: 5, C: 1 });
    expect(restored.snapshot()).not.toBe(inv.snapshot());
  });
});

// ---------------------------------------------------------------------------
describe('关卡数据完整性（10 关）', () => {
  it('恰好 10 个关卡，编号 1~10，按需求顺序依次教学', () => {
    expect(LEVELS).toHaveLength(10);
    expect(LEVELS.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(LEVELS.map((l) => l.name)).toEqual([
      '基础元素消除',
      '元素资源收集',
      '分子形成',
      '水的合成',
      '碳元素收集',
      '二氧化碳生成',
      '钠和氯元素',
      '氯化钠合成',
      '氮气和氢气',
      '合成氨实验'
    ]);
  });

  it('每个关卡都具备完整字段，引用的物质、反应、条件全部存在', () => {
    for (const level of LEVELS) {
      expect(level.nameEn).toBeTruthy();
      expect(level.brief.length).toBeGreaterThan(20);
      expect(level.boardRule).toBeTruthy();
      expect(level.tip).toBeTruthy();
      expect(level.elements.length).toBeGreaterThanOrEqual(3);
      for (const el of level.elements) expect(ELEMENT_VISUALS[el], `L${level.id} 元素 ${el}`).toBeDefined();
      expect(level.moves).toBeGreaterThan(0);
      expect(level.twoStarMovesLeft).toBeGreaterThan(0);
      expect(level.twoStarMovesLeft).toBeLessThan(level.moves);
      expect(level.goals.length).toBeGreaterThan(0);

      for (const rid of level.allowedReactions) {
        expect(engine.getReaction(rid), `L${level.id} 反应 ${rid}`).toBeDefined();
      }
      for (const cond of level.ambientConditions) {
        expect(REACTION_CONDITIONS[cond], `L${level.id} 条件 ${cond}`).toBeDefined();
      }
      // 环境条件应当被本关某个允许的反应用到（否则没有意义）
      for (const cond of level.ambientConditions) {
        expect(
          level.allowedReactions.some((rid) => engine.getReaction(rid)!.conditions.includes(cond)),
          `L${level.id} 环境条件 ${cond} 未被任何允许反应使用`
        ).toBe(true);
      }

      const checkGoal = (goal: Goal, where: string) => {
        expect(goal.count, where).toBeGreaterThan(0);
        switch (goal.type) {
          case 'collectAtom':
            expect(level.elements, `${where}: 收集目标元素必须出现在棋盘上`).toContain(goal.species);
            break;
          case 'produce':
            expect(engine.getSubstance(goal.species ?? ''), `${where}: 生成目标物质`).toBeDefined();
            // 生成目标必须能由本关允许的反应产出
            expect(
              level.allowedReactions.some((rid) => engine.getReaction(rid)!.products.some((p) => p.species === goal.species)),
              `${where}: 目标 ${goal.species} 无法由本关允许的反应生成`
            ).toBe(true);
            break;
          case 'labRuns':
            expect(level.allowedReactions.length, where).toBeGreaterThan(0);
            break;
          case 'chains':
            expect(level.allowedReactions.length, where).toBeGreaterThan(0);
            break;
          case 'movesLeft':
            expect(goal.count, where).toBeLessThanOrEqual(level.moves);
            expect(goal.count, where).toBeGreaterThanOrEqual(level.twoStarMovesLeft);
            break;
          default:
            throw new Error(`未知目标类型: ${where}`);
        }
      };

      level.goals.forEach((g, i) => checkGoal(g, `L${level.id} 主目标 ${i}`));
      checkGoal(level.extraChallenge.goal, `L${level.id} 额外挑战`);
      expect(level.extraChallenge.description.length).toBeGreaterThan(4);
    }
  });

  it('核心反应按关卡逐步开放：H₂ 燃烧 / C 燃烧 / NaCl / Haber / 碳酸', () => {
    const levelsWith = (rid: string) => LEVELS.filter((l) => l.allowedReactions.includes(rid)).map((l) => l.id);
    expect(levelsWith('h2_combustion')).toEqual([4, 10]);
    expect(levelsWith('c_combustion')).toEqual([5, 6, 10]);
    expect(levelsWith('nacl_formation')).toEqual([8, 10]);
    expect(levelsWith('haber_process')).toEqual([10]);
    expect(levelsWith('carbonic_acid')).toEqual([10]);
    // 第 1、2 关不开放任何反应（先熟悉三消与资源收集）
    expect(LEVEL_MAP[1].allowedReactions).toEqual([]);
    expect(LEVEL_MAP[2].allowedReactions).toEqual([]);
    // 关卡 4/6/8 分别提供 点燃 / 点燃 / 加热 环境
    expect(LEVEL_MAP[4].ambientConditions).toEqual(['ignite']);
    expect(LEVEL_MAP[6].ambientConditions).toEqual(['ignite']);
    expect(LEVEL_MAP[8].ambientConditions).toEqual(['heat']);
    // 第 9 关通关奖励铁催化剂
    expect(LEVEL_MAP[9].unlockCatalyst).toBe('Fe');
  });
});

// ---------------------------------------------------------------------------
describe('GameController：三消回合', () => {
  function freshLevel1(seed = 101) {
    const level = LEVEL_MAP[1];
    const inv = newInventory();
    const grid = createBoard(mulberry32(seed), level.elements);
    const controller = new GameController(level, inv, engine, { rng: mulberry32(seed + 1), grid });
    return { controller, inv, grid };
  }

  it('有效交换：消耗一步、消除、入库、计分，并保持棋盘稳定', () => {
    const { controller, inv } = freshLevel1();
    const before = cloneGrid(controller.grid);
    const swap = findValidSwap(controller.grid);
    expect(swap).not.toBeNull();

    const res = controller.trySwap(swap!.a, swap!.b);
    expect(res.valid).toBe(true);
    expect(res.swapped).toEqual(swap);
    expect(res.steps.length).toBeGreaterThanOrEqual(1);
    expect(res.movesLeft).toBe(LEVEL_MAP[1].moves - 1);
    expect(controller.movesLeft).toBe(LEVEL_MAP[1].moves - 1);
    expect(res.scoreGained).toBeGreaterThan(0);
    expect(controller.score).toBe(res.scoreGained);
    expect(res.reactions).toEqual([]); // 第 1 关不开放反应
    expect(res.reshuffled).toBe(false);

    // 收集数量 == 所有消除格数；库存与计数器一致
    const clearedTotal = res.steps.reduce((sum, s) => sum + s.cleared.length, 0);
    const collectedTotal = Object.values(res.collected).reduce((a, b) => a + b, 0);
    expect(collectedTotal).toBe(clearedTotal);
    for (const [symbol, qty] of Object.entries(res.collected)) {
      expect(inv.count(symbol)).toBe(qty);
      expect(controller.counters.atoms[symbol]).toBe(qty);
    }
    expect(controller.counters.movesLeft).toBe(controller.movesLeft);

    // 最终棋盘与控制器一致、完整、无残留三连
    expect(res.finalGrid).toEqual(controller.grid);
    expect(controller.grid).not.toEqual(before);
    expect(findMatches(controller.grid).cells).toEqual([]);
    for (const row of controller.grid) {
      expect(row).toHaveLength(8);
      for (const cell of row) expect(LEVEL_MAP[1].elements).toContain(cell);
    }
  });

  it('无效交换：不消耗步数、不加分、棋盘完全不变', () => {
    const { controller, inv } = freshLevel1(202);
    const before = cloneGrid(controller.grid);

    // 1) 不相邻（非上下左右）
    const diagonal = controller.trySwap({ r: 0, c: 0 }, { r: 1, c: 1 });
    expect(diagonal.valid).toBe(false);
    // 2) 同一格
    expect(controller.trySwap({ r: 2, c: 2 }, { r: 2, c: 2 }).valid).toBe(false);
    // 3) 相邻但无法形成三连
    const bad = findInvalidSwap(controller.grid);
    expect(bad).not.toBeNull();
    const invalid = controller.trySwap(bad!.a, bad!.b);
    expect(invalid.valid).toBe(false);
    expect(invalid.steps).toEqual([]);
    expect(invalid.finalGrid).toEqual(before);
    // 4) 越界
    expect(controller.trySwap({ r: 7, c: 7 }, { r: 8, c: 7 }).valid).toBe(false);

    expect(controller.grid).toEqual(before);
    expect(controller.movesLeft).toBe(LEVEL_MAP[1].moves);
    expect(controller.score).toBe(0);
    expect(inv.total()).toBe(0);
    expect(controller.counters.atoms).toEqual({});
  });

  it('步数耗尽且未完成目标时判定失败', () => {
    const { controller } = freshLevel1(303);
    controller.movesLeft = 1;
    controller.counters.movesLeft = 1;
    const swap = findValidSwap(controller.grid)!;
    const res = controller.trySwap(swap.a, swap.b);
    expect(res.valid).toBe(true);
    expect(controller.movesLeft).toBe(0);
    expect(controller.outcome).toBe('failed');
    expect(controller.stars).toBe(0);
    expect(controller.getStarStatus().main).toBe(false);

    // 失败后不能继续操作
    const again = controller.trySwap({ r: 0, c: 0 }, { r: 0, c: 1 });
    expect(again.valid).toBe(false);
    expect(again.movesLeft).toBe(0);
    const lab = controller.runLabReaction('h2_combustion', {}, ['ignite'], false);
    expect(lab.ok).toBe(false);
    expect(lab.error).toBeTruthy();
  });

});

// ---------------------------------------------------------------------------
describe('GameController：棋盘自动反应（与三消联动）', () => {
  it('第 4 关：库存已有 2H₂ + 1O₂ 时，任意有效消除后自动燃烧生成水并通关', () => {
    const level = LEVEL_MAP[4];
    const inv = newInventory({ H2: 2, O2: 1 });
    const controller = new GameController(level, inv, engine, { rng: mulberry32(77) });
    const swap = findValidSwap(controller.grid)!;
    const res = controller.trySwap(swap.a, swap.b);

    expect(res.valid).toBe(true);
    expect(res.reactions.map((r) => r.reactionId)).toContain('h2_combustion');
    expect(controller.counters.produced.H2O).toBeGreaterThanOrEqual(2);
    expect(inv.count('H2O')).toBeGreaterThanOrEqual(2);
    expect(res.scoreGained).toBeGreaterThanOrEqual(300);
    expect(controller.outcome).toBe('cleared');
    expect(controller.getGoalProgress().every((g) => g.done)).toBe(true);
    expect(controller.stars).toBeGreaterThanOrEqual(2);
    // 连锁奖励与事件中的 chained 标记一致（额外收集的原子可能触发更多反应）
    expect(res.chainLinks).toBe(res.reactions.filter((e) => e.chained).length);
    expect(res.chainBonus).toBe(res.chainLinks * CHAIN_BONUS_PER_LINK);
    expect(res.scoreGained).toBeGreaterThanOrEqual(300);
  });

  it('第 3 关：从零库存开始，消除收集的原子自动组装为 H₂ 与 O₂', () => {
    const level = LEVEL_MAP[3];
    const inv = newInventory();
    // 构造棋盘：交换后一次消除 4 个 H 与 3 个 O 之外的同色元素；这里直接验证自动反应会消耗收集到的原子
    const controller = new GameController(level, inv, engine, { rng: mulberry32(888) });
    const swap = findValidSwap(controller.grid)!;
    const res = controller.trySwap(swap.a, swap.b);
    expect(res.valid).toBe(true);
    // 收集到的 H / O 会优先两两结合成分子
    expect(inv.count('H')).toBeLessThanOrEqual(1);
    expect(inv.count('O')).toBeLessThanOrEqual(1);
    expect(inv.count('H2')).toBe(Math.floor((res.collected.H ?? 0) / 2));
    expect(inv.count('O2')).toBe(Math.floor((res.collected.O ?? 0) / 2));
    expect(controller.counters.produced.H2).toBe(inv.count('H2'));
    expect(controller.counters.produced.O2 ?? 0).toBe(inv.count('O2'));
  });
});

// ---------------------------------------------------------------------------
describe('GameController：实验台反应、资源管理、连锁与通关', () => {
  it('反应不成立时不消耗任何库存（点燃条件缺失 / 氧气不足 / 催化剂缺失）', () => {
    const level = LEVEL_MAP[10];
    const inv = newInventory({ C: 1, O2: 2, N2: 1, H2: 3, Fe: 1 });
    const before = inv.snapshot();
    const controller = new GameController(level, inv, engine, { rng: mulberry32(1) });

    const noIgnite = controller.runLabReaction('c_combustion', { C: 1, O2: 2 }, [], false);
    expect(noIgnite.ok).toBe(false);
    expect(noIgnite.feasibility.missingConditions).toContain('ignite');
    expect(inv.snapshot()).toEqual(before);

    const lowO2 = controller.runLabReaction('c_combustion', { C: 1, O2: 1 }, ['ignite'], false);
    expect(lowO2.ok).toBe(false);
    expect(lowO2.feasibility.missingConditions).toContain('excessO2');
    expect(inv.snapshot()).toEqual(before);

    const noCatalyst = controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp', 'highPressure'], false);
    expect(noCatalyst.ok).toBe(false);
    expect(noCatalyst.feasibility.missingCatalyst).toBe('Fe');
    expect(inv.snapshot()).toEqual(before);

    const noPressure = controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp'], true);
    expect(noPressure.ok).toBe(false);
    expect(noPressure.feasibility.missingConditions).toEqual(['highPressure']);
    expect(inv.snapshot()).toEqual(before);

    // 0 次成功反应不计入 labRuns / score
    expect(controller.counters.labRuns).toBe(0);
    expect(controller.score).toBe(0);
    expect(controller.outcome).toBe('playing');
  });

  it('第 5 关实验台：C + 2O₂ 点燃 → CO₂ + 剩余 O₂；错误操作无副作用', () => {
    const level = LEVEL_MAP[5];
    const inv = newInventory({ C: 1, O2: 2 });
    const controller = new GameController(level, inv, engine, { rng: mulberry32(5) });

    const fail = controller.runLabReaction('c_combustion', { C: 1, O2: 2 }, [], false);
    expect(fail.ok).toBe(false);
    expect(inv.snapshot()).toEqual({ C: 1, O2: 2 });

    const res = controller.runLabReaction('c_combustion', { C: 1, O2: 2 }, ['ignite'], false);
    expect(res.ok).toBe(true);
    expect(res.events).toHaveLength(1);
    expect(res.events[0].consumed).toEqual({ C: 1, O2: 1 });
    expect(res.events[0].produced).toEqual({ CO2: 1 });
    expect(res.scoreGained).toBe(280);
    expect(controller.score).toBe(280);
    expect(inv.snapshot()).toEqual({ CO2: 1, O2: 1 });
    expect(controller.counters.labRuns).toBe(1);
    expect(controller.counters.produced.CO2).toBe(1);
    expect(controller.outcome).toBe('playing');
  });

  it('第 4 关实验台：氢气燃烧生成 2 个 H₂O，并按剩余步数正确评定 1 / 2 / 3 星', () => {
    const level = LEVEL_MAP[4];
    const run = (movesLeft: number) => {
      const inv = newInventory({ H2: 2, O2: 1 });
      const controller = new GameController(level, inv, engine, { rng: mulberry32(9) });
      controller.movesLeft = movesLeft;
      controller.counters.movesLeft = movesLeft;
      const res = controller.runLabReaction('h2_combustion', { H2: 2, O2: 1 }, ['ignite'], false);
      return { res, controller, inv };
    };

    const one = run(5); // < 7：通关但未达二星步数
    expect(one.res.ok).toBe(true);
    expect(one.controller.outcome).toBe('cleared');
    expect(one.controller.stars).toBe(1);
    expect(one.controller.getStarStatus()).toEqual({ main: true, twoStar: false, extra: false, stars: 1 });
    expect(one.inv.snapshot()).toEqual({ H2O: 2 });

    const two = run(10); // ≥ 7 但 < 14（额外挑战）
    expect(two.controller.stars).toBe(2);
    expect(two.controller.getStarStatus()).toEqual({ main: true, twoStar: true, extra: false, stars: 2 });

    const three = run(14);
    expect(three.controller.stars).toBe(3);
    expect(three.controller.getStarStatus()).toEqual({ main: true, twoStar: true, extra: true, stars: 3 });
  });

  it('第 10 关完整流程：连锁反应生成 H₂CO₃，两次合成氨生成 4 个 NH₃，达成三星通关', () => {
    const level = LEVEL_MAP[10];
    const inv = newInventory({ H2: 8, O2: 1, CO2: 1, N2: 2, Fe: 1 });
    const controller = new GameController(level, inv, engine, { rng: mulberry32(10) });
    const atomsBefore = atomTotals(inv);

    // ---- 连锁反应：2H₂ + O₂ 点燃 → 2H₂O；新生成的 H₂O 与 CO₂ 溶于水 → H₂CO₃ ----
    const chain = controller.runLabReaction('h2_combustion', { H2: 2, O2: 1, CO2: 1 }, ['ignite', 'dissolve'], false);
    expect(chain.ok).toBe(true);
    expect(chain.events.map((e) => e.reactionId)).toEqual(['h2_combustion', 'carbonic_acid']);
    expect(chain.events[1].chained).toBe(true);
    expect(chain.events[1].round).toBe(2);
    expect(chain.chainLinks).toBe(1);
    expect(chain.chainBonus).toBe(CHAIN_BONUS_PER_LINK);
    expect(chain.scoreGained).toBe(300 + 260 + CHAIN_BONUS_PER_LINK);
    expect(controller.counters.chains).toBe(1);
    expect(controller.counters.labRuns).toBe(1);
    expect(controller.counters.produced).toMatchObject({ H2O: 2, H2CO3: 1 });
    expect(inv.snapshot()).toEqual({ H2: 6, N2: 2, Fe: 1, H2O: 1, H2CO3: 1 });
    expect(atomTotals(inv)).toEqual(atomsBefore); // 原子守恒（Fe 催化剂未被消耗）
    expect(controller.outcome).toBe('playing');
    expect(controller.getGoalProgress().find((g) => g.goal.species === 'H2CO3')!.done).toBe(true);

    // ---- 第一次合成氨：N₂ + 3H₂ → 2NH₃ ----
    const haber1 = controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp', 'highPressure'], true);
    expect(haber1.ok).toBe(true);
    expect(haber1.events).toHaveLength(1);
    expect(haber1.scoreGained).toBe(600);
    expect(controller.counters.produced.NH3).toBe(2);
    expect(controller.outcome).toBe('playing');
    expect(inv.snapshot()).toEqual({ N2: 1, H2: 3, Fe: 1, H2O: 1, H2CO3: 1, NH3: 2 });

    // ---- 第二次合成氨：生成 4 个 NH₃，完成全部目标 ----
    const haber2 = controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp', 'highPressure'], true);
    expect(haber2.ok).toBe(true);
    expect(controller.counters.produced.NH3).toBe(4);
    expect(controller.counters.labRuns).toBe(3);
    expect(inv.snapshot()).toEqual({ Fe: 1, H2O: 1, H2CO3: 1, NH3: 4 });
    expect(controller.outcome).toBe('cleared');
    expect(controller.stars).toBe(3);
    expect(controller.getStarStatus()).toEqual({ main: true, twoStar: true, extra: true, stars: 3 });
    expect(controller.score).toBe(300 + 260 + CHAIN_BONUS_PER_LINK + 600 + 600);
    expect(controller.getGoalProgress().every((g) => g.done)).toBe(true);
    expect(controller.getExtraProgress().done).toBe(true);
    expect(atomTotals(inv)).toEqual(atomsBefore);

    // 通关后不能继续执行实验
    const after = controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp', 'highPressure'], true);
    expect(after.ok).toBe(false);
    expect(inv.count('Fe')).toBe(1);
  });

  it('第 10 关：只直接合成碳酸（无连锁）也能通关，但拿不到连锁额外星', () => {
    const level = LEVEL_MAP[10];
    const inv = newInventory({ H2: 6, N2: 2, Fe: 1, CO2: 1, H2O: 1 });
    const controller = new GameController(level, inv, engine, { rng: mulberry32(10) });
    // 直接 CO2 + H2O 溶于水 → H2CO3（放大水确保生成 2 个碳酸？一次反应消耗 1 个 H2O）
    const direct = controller.runLabReaction('carbonic_acid', { CO2: 1, H2O: 1 }, ['dissolve'], false);
    expect(direct.ok).toBe(true);
    expect(direct.events).toHaveLength(1);
    expect(controller.counters.produced.H2CO3).toBe(1);
    expect(controller.counters.chains).toBe(0);

    controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp', 'highPressure'], true);
    controller.runLabReaction('haber_process', { N2: 1, H2: 3 }, ['highTemp', 'highPressure'], true);
    expect(controller.outcome).toBe('cleared');
    // 剩余步数充足 + 主目标完成 → 2 星；连锁挑战未完成 → 不是 3 星
    expect(controller.getStarStatus()).toEqual({ main: true, twoStar: true, extra: false, stars: 2 });
  });

  it('实验台选择量超过库存时拒绝执行且库存不变', () => {
    const level = LEVEL_MAP[10];
    const inv = newInventory({ H2: 2, O2: 1 });
    const controller = new GameController(level, inv, engine, { rng: mulberry32(12) });
    const res = controller.runLabReaction('h2_combustion', { H2: 3, O2: 1 }, ['ignite'], false);
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
    expect(inv.snapshot()).toEqual({ H2: 2, O2: 1 });
    expect(controller.counters.labRuns).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe('关卡可行性与“十关都能通关”的关键路径', () => {
  it('关卡 1~9 的自动反应原料路径可被验证（目标可由允许反应产出）', () => {
    // 关卡 4：H4 + O2 体系 → 2 H2O
    const l4 = new Inventory(SUBSTANCES, { H: 4, O: 2 });
    const ev4 = engine.runAutoChain(l4, { trigger: 'board', allowed: LEVEL_MAP[4].allowedReactions, ambient: LEVEL_MAP[4].ambientConditions, catalysts: {} });
    expect(ev4.some((e) => e.reactionId === 'h2_combustion')).toBe(true);
    expect(l4.count('H2O')).toBe(2);

    // 关卡 6：C 2 + O 8 → 分两次自动燃烧可得到 2 CO2（先积 O2 再引入 C）
    const l6 = new Inventory(SUBSTANCES, { C: 1, O: 4 });
    const ev6a = engine.runAutoChain(l6, { trigger: 'board', allowed: LEVEL_MAP[6].allowedReactions, ambient: LEVEL_MAP[6].ambientConditions, catalysts: {} });
    expect(ev6a.some((e) => e.reactionId === 'c_combustion')).toBe(true);
    expect(l6.count('CO2')).toBe(1);

    // 关卡 8：Na 2 + Cl 2 → 2 NaCl
    const l8 = new Inventory(SUBSTANCES, { Na: 2, Cl: 2 });
    const ev8 = engine.runAutoChain(l8, { trigger: 'board', allowed: LEVEL_MAP[8].allowedReactions, ambient: LEVEL_MAP[8].ambientConditions, catalysts: {} });
    expect(ev8.some((e) => e.reactionId === 'nacl_formation')).toBe(true);
    expect(l8.count('NaCl')).toBe(2);

    // 关卡 9：N 4 + H 6 → 2 N2 + 3 H2
    const l9 = new Inventory(SUBSTANCES, { N: 4, H: 6 });
    engine.runAutoChain(l9, { trigger: 'board', allowed: LEVEL_MAP[9].allowedReactions, ambient: LEVEL_MAP[9].ambientConditions, catalysts: {} });
    expect(l9.count('N2')).toBe(2);
    expect(l9.count('H2')).toBe(3);
  });

  it('第 3 关棋盘与元素配置可支撑目标：从真实棋盘起步进行 25 步模拟不会卡死', () => {
    const level = LEVEL_MAP[3];
    const inv = newInventory();
    const controller = new GameController(level, inv, engine, { rng: mulberry32(2025) });
    let grid: Grid = controller.grid;
    for (let i = 0; i < 25; i += 1) {
      if (controller.outcome !== 'playing') break;
      const swap = findValidSwap(grid);
      expect(swap, `第 ${i + 1} 步应存在有效交换`).not.toBeNull();
      const before = cloneGrid(grid);
      const res = controller.trySwap(swap!.a, swap!.b);
      expect(res.valid).toBe(true);
      expect(res.finalGrid).toEqual(controller.grid);
      grid = controller.grid;
      expect(grid).not.toEqual(before);
      expect(findMatches(grid).cells).toEqual([]);
    }
  });
});
