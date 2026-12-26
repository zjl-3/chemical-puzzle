import { describe, expect, it } from 'vitest';
import { createChemistryEngine } from '../src/data/index';
import { SUBSTANCES, SUBSTANCE_MAP } from '../src/data/substances';
import { REACTIONS } from '../src/data/reactions';
import { LEVELS, TOTAL_LEVELS } from '../src/data/levels';
import { parseFormula, sameComposition } from '../src/core/chemistry/formula';
import { EnvironmentSystem } from '../src/core/environment';
import { findBySpecies, inertGrid, makeGrid, setCell } from './helpers';
import { planMatchGroup } from '../src/core/molecule';
import { countAtoms } from '../src/core/board';

const engine = createChemistryEngine();
const ALL_REACTIONS = REACTIONS.map((r) => r.id);

describe('化学数据与守恒校验', () => {
  it('全部物质 / 反应数据通过 ChemistryEngine 的完整性校验', () => {
    expect(engine.validateReactionData()).toEqual([]);
  });

  it('每种非道具物质的化学式与元素组成一致，摩尔质量为正', () => {
    for (const s of SUBSTANCES) {
      if (s.category === 'special') continue;
      expect(sameComposition(parseFormula(s.formula), s.composition), s.id).toBe(true);
      expect(s.molarMass, s.id).toBeGreaterThan(0);
    }
  });

  it('每条反应严格满足原子守恒（独立于引擎校验器重新计算）', () => {
    for (const r of REACTIONS) {
      const left: Record<string, number> = {};
      const right: Record<string, number> = {};
      for (const t of r.reactants) {
        for (const [el, n] of Object.entries(SUBSTANCE_MAP[t.species].composition)) {
          left[el] = (left[el] ?? 0) + n * t.coeff;
        }
      }
      for (const t of r.products) {
        for (const [el, n] of Object.entries(SUBSTANCE_MAP[t.species].composition)) {
          right[el] = (right[el] ?? 0) + n * t.coeff;
        }
      }
      expect(left, r.id).toEqual(right);
      const tileIn = r.reactants.reduce((s, t) => s + t.coeff, 0);
      const tileOut = r.products.reduce((s, t) => s + t.coeff, 0);
      expect(tileOut, `${r.id} 产物棋子数不得超过反应物棋子数`).toBeLessThanOrEqual(tileIn);
    }
  });

  it('元素成键规则满足原子守恒：每 atomsPerProduct 个原子生成 1 个产物分子', () => {
    const elementsWithBond = SUBSTANCES.filter((s) => s.bond);
    expect(elementsWithBond.map((s) => s.id).sort()).toEqual(['Cl', 'H', 'N', 'O']);
    for (const el of elementsWithBond) {
      const bond = el.bond!;
      const product = SUBSTANCE_MAP[bond.product];
      expect(product, el.id).toBeTruthy();
      expect(product.composition[el.id]).toBe(bond.atomsPerProduct);
    }
    // 金属 / 碳没有双原子分子成键规则，遵守“不同元素成键规则不同”
    for (const id of ['C', 'Na', 'Zn', 'Cs']) {
      expect(SUBSTANCE_MAP[id].bond).toBeUndefined();
    }
  });

  it('卡片视觉与导电性数据完整：金属 / 酸碱溶液导电，水与气体不导电', () => {
    for (const id of ['Zn', 'Na', 'Cs', 'HCl', 'H2SO4', 'NaOH', 'CsOH', 'C']) {
      expect(SUBSTANCE_MAP[id].conductivity, id).toBeGreaterThanOrEqual(0.35);
    }
    for (const id of ['H2', 'O2', 'N2', 'Cl2', 'CO2', 'NaCl', 'H2O']) {
      expect(SUBSTANCE_MAP[id].conductivity, id).toBeLessThan(0.35);
    }
  });
});

