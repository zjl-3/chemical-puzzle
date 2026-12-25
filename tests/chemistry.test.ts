import { describe, expect, it } from 'vitest';
import { createChemistryEngine } from '../src/data/index';
import { SUBSTANCES } from '../src/data/substances';
import { REACTIONS } from '../src/data/reactions';
import { REACTION_TYPES } from '../src/data/reactionTypes';
import { parseFormula, sameComposition } from '../src/core/chemistry/formula';
import { ATOMIC_MASSES, molarMassOf } from '../src/data/atomicMasses';
import { ChemistryEngine, type RunContext } from '../src/core/chemistry/engine';
import { Pool } from '../src/core/chemistry/stock';
import type { ReactionSpec, Substance } from '../src/core/chemistry/types';

const engine = createChemistryEngine();

function ctx(overrides: Partial<RunContext> = {}): RunContext {
  return {
    trigger: 'lab',
    allowed: REACTIONS.map((r) => r.id),
    ambient: [],
    catalysts: {},
    ...overrides
  };
}

function forReaction(id: string, extra: Partial<RunContext> = {}): RunContext {
  return ctx({ allowed: [id], ...extra });
}

// ---------------------------------------------------------------------------
// 合成数据辅助（用于校验器 / 电荷守恒 / 循环保护测试）
// ---------------------------------------------------------------------------
function makeSub(id: string, formula: string, composition: Record<string, number>, extra: Partial<Substance> = {}): Substance {
  return {
    id,
    nameZh: id,
    nameEn: id,
    formula,
    displayFormula: formula,
    composition,
    charge: 0,
    molarMass: 10,
    category: 'molecule',
    structure: '测试结构',
    properties: ['测试性质'],
    summary: '测试物质',
    accent: '#ffffff',
    ...extra
  };
}

function makeReaction(partial: Partial<ReactionSpec> & Pick<ReactionSpec, 'id' | 'reactants' | 'products'>): ReactionSpec {
  return {
    nameZh: partial.id,
    nameEn: partial.id,
    equation: `${partial.id} 方程式`,
    reactionType: ['redox'],
    conditions: [],
    catalyst: null,
    energy: 'exothermic',
    reversible: false,
    trigger: 'auto',
    baseScore: 100,
    explanation: '测试说明',
    ...partial
  };
}

const TEST_TYPES = [{ id: 'redox', nameZh: '氧化还原反应', nameEn: 'Redox', description: '测试类型' }];

// ---------------------------------------------------------------------------
describe('公式解析与摩尔质量', () => {
  it('解析常见化学式（含括号与下标）', () => {
    expect(parseFormula('H2O')).toEqual({ H: 2, O: 1 });
    expect(parseFormula('H2CO3')).toEqual({ H: 2, C: 1, O: 3 });
    expect(parseFormula('NaCl')).toEqual({ Na: 1, Cl: 1 });
    expect(parseFormula('Ca(OH)2')).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(parseFormula('Fe')).toEqual({ Fe: 1 });
    expect(() => parseFormula('Xx2')).toThrow();
    expect(() => parseFormula('H2O)')).toThrow();
  });

  it('16 种物质的化学式、组成与摩尔质量一致', () => {
    expect(SUBSTANCES).toHaveLength(16);
    for (const s of SUBSTANCES) {
      expect(sameComposition(parseFormula(s.formula), s.composition), s.id).toBe(true);
      const calculated = molarMassOf(s.composition);
      expect(Math.abs(s.molarMass - calculated), s.id).toBeLessThan(0.001);
      for (const el of Object.keys(s.composition)) {
        expect(ATOMIC_MASSES[el], `${s.id} 含有未知元素 ${el}`).toBeDefined();
      }
    }
    const byId = Object.fromEntries(SUBSTANCES.map((s) => [s.id, s]));
    expect(byId.H2O.molarMass).toBeCloseTo(18.015, 2);
    expect(byId.CO2.molarMass).toBeCloseTo(44.009, 2);
    expect(byId.NaCl.molarMass).toBeCloseTo(58.44, 2);
    expect(byId.NH3.molarMass).toBeCloseTo(17.031, 2);
    expect(byId.H2CO3.molarMass).toBeCloseTo(62.024, 2);
  });
});

