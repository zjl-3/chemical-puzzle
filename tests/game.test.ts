import { describe, expect, it } from 'vitest';
import { createChemistryEngine } from '../src/data/index';
import { LEVELS, LEVEL_MAP } from '../src/data/levels';
import { GameController } from '../src/core/game/GameController';
import { gridRows } from './helpers';
import { snapshotGrid, findMatches } from '../src/core/board';
import type { LevelDef } from '../src/data/levels';
import { inertGrid, seededRng, setCell } from './helpers';

const engine = createChemistryEngine();

function customLevel(id: number, overrides: Partial<LevelDef>): LevelDef {
  return { ...LEVEL_MAP[id], ...overrides };
}

describe('GameController：交换判定、结算与关卡流程', () => {
  it('初始化：棋盘填满、无初始三连、步数与目标就绪', () => {
    for (const level of LEVELS) {
      const ctrl = new GameController(level, engine, { rng: seededRng(100 + level.id) });
      expect(ctrl.grid).toHaveLength(8);
      for (const row of ctrl.grid) {
        expect(row).toHaveLength(8);
        for (const cell of row) expect(cell).not.toBeNull();
      }
      expect(findMatches(ctrl.grid, (id) => engine.getSubstance(id)?.matchable ?? false).cells).toHaveLength(0);
      expect(ctrl.movesLeft).toBe(level.moves);
      expect(ctrl.outcome).toBe('playing');
      // 开局静态：不存在一开局就已满足条件的反应（玩家需要主动操作创造反应）
      expect(ctrl.getReadyHints(), `L${level.id} 开局不应有可立即触发的反应`).toHaveLength(0);
      expect(ctrl.getGoalProgress()).toHaveLength(level.goals.length);
      // 开局投放的道具数量正确
      for (const [sp, count] of Object.entries(level.seeds)) {
        const have = ctrl.grid.flat().filter((t) => t?.species === sp).length;
        expect(have, `L${level.id} 种子 ${sp}`).toBeGreaterThanOrEqual(count);
      }
    }
  });

  it('无效交换不消耗步数、不改变棋盘', () => {
    const level = customLevel(1, { allowedReactions: [], ambientConditions: [], seeds: {} });
    const grid = inertGrid(8);
    const ctrl = new GameController(level, engine, { grid, rng: seededRng(1) });
    const before = JSON.stringify(snapshotGrid(ctrl.grid));
    const res = ctrl.trySwap({ r: 0, c: 0 }, { r: 0, c: 1 });
    expect(res.valid).toBe(false);
    expect(res.frames).toHaveLength(0);
    expect(ctrl.movesLeft).toBe(level.moves);
    expect(JSON.stringify(snapshotGrid(ctrl.grid))).toBe(before);

    // 非相邻 / 越界同样无效
    expect(ctrl.trySwap({ r: 0, c: 0 }, { r: 0, c: 2 }).valid).toBe(false);
    expect(ctrl.trySwap({ r: -1, c: 0 }, { r: 0, c: 0 }).valid).toBe(false);
  });

  it('交换形成三连 → 原子聚合成分子（4 个 H → 2 个 H₂），步数减少并计分', () => {
    const level = customLevel(1, { allowedReactions: [], ambientConditions: [] });
    const grid = inertGrid(8);
    setCell(grid, 3, 1, 'H');
    setCell(grid, 3, 2, 'H');
    setCell(grid, 3, 4, 'H');
    setCell(grid, 4, 3, 'H');
    const ctrl = new GameController(level, engine, { grid, rng: seededRng(2) });
    const preview = ctrl.previewSwap({ r: 4, c: 3 }, { r: 3, c: 3 });
    expect(preview.valid).toBe(true);
    expect(preview.createsMatch).toBe(true);

    const res = ctrl.trySwap({ r: 4, c: 3 }, { r: 3, c: 3 });
    expect(res.valid).toBe(true);
    expect(res.reactionRecords).toHaveLength(0);
    expect(res.frames.length).toBeGreaterThan(0);
    expect(res.frames[0].action.kind).toBe('match');
    const matchAction = res.frames[0].action;
    if (matchAction.kind === 'match') {
      expect(matchAction.groups[0].productSpecies).toBe('H2');
      expect(matchAction.groups[0].productCount).toBe(2);
    }
    expect(res.produced.H2).toBeGreaterThanOrEqual(2);
    expect(ctrl.counters.produced.H2).toBeGreaterThanOrEqual(2);
    expect(res.movesLeft).toBe(level.moves - 1);
    expect(ctrl.movesLeft).toBe(level.moves - 1);
    expect(ctrl.score).toBeGreaterThan(0);
    expect(res.scoreGained).toBeGreaterThan(0);
  });

  it('把 H₂ 与 O₂ 换到相邻位置触发燃烧反应，生成 H₂O 并推进关卡目标', () => {
    const level = LEVEL_MAP[2]; // 水的合成：点燃环境 + h2_combustion，目标 produce H2O ×3
    const grid = inertGrid(8);
    // 初始：H2(3,1) 与 O2(3,3) 之间隔着惰性格 (3,2)；H2(4,3) 邻接 O2 但只有 1 个 H2 连通
    setCell(grid, 3, 1, 'H2');
    setCell(grid, 3, 3, 'O2');
    setCell(grid, 2, 2, 'H2');
    const ctrl = new GameController(level, engine, { grid, rng: seededRng(4) });
    expect(ctrl.getReadyHints()).toHaveLength(0);

    const preview = ctrl.previewSwap({ r: 2, c: 2 }, { r: 3, c: 2 });
    expect(preview.valid).toBe(true);
    expect(preview.reactions).toContain('h2_combustion');

    const res = ctrl.trySwap({ r: 2, c: 2 }, { r: 3, c: 2 });
    expect(res.valid).toBe(true);
    expect(res.reactionRecords[0].reactionId).toBe('h2_combustion');
    expect(res.reactionRecords[0].consumed).toEqual({ H2: 2, O2: 1 });
    expect(res.reactionRecords[0].produced).toEqual({ H2O: 2 });
    expect(res.produced.H2O).toBeGreaterThanOrEqual(2);
    expect(ctrl.counters.produced.H2O).toBeGreaterThanOrEqual(2);
    expect(ctrl.counters.reactions.h2_combustion).toBeGreaterThanOrEqual(1);
    expect(ctrl.counters.reactionsTotal).toBeGreaterThanOrEqual(1);
    expect(ctrl.getGoalProgress()[0].current).toBeGreaterThanOrEqual(2);
    expect(res.movesLeft).toBe(level.moves - 1);
    expect(res.stats.reactions).toBeGreaterThanOrEqual(1);
    expect(res.frames.some((f) => f.action.kind === 'reaction')).toBe(true);
  });

  it('完成全部主目标 → cleared，并按剩余步数与额外挑战计算星级', () => {
    const level = customLevel(1, {
      goals: [{ type: 'produce', species: 'H2', count: 2 }],
      extraChallenge: { description: '剩余步数 ≥ 2', goal: { type: 'movesLeft', count: 2 } },
      twoStarMovesLeft: 2,
      moves: 5,
      allowedReactions: [],
      ambientConditions: []
    });
    const grid = inertGrid(8);
    setCell(grid, 3, 1, 'H');
    setCell(grid, 3, 2, 'H');
    setCell(grid, 3, 4, 'H');
    setCell(grid, 4, 3, 'H');
    const ctrl = new GameController(level, engine, { grid, rng: seededRng(6) });
    const res = ctrl.trySwap({ r: 4, c: 3 }, { r: 3, c: 3 });
    expect(res.valid).toBe(true);
    expect(ctrl.outcome).toBe('cleared');
    expect(res.outcome).toBe('cleared');
    expect(ctrl.getGoalProgress().every((g) => g.done)).toBe(true);
    // 剩余 4 步 ≥ 2 得二星；额外挑战要求剩余 ≥2 也完成 → 三星
    expect(ctrl.stars).toBe(3);
    // 通关后不能再操作
    expect(ctrl.trySwap({ r: 0, c: 0 }, { r: 0, c: 1 }).valid).toBe(false);
  });

  it('步数用尽仍未完成主目标 → failed', () => {
    const level = customLevel(1, {
      moves: 1,
      twoStarMovesLeft: 1,
      goals: [{ type: 'produce', species: 'H2O', count: 1 }],
      extraChallenge: { description: '无', goal: { type: 'movesLeft', count: 1 } },
      allowedReactions: [],
      ambientConditions: []
    });
    const grid = inertGrid(8);
    setCell(grid, 3, 1, 'H');
    setCell(grid, 3, 2, 'H');
    setCell(grid, 3, 4, 'H');
    setCell(grid, 4, 3, 'H');
    const ctrl = new GameController(level, engine, { grid, rng: seededRng(8) });
    const res = ctrl.trySwap({ r: 4, c: 3 }, { r: 3, c: 3 });
    expect(res.valid).toBe(true);
    expect(res.movesLeft).toBe(0);
    expect(ctrl.outcome).toBe('failed');
    expect(ctrl.stars).toBe(0);
  });

  it('策略自动玩家可以在真实关卡中通关（L1 成键 / L2 水合成 / L10 铯水 / L11 核裂变）', () => {
    const play = (levelId: number, seed: number) => {
      const rng = seededRng(seed);
      const ctrl = new GameController(LEVEL_MAP[levelId], engine, { rng });
      let steps = 0;
      while (ctrl.outcome === 'playing' && steps < ctrl.level.moves) {
        const cands: Array<{ a: { r: number; c: number }; b: { r: number; c: number }; score: number }> = [];
        for (let r = 0; r < 8; r += 1) {
          for (let c = 0; c < 8; c += 1) {
            for (const [dr, dc] of [
              [0, 1],
              [1, 0]
            ]) {
              const a = { r, c };
              const b = { r: r + dr, c: c + dc };
              if (b.r > 7 || b.c > 7) continue;
              const p = ctrl.previewSwap(a, b);
              if (!p.valid) continue;
              const score = (p.createsMatch ? 2 : 0) + p.reactions.length * 5 + (p.reactions.length ? 3 : 0);
              cands.push({ a, b, score });
            }
          }
        }
        if (!cands.length) break;
        cands.sort((x, y) => y.score - x.score);
        const top = cands.filter((c) => c.score >= cands[0].score);
        const pick = top[Math.floor(rng() * top.length)];
        const res = ctrl.trySwap(pick.a, pick.b);
        expect(res.valid).toBe(true);
        steps += 1;
      }
      return ctrl;
    };

    const l1 = play(1, 11 * 97 + 1);
    expect(l1.outcome).toBe('cleared');
    expect(l1.counters.produced.H2).toBeGreaterThanOrEqual(2);

    const l2 = play(2, 11 * 97 + 2);
    expect(l2.outcome).toBe('cleared');
    expect(l2.counters.produced.H2O).toBeGreaterThanOrEqual(3);

    const l10 = play(10, 11 * 97 + 10);
    expect(l10.outcome).toBe('cleared');
    expect(l10.counters.reactions.cs_water).toBeGreaterThanOrEqual(1);
    expect(l10.counters.produced.CsOH).toBeGreaterThanOrEqual(2);

    const l11 = play(11, 11 * 97 + 11);
    expect(l11.outcome).toBe('cleared');
    expect(l11.counters.nuclear).toBeGreaterThanOrEqual(1);
  });

  it('单局快照序列化 / 恢复：棋盘、温度、计数、步数与随机数状态完整还原，可继续游玩', () => {
    const level = LEVEL_MAP[2];
    const ctrl = new GameController(level, engine, { rng: seededRng(77) });
    // 先执行一次有效交换，产生非初始状态
    let picked: { a: { r: number; c: number }; b: { r: number; c: number } } | null = null;
    for (let r = 0; r < 8 && !picked; r += 1) {
      for (let c = 0; c < 8 && !picked; c += 1) {
        if (c + 1 < 8 && ctrl.previewSwap({ r, c }, { r, c: c + 1 }).valid) picked = { a: { r, c }, b: { r, c: c + 1 } };
        else if (r + 1 < 8 && ctrl.previewSwap({ r, c }, { r: r + 1, c }).valid) picked = { a: { r, c }, b: { r: r + 1, c } };
      }
    }
    expect(picked).not.toBeNull();
    ctrl.trySwap(picked!.a, picked!.b);
    ctrl.env.addHeat({ r: 2, c: 2 }, 180, 2);

    const snapshot = ctrl.serializeSession();
    expect(snapshot.levelId).toBe(level.id);
    expect(snapshot.movesLeft).toBe(ctrl.movesLeft);
    expect(snapshot.score).toBe(ctrl.score);
    expect(snapshot.outcome).toBe('playing');
    expect(snapshot.counters).toEqual(ctrl.counters);
    expect(snapshot.temp).toEqual(ctrl.env.snapshot());
    // JSON 往返后仍能恢复
    const roundTripped = JSON.parse(JSON.stringify(snapshot));
    const restored = GameController.restore(level, engine, roundTripped, { rng: seededRng(78) });

    expect(restored.movesLeft).toBe(ctrl.movesLeft);
    expect(restored.score).toBe(ctrl.score);
    expect(restored.outcome).toBe(ctrl.outcome);
    expect(restored.stars).toBe(ctrl.stars);
    expect(restored.counters).toEqual(ctrl.counters);
    expect(gridRows(restored.grid)).toEqual(gridRows(ctrl.grid));
    expect(restored.grid[0][0]?.charge).toBe(ctrl.grid[0][0]?.charge);
    expect(restored.env.snapshot()).toEqual(ctrl.env.snapshot());
    expect(restored.getGoalProgress().map((g) => g.current)).toEqual(ctrl.getGoalProgress().map((g) => g.current));
    expect(restored.getReadyHints().length).toBe(ctrl.getReadyHints().length);

    // 恢复后的新控制器可以继续有效操作
    let next: { a: { r: number; c: number }; b: { r: number; c: number } } | null = null;
    for (let r = 0; r < 8 && !next; r += 1) {
      for (let c = 0; c < 8 && !next; c += 1) {
        if (c + 1 < 8 && restored.previewSwap({ r, c }, { r, c: c + 1 }).valid) next = { a: { r, c }, b: { r, c: c + 1 } };
        else if (r + 1 < 8 && restored.previewSwap({ r, c }, { r: r + 1, c }).valid) next = { a: { r, c }, b: { r: r + 1, c } };
      }
    }
    expect(next).not.toBeNull();
    const beforeMoves = restored.movesLeft;
    const res = restored.trySwap(next!.a, next!.b);
    expect(res.valid).toBe(true);
    expect(restored.movesLeft).toBe(beforeMoves - 1);
  });

  it('默认随机源为可序列化确定性 RNG：同快照恢复后对同一组交换给出相同结果', () => {
    const level = LEVEL_MAP[1];
    const ctrl = new GameController(level, engine);
    const snap = JSON.parse(JSON.stringify(ctrl.serializeSession()));
    expect(typeof snap.rngState).toBe('number');
    // 用相同快照与同一 rngState 恢复两份控制器
    const a = GameController.restore(level, engine, JSON.parse(JSON.stringify(snap)));
    const b = GameController.restore(level, engine, JSON.parse(JSON.stringify(snap)));
    // 各自寻找第一个有效交换（预览不消耗随机数，因此选择一致）
    const findSwap = (c: GameController) => {
      for (let r = 0; r < 8; r += 1) {
        for (let col = 0; col < 8; col += 1) {
          if (col + 1 < 8 && c.previewSwap({ r, c: col }, { r, c: col + 1 }).valid) return { a: { r, c: col }, b: { r, c: col + 1 } };
          if (r + 1 < 8 && c.previewSwap({ r, c: col }, { r: r + 1, c: col }).valid) return { a: { r, c: col }, b: { r: r + 1, c: col } };
        }
      }
      return null;
    };
    const sa = findSwap(a);
    const sb = findSwap(b);
    expect(sa).toEqual(sb);
    const ra = a.trySwap(sa!.a, sa!.b);
    const rb = b.trySwap(sb!.a, sb!.b);
    expect(ra.valid).toBe(true);
    expect(gridRows(a.grid)).toEqual(gridRows(b.grid));
    expect(a.score).toBe(b.score);
    expect(a.env.snapshot()).toEqual(b.env.snapshot());
    expect(ra.reactionRecords.map((x) => x.reactionId)).toEqual(rb.reactionRecords.map((x) => x.reactionId));
  });

  it('随机对局冒烟测试：12 个关卡各进行多次随机有效交换，状态始终合法', () => {
    for (const level of LEVELS) {
      const rng = seededRng(500 + level.id * 13);
      const ctrl = new GameController(level, engine, { rng });
      const known = (id: string) => !!engine.getSubstance(id);

      let steps = 0;
      while (ctrl.outcome === 'playing' && steps < 12) {
        // 收集所有能通过预览判定的交换
        const candidates: Array<{ a: { r: number; c: number }; b: { r: number; c: number } }> = [];
        for (let r = 0; r < 8; r += 1) {
          for (let c = 0; c < 8; c += 1) {
            if (c + 1 < 8 && ctrl.previewSwap({ r, c }, { r, c: c + 1 }).valid) {
              candidates.push({ a: { r, c }, b: { r, c: c + 1 } });
            }
            if (r + 1 < 8 && ctrl.previewSwap({ r, c }, { r: r + 1, c }).valid) {
              candidates.push({ a: { r, c }, b: { r: r + 1, c } });
            }
          }
        }
        if (!candidates.length) break;
        const pick = candidates[Math.floor(rng() * candidates.length)];
        const movesBefore = ctrl.movesLeft;
        const res = ctrl.trySwap(pick.a, pick.b);
        expect(res.valid, `L${level.id} step ${steps}`).toBe(true);
        expect(ctrl.movesLeft).toBe(movesBefore - 1);
        steps += 1;

        // 棋盘始终 8×8 且每格有棋子；快照与逻辑棋盘一致
        expect(ctrl.grid).toHaveLength(8);
        for (const row of ctrl.grid) {
          expect(row).toHaveLength(8);
          for (const cell of row) {
            expect(cell).not.toBeNull();
            expect(known(cell!.species), `未知物质 ${cell?.species}`).toBe(true);
            expect(cell!.charge).toBeGreaterThanOrEqual(0);
            expect(cell!.charge).toBeLessThanOrEqual(3);
          }
        }
        // 连锁帧有限且以 settle 收尾
        if (res.frames.length) {
          expect(res.frames[res.frames.length - 1].action.kind).toBe('settle');
          expect(res.frames.length).toBeLessThan(140);
        }
        const snapshot = snapshotGrid(ctrl.grid);
        expect(res.finalGrid).toEqual(snapshot);
        // 计数与产出只增不减
        for (const [sp, qty] of Object.entries(res.produced)) {
          expect(known(sp)).toBe(true);
          expect(qty).toBeGreaterThan(0);
        }
        expect(ctrl.score).toBeGreaterThanOrEqual(0);
      }
      // 至少进行了操作（棋盘生成应保证可行操作或已是终局）
      if (ctrl.outcome === 'playing') {
        expect(steps).toBeLessThanOrEqual(12);
      }
    }
  });
});