describe('ChemistryEngine：配比、条件与催化剂', () => {
  const env = new EnvironmentSystem(8);

  it('2H₂ + O₂ 满足配比才可反应；1 个 H₂ 不足', () => {
    const grid = makeGrid([
      ['H2', 'O2', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    const ctx = { allowed: ALL_REACTIONS, ambient: ['ignite' as const] };
    expect(engine.canReactNow('h2_combustion', grid, env, ctx)).toBe(false);

    setCell(grid, 0, 2, 'H2');
    // H2 - O2 - H2 连成一片
    expect(engine.canReactNow('h2_combustion', grid, env, ctx)).toBe(true);
  });

  it('缺少点燃条件时不反应；局部高温（≥120°C）或相邻点火器可满足点燃', () => {
    const grid = makeGrid([
      ['H2', 'O2', 'H2', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('h2_combustion', grid, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(false);

    const hot = new EnvironmentSystem(8);
    hot.addHeat({ r: 0, c: 1 }, 200, 1);
    expect(hot.tempAt({ r: 0, c: 1 })).toBeGreaterThanOrEqual(120);
    expect(engine.canReactNow('h2_combustion', grid, hot, { allowed: ALL_REACTIONS, ambient: [] })).toBe(true);

    const gridWithIgniter = makeGrid([
      ['H2', 'O2', 'H2', 'igniter', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    const inst = engine.findNextReaction(gridWithIgniter, env, { allowed: ALL_REACTIONS, ambient: [] });
    expect(inst?.reaction.id).toBe('h2_combustion');
    expect(inst?.usedProps).toEqual([{ r: 0, c: 3 }]);
  });

  it('碳完全燃烧需要点燃与充足氧气（反应中心 2 格内 ≥2 个 O₂）', () => {
    const oneO2 = makeGrid([
      ['C', 'O2', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('c_combustion', oneO2, env, { allowed: ALL_REACTIONS, ambient: ['ignite'] })).toBe(false);

    const twoO2 = makeGrid([
      ['C', 'O2', '.', '.', '.', '.', '.', '.'],
      ['.', 'O2', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('c_combustion', twoO2, env, { allowed: ALL_REACTIONS, ambient: ['ignite'] })).toBe(true);
  });

  it('酸碱中和严格按配比：H₂SO₄ 需要 2 个 NaOH', () => {
    const oneBase = makeGrid([
      ['H2SO4', 'NaOH', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('neutralization_h2so4', oneBase, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(false);
    setCell(oneBase, 1, 0, 'NaOH');
    expect(engine.canReactNow('neutralization_h2so4', oneBase, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(true);
  });

  it('酸只与注册的适用物质反应：HCl 不与 H₂O / CO₂ / O₂ 反应', () => {
    const grid = makeGrid([
      ['HCl', 'H2O', 'CO2', 'O2', 'NaCl', 'Cl2', 'H2', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(
      engine.findReadyHints(grid, env, {
        allowed: ['zn_hcl', 'zn_h2so4', 'neutralization_hcl', 'neutralization_h2so4', 'na_cl2', 'cs_water'],
        ambient: []
      })
    ).toEqual([]);
  });

  it('锌与酸：1 个 HCl 不足，2 个 HCl 与 Zn 连通可反应；H₂SO₄ 只需 1 个', () => {
    const base = makeGrid([
      ['Zn', 'HCl', 'HCl', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('zn_hcl', base, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(true);
    const single = makeGrid([
      ['Zn', 'HCl', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('zn_hcl', single, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(false);

    const sulfuric = makeGrid([
      ['Zn', 'H2SO4', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('zn_h2so4', sulfuric, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(true);
  });

  it('合成氨需要高温、高压与 Fe 催化剂同时满足', () => {
    const rows = [
      ['N2', 'H2', 'H2', 'H2', 'Fe', '.', '.', '.'],
      ['.', '.', '.', 'heatpack', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ];
    const grid = makeGrid(rows);
    const happy = { allowed: ALL_REACTIONS, ambient: ['highPressure' as const] };
    // 没有高温包相邻（Fe / heatpack 在右侧，heatpack 实际邻接第 3 个 H2 的右边？）
    expect(engine.canReactNow('haber', grid, env, happy)).toBe(true);
    // 去掉高温包 → 缺 highTemp
    const noHeat = makeGrid(rows.map((row) => row.map((x) => (x === 'heatpack' ? '.' : x))));
    expect(engine.canReactNow('haber', noHeat, env, happy)).toBe(false);
    // 去掉 Fe → 缺催化剂
    const noFe = makeGrid(rows.map((row) => row.map((x) => (x === 'Fe' ? '.' : x))));
    expect(engine.canReactNow('haber', noFe, env, happy)).toBe(false);
    // 去掉高压 → 缺 highPressure
    expect(engine.canReactNow('haber', grid, env, { allowed: ALL_REACTIONS, ambient: [] })).toBe(false);
  });

  it('铯与水需要 2 个 Cs 与 2 个 H₂O 连通，1 个 Cs 不满足配比', () => {
    const grid = makeGrid([
      ['Cs', 'H2O', 'H2O', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    const envLocal = new EnvironmentSystem(8);
    expect(engine.canReactNow('cs_water', grid, envLocal, { allowed: ALL_REACTIONS, ambient: [] })).toBe(false);
    setCell(grid, 1, 0, 'Cs');
    expect(engine.canReactNow('cs_water', grid, envLocal, { allowed: ALL_REACTIONS, ambient: [] })).toBe(true);
  });

  it('氯气与氢氧化钠歧化：1:2 配比，1 个 NaOH 不反应、2 个连通 NaOH 才触发', () => {
    const grid = makeGrid([
      ['Cl2', 'NaOH', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    const envLocal = new EnvironmentSystem(8);
    const ctx = { allowed: ['cl2_naoh'], ambient: [] };
    expect(engine.canReactNow('cl2_naoh', grid, envLocal, ctx)).toBe(false);
    setCell(grid, 1, 1, 'NaOH');
    expect(engine.canReactNow('cl2_naoh', grid, envLocal, ctx)).toBe(true);
    // 1 个 Cl₂ 与 1 个 NaOH 不足以生成 1 份产物：反应物系数必须全部满足
    const oneBase = makeGrid([
      ['Cl2', 'NaOH', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.canReactNow('cl2_naoh', oneBase, envLocal, ctx)).toBe(false);
  });

  it('关卡 allowed 列表限制：未开放的反应即使条件满足也不会被选中', () => {
    const grid = makeGrid([
      ['Zn', 'HCl', 'HCl', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    expect(engine.findNextReaction(grid, env, { allowed: [], ambient: [] })).toBeNull();
    expect(engine.findNextReaction(grid, env, { allowed: ['zn_hcl'], ambient: [] })?.reaction.id).toBe('zn_hcl');
  });
});

describe('LevelSystem：关卡数据与可完成性静态校验', () => {
  it('共 12 关、5 个阶段，覆盖全部 5 个成长阶段', () => {
    expect(TOTAL_LEVELS).toBe(LEVELS.length);
    expect(LEVELS.length).toBe(12);
    expect(new Set(LEVELS.map((l) => l.stage))).toEqual(new Set([1, 2, 3, 4, 5]));
  });

  it('每关的池 / 种子 / 允许反应 / 目标引用均有效', () => {
    for (const level of LEVELS) {
      for (const sp of level.pool) expect(SUBSTANCE_MAP[sp], `L${level.id} pool ${sp}`).toBeTruthy();
      for (const sp of Object.keys(level.seeds)) expect(SUBSTANCE_MAP[sp], `L${level.id} seed ${sp}`).toBeTruthy();
      for (const rid of level.allowedReactions) {
        expect(engine.getReaction(rid), `L${level.id} reaction ${rid}`).toBeTruthy();
        expect(engine.isReactionValid(rid), `L${level.id} reaction ${rid} 数据有效`).toBe(true);
      }
      const matchableKinds = new Set(level.pool.filter((sp) => SUBSTANCE_MAP[sp].matchable));
      expect(matchableKinds.size, `L${level.id} 至少 2 种可匹配物质`).toBeGreaterThanOrEqual(2);
      expect(level.twoStarMovesLeft).toBeLessThanOrEqual(level.moves);
      expect(level.goals.length).toBeGreaterThan(0);
      expect(level.unlocks.length, `L${level.id} 导览要点`).toBeGreaterThanOrEqual(2);
    }
  });

  it('每关目标物质都能由本关池 / 种子通过成键与允许反应推导出来', () => {
    for (const level of LEVELS) {
      const reachable = new Set<string>([...level.pool, ...Object.keys(level.seeds)]);
      // 成键规则闭包
      let changed = true;
      while (changed) {
        changed = false;
        for (const id of [...reachable]) {
          const sub = SUBSTANCE_MAP[id];
          if (sub?.bond && !reachable.has(sub.bond.product)) {
            reachable.add(sub.bond.product);
            changed = true;
          }
        }
        for (const rid of level.allowedReactions) {
          const spec = engine.getReaction(rid)!;
          if (spec.reactants.every((t) => reachable.has(t.species))) {
            for (const p of spec.products) {
              if (!reachable.has(p.species)) {
                reachable.add(p.species);
                changed = true;
              }
            }
          }
        }
        if (reachable.has('H2O') && level.allowedReactions.includes('carbonic_acid')) reachable.add('H2CO3');
        if (reachable.has('Cs') && reachable.has('H2O') && level.allowedReactions.includes('cs_water')) {
          reachable.add('CsOH');
          reachable.add('H2');
        }
      }
      for (const goal of [...level.goals, level.extraChallenge.goal]) {
        if (goal.type === 'produce' || goal.type === 'clear') {
          expect(reachable.has(goal.species ?? ''), `L${level.id} 目标 ${goal.species} 可达`).toBe(true);
        }
        if (goal.type === 'react' && goal.reactionId) {
          expect(level.allowedReactions.includes(goal.reactionId), `L${level.id} 目标反应 ${goal.reactionId} 已开放`).toBe(true);
        }
        if (goal.type === 'react' && !goal.reactionId) {
          expect(level.allowedReactions.length, `L${level.id} 需要允许反应`).toBeGreaterThan(0);
        }
        if (goal.type === 'electric') {
          const hasEmitter = level.allowedReactions.some((rid) => engine.getReaction(rid)!.effect.emitsElectrons > 0);
          const hasChargeSeed = level.pool.includes('chargeseed') || 'chargeseed' in level.seeds;
          expect(hasEmitter || hasChargeSeed, `L${level.id} 电链目标需要电子来源`).toBe(true);
        }
        if (goal.type === 'nuclear') {
          const hasNuclearCore = level.pool.some((sp) => sp === 'fission' || sp === 'fusion') ||
            'fission' in level.seeds || 'fusion' in level.seeds;
          expect(hasNuclearCore, `L${level.id} 核目标需要核道具`).toBe(true);
        }
        if (goal.type === 'chain') {
          const reactive = level.allowedReactions.length > 0 || level.pool.includes('chargeseed') || 'chargeseed' in level.seeds;
          expect(reactive, `L${level.id} 连锁目标需要可反应机制`).toBe(true);
        }
      }
    }
  });

  it('成长顺序合理：前期关卡不出现后期反应物 / 核道具', () => {
    const early = LEVELS.filter((l) => l.stage <= 2);
    for (const level of early) {
      expect(['Zn', 'Cs', 'fission', 'fusion'].some((x) => [...level.pool, ...Object.keys(level.seeds)].includes(x)), `L${level.id}`).toBe(false);
    }
    const last = LEVELS.find((l) => l.id === 12)!;
    expect(last.pool).toContain('fusion');
    expect(last.allowedReactions).toContain('haber');
    expect(last.allowedReactions).toContain('cs_water');
  });
});

describe('MoleculeSystem 纯函数：原子守恒与落点', () => {
  it('planMatchGroup 对 3 / 4 / 5 个氧原子严格守恒并优先放在末端', () => {
    const O = SUBSTANCE_MAP.O;
    const end = { r: 2, c: 5 };
    const three = planMatchGroup(O, [{ r: 2, c: 3 }, { r: 2, c: 4 }, end], end);
    expect(three.productCount).toBe(1);
    expect(three.leftover).toBe(1);
    expect(three.placements[0]).toEqual({ pos: end, species: 'O2', kind: 'product' });
    expect(three.freed).toHaveLength(1);

    const four = planMatchGroup(O, [{ r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }, end], end);
    expect(four.productCount).toBe(2);
    expect(four.leftover).toBe(0);
    expect(four.placements.filter((p) => p.kind === 'product')).toHaveLength(2);
    expect(four.freed).toHaveLength(2);

    const five = planMatchGroup(O, [{ r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }, end], end);
    expect(five.productCount).toBe(2);
    expect(five.leftover).toBe(1);
    expect(five.freed).toHaveLength(2);
    // 原子守恒
    const grid = makeGrid([
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', 'O', 'O', 'O', 'O', 'O', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.'],
      ['.', '.', '.', '.', '.', '.', '.', '.']
    ]);
    const before = countAtoms(grid, (id) => SUBSTANCE_MAP[id]?.composition ?? {});
    expect(before.O).toBe(5);
    const plan = planMatchGroup(O, [{ r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }, end], end);
    expect(plan.productCount * 2 + plan.leftover).toBe(5);
  });

  it('工具函数 findBySpecies 能定位指定物质', () => {
    const grid = inertGrid(4);
    setCell(grid, 0, 0, 'O2');
    expect(findBySpecies(grid, 'O2')).toEqual([{ r: 0, c: 0 }]);
  });
});