// ---------------------------------------------------------------------------
describe('反应数据校验', () => {
  it('正式数据集通过全部校验，且无任何问题', () => {
    const issues = engine.validateReactionData();
    expect(issues).toEqual([]);
    expect(SUBSTANCES.map((s) => s.id).sort()).toEqual(
      ['C', 'Cl', 'Cl2', 'CO2', 'Fe', 'H', 'H2', 'H2CO3', 'H2O', 'N', 'N2', 'Na', 'NaCl', 'NH3', 'O', 'O2'].sort()
    );
  });

  it('包含需求要求的 5 种核心反应，且方程式、条件、催化剂、可逆性正确', () => {
    const h2 = engine.getReaction('h2_combustion')!;
    expect(h2.reactants).toEqual([{ species: 'H2', coeff: 2 }, { species: 'O2', coeff: 1 }]);
    expect(h2.products).toEqual([{ species: 'H2O', coeff: 2 }]);
    expect(h2.conditions).toEqual(['ignite']);
    expect(h2.energy).toBe('exothermic');
    expect(h2.reversible).toBe(false);

    const c = engine.getReaction('c_combustion')!;
    expect(c.reactants).toEqual([{ species: 'C', coeff: 1 }, { species: 'O2', coeff: 1 }]);
    expect(c.products).toEqual([{ species: 'CO2', coeff: 1 }]);
    expect(c.conditions).toEqual(['ignite', 'excessO2']);

    const nacl = engine.getReaction('nacl_formation')!;
    expect(nacl.reactants).toEqual([{ species: 'Na', coeff: 2 }, { species: 'Cl2', coeff: 1 }]);
    expect(nacl.products).toEqual([{ species: 'NaCl', coeff: 2 }]);
    expect(nacl.catalyst).toBeNull();

    const haber = engine.getReaction('haber_process')!;
    expect(haber.reactants).toEqual([{ species: 'N2', coeff: 1 }, { species: 'H2', coeff: 3 }]);
    expect(haber.products).toEqual([{ species: 'NH3', coeff: 2 }]);
    expect(haber.conditions).toEqual(['highTemp', 'highPressure']);
    expect(haber.catalyst).toBe('Fe');
    expect(haber.reversible).toBe(true);
    expect(haber.energy).toBe('exothermic');
    expect(haber.trigger).toBe('lab');

    const carbonic = engine.getReaction('carbonic_acid')!;
    expect(carbonic.reactants).toEqual([{ species: 'CO2', coeff: 1 }, { species: 'H2O', coeff: 1 }]);
    expect(carbonic.products).toEqual([{ species: 'H2CO3', coeff: 1 }]);
    expect(carbonic.conditions).toEqual(['dissolve']);
    expect(carbonic.reversible).toBe(true);

    expect(REACTION_TYPES).toHaveLength(6);
    expect(REACTIONS).toHaveLength(9);
  });

  it('水只由氢气燃烧生成，未重复注册“水的生成”反应', () => {
    const waterProducers = REACTIONS.filter((r) => r.products.some((p) => p.species === 'H2O'));
    expect(waterProducers.map((r) => r.id)).toEqual(['h2_combustion']);
    const h2Burners = REACTIONS.filter(
      (r) => r.reactants.some((t) => t.species === 'H2') && r.products.some((p) => p.species === 'H2O')
    );
    expect(h2Burners).toHaveLength(1);
  });

  it('所有反应的说明与游戏化抽象说明完整', () => {
    for (const r of REACTIONS) {
      expect(r.explanation.length, r.id).toBeGreaterThan(30);
      expect(r.equation, r.id).toContain(r.reversible ? '⇌' : '→');
    }
  });

  it('能检测原子不守恒', () => {
    const broken = makeReaction({
      id: 'broken_atoms',
      reactants: [{ species: 'H2', coeff: 1 }, { species: 'O2', coeff: 1 }],
      products: [{ species: 'H2O', coeff: 1 }]
    });
    const e = new ChemistryEngine({ substances: SUBSTANCES, reactions: [broken], reactionTypes: TEST_TYPES });
    const codes = e.validateReactionData().map((i) => i.code);
    expect(codes).toContain('atom_imbalance');
    const pool = new Pool({ H2: 5, O2: 5 });
    expect(e.evaluate('broken_atoms', pool, ctx({ allowed: ['broken_atoms'], ambient: ['ignite'] })).ok).toBe(false);
    // 校验不通过的反应绝不会被执行
    expect(e.runLabReaction('broken_atoms', pool, ctx({ allowed: ['broken_atoms'], ambient: ['ignite'] })).ok).toBe(false);
    expect(pool.count('H2')).toBe(5);
    expect(pool.count('O2')).toBe(5);
  });

  it('能检测电荷不守恒（原子守恒但电荷不平衡）', () => {
    const proton = makeSub('H+', 'H', { H: 1 }, { charge: 1, category: 'element' });
    const hydrogen = makeSub('H0', 'H', { H: 1 }, { charge: 0, category: 'element' });
    const r = makeReaction({ id: 'charge_test', reactants: [{ species: 'H+', coeff: 1 }], products: [{ species: 'H0', coeff: 1 }] });
    const e = new ChemistryEngine({ substances: [proton, hydrogen], reactions: [r], reactionTypes: TEST_TYPES });
    const issues = e.validateReactionData();
    expect(issues.map((i) => i.code)).toEqual(['charge_imbalance']);
    expect(issues[0].message).toContain('电荷不守恒');
  });

  it('电荷守恒的离子反应可以通过校验', () => {
    const proton = makeSub('H+', 'H', { H: 1 }, { charge: 1, category: 'element' });
    const chloride = makeSub('Cl-', 'Cl', { Cl: 1 }, { charge: -1, category: 'element' });
    const hcl = makeSub('HCl', 'HCl', { H: 1, Cl: 1 }, { charge: 0 });
    const r = makeReaction({
      id: 'hcl_form',
      reactants: [{ species: 'H+', coeff: 1 }, { species: 'Cl-', coeff: 1 }],
      products: [{ species: 'HCl', coeff: 1 }]
    });
    const e = new ChemistryEngine({ substances: [proton, chloride, hcl], reactions: [r], reactionTypes: TEST_TYPES });
    expect(e.validateReactionData()).toEqual([]);
    const pool = new Pool({ 'H+': 1, 'Cl-': 1 });
    expect(e.runLabReaction('hcl_form', pool, ctx({ allowed: ['hcl_form'] })).ok).toBe(true);
    expect(pool.count('HCl')).toBe(1);
  });

  it('能检测未知物质、未知反应类型、非法催化剂与不完整字段', () => {
    const r1 = makeReaction({
      id: 'unknown_species',
      reactants: [{ species: 'Zz', coeff: 1 }],
      products: [{ species: 'H', coeff: 1 }]
    });
    const r2 = makeReaction({
      id: 'bad_type',
      reactants: [{ species: 'H', coeff: 2 }],
      products: [{ species: 'H2', coeff: 1 }],
      reactionType: ['not_a_type']
    });
    const r3 = makeReaction({
      id: 'bad_catalyst',
      reactants: [{ species: 'H', coeff: 2 }],
      products: [{ species: 'H2', coeff: 1 }],
      catalyst: 'H2O'
    });
    const r4 = makeReaction({
      id: 'incomplete',
      nameZh: '',
      reactants: [{ species: 'H', coeff: 2 }],
      products: [{ species: 'H2', coeff: 1 }]
    });
    const e = new ChemistryEngine({ substances: SUBSTANCES, reactions: [r1, r2, r3, r4], reactionTypes: TEST_TYPES });
    const codes = new Set(e.validateReactionData().map((i) => i.code));
    expect(codes.has('unknown_species')).toBe(true);
    expect(codes.has('unknown_reaction_type')).toBe(true);
    expect(codes.has('invalid_catalyst')).toBe(true);
    expect(codes.has('incomplete_reaction')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('可行性判定（反应物 / 条件 / 催化剂 / 允许列表）', () => {
  it('氢气燃烧：需要 2H₂ + O₂ 与“点燃”条件', () => {
    const allowed = forReaction('h2_combustion');
    expect(engine.evaluate('h2_combustion', new Pool({ H2: 2, O2: 1 }), { ...allowed, ambient: ['ignite'] }).ok).toBe(true);

    const noIgnite = engine.evaluate('h2_combustion', new Pool({ H2: 2, O2: 1 }), allowed);
    expect(noIgnite.ok).toBe(false);
    expect(noIgnite.missingConditions).toEqual(['ignite']);

    const notEnough = engine.evaluate('h2_combustion', new Pool({ H2: 1, O2: 1 }), { ...allowed, ambient: ['ignite'] });
    expect(notEnough.ok).toBe(false);
    expect(notEnough.missing).toEqual([{ species: 'H2', need: 2, have: 1 }]);

    const notAllowed = engine.evaluate('h2_combustion', new Pool({ H2: 2, O2: 1 }), { ...ctx({ ambient: ['ignite'] }), allowed: [] });
    expect(notAllowed.ok).toBe(false);
    expect(notAllowed.notAllowed).toBe(true);
  });

  it('碳完全燃烧：需要“点燃”与“充足氧气”（容器中至少 2 个 O₂）', () => {
    const allowed = forReaction('c_combustion');
    const oneO2 = engine.evaluate('c_combustion', new Pool({ C: 1, O2: 1 }), { ...allowed, ambient: ['ignite'] });
    expect(oneO2.ok).toBe(false);
    expect(oneO2.missingConditions).toEqual(['excessO2']);

    const twoO2 = engine.evaluate('c_combustion', new Pool({ C: 1, O2: 2 }), { ...allowed, ambient: ['ignite'] });
    expect(twoO2.ok).toBe(true);

    const noC = engine.evaluate('c_combustion', new Pool({ O2: 2 }), { ...allowed, ambient: ['ignite'] });
    expect(noC.ok).toBe(false);
    expect(noC.missing).toEqual([{ species: 'C', need: 1, have: 0 }]);
  });

  it('氯化钠形成：需要 2Na + Cl₂ 与“加热”条件', () => {
    const allowed = forReaction('nacl_formation');
    expect(engine.evaluate('nacl_formation', new Pool({ Na: 2, Cl2: 1 }), allowed).missingConditions).toEqual(['heat']);
    expect(engine.evaluate('nacl_formation', new Pool({ Na: 1, Cl2: 1 }), { ...allowed, ambient: ['heat'] }).ok).toBe(false);
    expect(engine.evaluate('nacl_formation', new Pool({ Na: 2, Cl2: 1 }), { ...allowed, ambient: ['heat'] }).ok).toBe(true);
  });

  it('合成氨：必须同时满足高温、高压与 Fe 催化剂（且仅实验台可用）', () => {
    const allowed = forReaction('haber_process');
    const base = new Pool({ N2: 1, H2: 3 });

    const noCatalyst = engine.evaluate('haber_process', base, { ...allowed, ambient: ['highTemp', 'highPressure'] });
    expect(noCatalyst.ok).toBe(false);
    expect(noCatalyst.missingCatalyst).toBe('Fe');

    const noPressure = engine.evaluate('haber_process', base, {
      ...allowed,
      ambient: ['highTemp'],
      catalysts: { Fe: 1 }
    });
    expect(noPressure.ok).toBe(false);
    expect(noPressure.missingConditions).toEqual(['highPressure']);

    const full = engine.evaluate('haber_process', base, {
      ...allowed,
      ambient: ['highTemp', 'highPressure'],
      catalysts: { Fe: 1 }
    });
    expect(full.ok).toBe(true);
    expect(full.missing).toEqual([]);
  });

  it('碳酸形成：需要 CO₂、H₂O 与“溶于水”条件', () => {
    const allowed = forReaction('carbonic_acid');
    expect(engine.evaluate('carbonic_acid', new Pool({ CO2: 1, H2O: 1 }), allowed).missingConditions).toEqual(['dissolve']);
    expect(engine.evaluate('carbonic_acid', new Pool({ CO2: 1, H2O: 1 }), { ...allowed, ambient: ['dissolve'] }).ok).toBe(true);
    expect(engine.evaluate('carbonic_acid', new Pool({ CO2: 1 }), { ...allowed, ambient: ['dissolve'] }).ok).toBe(false);
  });

  it('未知反应直接判定为不可行', () => {
    const feas = engine.evaluate('does_not_exist', new Pool({ H2: 2 }), ctx());
    expect(feas.ok).toBe(false);
    expect(feas.unknownReaction).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('反应执行：化学计量、消耗与生成', () => {
  it('2H₂ + O₂ → 2H₂O：按系数精确消耗与生成，并保留多余反应物', () => {
    const pool = new Pool({ H2: 3, O2: 2, H2O: 0 });
    const outcome = engine.runLabReaction('h2_combustion', pool, ctx({ allowed: ['h2_combustion'], ambient: ['ignite'] }));
    expect(outcome.ok).toBe(true);
    expect(outcome.events).toHaveLength(1);
    expect(outcome.events[0].consumed).toEqual({ H2: 2, O2: 1 });
    expect(outcome.events[0].produced).toEqual({ H2O: 2 });
    expect(pool.count('H2')).toBe(1);
    expect(pool.count('O2')).toBe(1);
    expect(pool.count('H2O')).toBe(2);
  });

  it('C + O₂ → CO₂：“充足氧气”只消耗 1 个 O₂，剩余 O₂ 保留', () => {
    const pool = new Pool({ C: 1, O2: 2 });
    const outcome = engine.runLabReaction('c_combustion', pool, ctx({ allowed: ['c_combustion'], ambient: ['ignite'] }));
    expect(outcome.ok).toBe(true);
    expect(pool.count('C')).toBe(0);
    expect(pool.count('O2')).toBe(1);
    expect(pool.count('CO2')).toBe(1);
  });

  it('2Na + Cl₂ → 2NaCl：按 2:1:2 计量执行', () => {
    const pool = new Pool({ Na: 3, Cl2: 1 });
    const outcome = engine.runLabReaction('nacl_formation', pool, ctx({ allowed: ['nacl_formation'], ambient: ['heat'] }));
    expect(outcome.ok).toBe(true);
    expect(pool.count('Na')).toBe(1);
    expect(pool.count('Cl2')).toBe(0);
    expect(pool.count('NaCl')).toBe(2);
  });

  it('工业合成氨：消耗 1 个 N₂ 与 3 个 H₂，生成 2 个 NH₃，催化剂不消耗', () => {
    const pool = new Pool({ N2: 2, H2: 7, NH3: 1 });
    const outcome = engine.runLabReaction('haber_process', pool, {
      trigger: 'lab',
      allowed: ['haber_process'],
      ambient: ['highTemp', 'highPressure'],
      catalysts: { Fe: 1 }
    });
    expect(outcome.ok).toBe(true);
    expect(pool.count('N2')).toBe(1);
    expect(pool.count('H2')).toBe(4);
    expect(pool.count('NH3')).toBe(3);
  });

  it('反应物不足时不做任何修改（不部分消耗）', () => {
    const pool = new Pool({ N2: 1, H2: 2 });
    const outcome = engine.runLabReaction('haber_process', pool, {
      trigger: 'lab',
      allowed: ['haber_process'],
      ambient: ['highTemp', 'highPressure'],
      catalysts: { Fe: 1 }
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.feasibility.missing).toEqual([{ species: 'H2', need: 3, have: 2 }]);
    expect(pool.count('N2')).toBe(1);
    expect(pool.count('H2')).toBe(2);
    expect(pool.count('NH3')).toBe(0);
  });

  it('CO₂ + H₂O ⇌ H₂CO₃：在“溶于水”条件下生成碳酸', () => {
    const pool = new Pool({ CO2: 1, H2O: 1 });
    const outcome = engine.runLabReaction('carbonic_acid', pool, ctx({ allowed: ['carbonic_acid'], ambient: ['dissolve'] }));
    expect(outcome.ok).toBe(true);
    expect(pool.count('CO2')).toBe(0);
    expect(pool.count('H2O')).toBe(0);
    expect(pool.count('H2CO3')).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe('自动反应链与连锁反应', () => {
  it('棋盘自动反应：C + 2O₂ 点燃只生成 1 个 CO₂ 并留下 1 个 O₂', () => {
    const pool = new Pool({ C: 1, O2: 2 });
    const events = engine.runAutoChain(pool, ctx({ trigger: 'board', allowed: ['c_combustion'], ambient: ['ignite'] }));
    expect(events).toHaveLength(1);
    expect(events[0].reactionId).toBe('c_combustion');
    expect(events[0].chained).toBe(false);
    expect(pool.count('CO2')).toBe(1);
    expect(pool.count('O2')).toBe(1);
  });

  it('自动反应不会执行“仅实验台”的反应（合成氨）', () => {
    const pool = new Pool({ N2: 1, H2: 3, Fe: 1 });
    const events = engine.runAutoChain(pool, ctx({ trigger: 'board', ambient: ['highTemp', 'highPressure'] }));
    expect(events.some((e) => e.reactionId === 'haber_process')).toBe(false);
    expect(pool.count('NH3')).toBe(0);
  });

  it('自动反应不会执行关卡未允许的反应', () => {
    const pool = new Pool({ C: 1, O2: 2 });
    const events = engine.runAutoChain(pool, ctx({ trigger: 'board', allowed: [], ambient: ['ignite'] }));
    expect(events).toEqual([]);
    expect(pool.count('C')).toBe(1);
  });

  it('4H + 4O 在点燃环境中自动完成分子组装与水的合成（原子守恒）', () => {
    const pool = new Pool({ H: 4, O: 4 });
    const events = engine.runAutoChain(
      pool,
      ctx({
        trigger: 'board',
        allowed: ['h2_combustion', 'c_combustion', 'h2_formation', 'o2_formation'],
        ambient: ['ignite']
      })
    );
    expect(events.length).toBeGreaterThanOrEqual(3);
    expect(pool.count('H')).toBe(0);
    expect(pool.count('O')).toBe(0);
    expect(pool.count('H2')).toBe(0);
    expect(pool.count('H2O')).toBe(2);
    expect(pool.count('O2')).toBe(1);
    const combustion = events.find((e) => e.reactionId === 'h2_combustion')!;
    expect(combustion.chained).toBe(true);
    // 原子守恒：4 H / 4 O 在 H2O(2) 与 O2(1) 中完全保留
    const h = pool.count('H2O') * 2;
    const o = pool.count('H2O') * 1 + pool.count('O2') * 2;
    expect(h).toBe(4);
    expect(o).toBe(4);
  });

  it('实验台连锁反应：点燃 H₂ 生成的水立刻与 CO₂ 反应生成 H₂CO₃', () => {
    const pool = new Pool({ H2: 2, O2: 1, CO2: 1 });
    const outcome = engine.runLabReaction(
      'h2_combustion',
      pool,
      ctx({ allowed: ['h2_combustion', 'carbonic_acid'], ambient: ['ignite', 'dissolve'] })
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.events.map((e) => e.reactionId)).toEqual(['h2_combustion', 'carbonic_acid']);
    expect(outcome.events[0].chained).toBe(false);
    expect(outcome.events[1].chained).toBe(true);
    expect(outcome.events[1].round).toBe(2);
    expect(pool.count('H2O')).toBe(1);
    expect(pool.count('H2CO3')).toBe(1);
    expect(pool.count('H2')).toBe(0);
    expect(pool.count('O2')).toBe(0);
    expect(pool.count('CO2')).toBe(0);
  });

  it('连锁反应同样受“条件”约束：未开启“溶于水”时不会生成碳酸', () => {
    const pool = new Pool({ H2: 2, O2: 1, CO2: 1 });
    const outcome = engine.runLabReaction(
      'h2_combustion',
      pool,
      ctx({ allowed: ['h2_combustion', 'carbonic_acid'], ambient: ['ignite'] })
    );
    expect(outcome.events.map((e) => e.reactionId)).toEqual(['h2_combustion']);
    expect(pool.count('H2O')).toBe(2);
    expect(pool.count('CO2')).toBe(1);
    expect(pool.count('H2CO3')).toBe(0);
  });

  it('连锁反应遵守单次最大轮次上限', () => {
    const pool = new Pool({ H: 4, O: 4 });
    const events = engine.runAutoChain(
      pool,
      ctx({ trigger: 'board', allowed: ['h2_combustion', 'h2_formation', 'o2_formation'], ambient: ['ignite'], maxRounds: 2 })
    );
    expect(events).toHaveLength(2);
  });

  it('防止同一反应无限循环：可逆反应对在自动链中不会来回震荡', () => {
    const reverseWater = makeReaction({
      id: 'water_electrolysis',
      reactants: [{ species: 'H2O', coeff: 2 }],
      products: [{ species: 'H2', coeff: 2 }, { species: 'O2', coeff: 1 }]
    });
    const forward = makeReaction({
      id: 'h2_combustion',
      reactants: [{ species: 'H2', coeff: 2 }, { species: 'O2', coeff: 1 }],
      products: [{ species: 'H2O', coeff: 2 }],
      conditions: [],
      reactionType: ['redox']
    });
    const e = new ChemistryEngine({ substances: SUBSTANCES, reactions: [forward, reverseWater], reactionTypes: TEST_TYPES });
    expect(e.validateReactionData()).toEqual([]);
    const pool = new Pool({ H2: 2, O2: 1 });
    const events = e.runAutoChain(pool, ctx({ trigger: 'board', allowed: ['h2_combustion', 'water_electrolysis'], maxRounds: 20 }));
    expect(events).toHaveLength(2);
    expect(events.map((ev) => ev.reactionId)).toEqual(['h2_combustion', 'water_electrolysis']);
    expect(pool.count('H2')).toBe(2);
    expect(pool.count('O2')).toBe(1);
    expect(pool.count('H2O')).toBe(0);
  });

  it('自动链在剩余原子无法继续配对时停止', () => {
    const pool = new Pool({ H: 3, O: 1 });
    const events = engine.runAutoChain(pool, ctx({ trigger: 'board', allowed: ['h2_combustion', 'h2_formation'], ambient: ['ignite'] }));
    expect(events.map((e) => e.reactionId)).toEqual(['h2_formation']);
    expect(pool.count('H2')).toBe(1);
    expect(pool.count('H')).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe('实验台候选反应预览', () => {
  it('列出所有反应物都在选择中的已允许反应（含数量不足提示）', () => {
    const selection = { H2: 1, O2: 1 };
    const candidates = engine.findLabCandidates(selection, {
      allowed: ['h2_combustion', 'o2_formation'],
      ambient: ['ignite']
    });
    expect(candidates.map((c) => c.reaction.id)).toEqual(['h2_combustion']);
    expect(candidates[0].feasibility.ok).toBe(false);
    expect(candidates[0].feasibility.missing).toEqual([{ species: 'H2', need: 2, have: 1 }]);

    const ok = engine.findLabCandidates({ H2: 2, O2: 1 }, { allowed: ['h2_combustion'], ambient: ['ignite'] });
    expect(ok[0].feasibility.ok).toBe(true);
  });

  it('选择 C + 2O₂ 时给出碳完全燃烧候选；只选 C + O₂ 时提示氧气不足', () => {
    const ok = engine.findLabCandidates({ C: 1, O2: 2 }, { allowed: ['c_combustion'], ambient: ['ignite'] });
    expect(ok).toHaveLength(1);
    expect(ok[0].feasibility.ok).toBe(true);

    const notEnough = engine.findLabCandidates({ C: 1, O2: 1 }, { allowed: ['c_combustion'], ambient: ['ignite'] });
    expect(notEnough[0].feasibility.ok).toBe(false);
    expect(notEnough[0].feasibility.missingConditions).toContain('excessO2');
  });

  it('未开启条件时，候选反应标记为不可行', () => {
    const candidates = engine.findLabCandidates({ N2: 1, H2: 3 }, { allowed: ['haber_process'], ambient: [], catalysts: {} });
    expect(candidates).toHaveLength(1);
    expect(candidates[0].feasibility.ok).toBe(false);
    expect(candidates[0].feasibility.missingConditions).toEqual(['highTemp', 'highPressure']);
    expect(candidates[0].feasibility.missingCatalyst).toBe('Fe');
  });

  it('选择为空时没有候选', () => {
    expect(engine.findLabCandidates({}, { allowed: REACTIONS.map((r) => r.id), ambient: [] })).toEqual([]);
  });
});
