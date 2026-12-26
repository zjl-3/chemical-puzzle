/**
 * ChemistryEngine —— 独立的数据驱动化学反应规则引擎（不依赖棋盘渲染 / UI）。
 * 负责：
 *  - 物质与反应数据的完整性与科学守恒校验（化学式组成、配平、原子守恒、电荷守恒、催化剂与条件合法性）；
 *  - 在棋盘上寻找满足化学计量比、相邻连通、条件与催化剂要求的反应实例；
 *  - 提供反应条件的环境判定（温度、环境、道具、水、氧气浓度等）。
 */
import { parseFormula, sameComposition } from './formula';
import {
  CONDUCTIVE_MIN,
  EXCESS_O2_RANGE,
  IGNITE_TEMP,
  HEAT_TEMP,
  HIGH_TEMP,
  REACTION_CONDITIONS,
  type ChemistryDataset,
  type ConditionId,
  type Pos,
  type ReactionKind,
  type ReactionSpec,
  type ReactionTypeInfo,
  type Substance,
  type TileGrid
} from './types';
import { cellsInRadius, neighbors, posKey } from '../board';

export interface ValidationIssue {
  code: string;
  message: string;
  reactionId?: string;
  species?: string;
}

export interface RunContext {
  /** 本关允许发生的反应 id 列表 */
  allowed: string[];
  /** 本关全局环境条件 */
  ambient: ConditionId[];
}

export interface EnvQuery {
  tempAt(p: Pos): number;
}

export interface ConditionCheck {
  ok: boolean;
  /** 本次判定会消耗的一次性道具位置（点火器 / 高温包） */
  usedProps: Pos[];
  missing: ConditionId[];
}

export interface ReactionInstance {
  reaction: ReactionSpec;
  /** 参与反应的反应物棋子位置（数量严格等于化学计量系数） */
  reactantCells: Pos[];
  /** 反应中心（反应物位置均值取整） */
  center: Pos;
  /** 会被消耗的一次性条件道具（点火器 / 高温包） */
  usedProps: Pos[];
}

export interface ReactiveHint {
  reactionId: string;
  cells: Pos[];
}

const VALID_KINDS: ReactionKind[] = [
  'explosion',
  'combustion',
  'violent',
  'corrosion',
  'neutralization',
  'disproportionation',
  'synthesis',
  'nuclear-fission',
  'nuclear-fusion'
];

/** 物质是否为导体（供外部模块复用同一判定阈值） */
export function isConductive(substance: Substance | undefined): boolean {
  return !!substance && substance.conductivity >= CONDUCTIVE_MIN;
}

export class ChemistryEngine {
  readonly substances: Substance[];
  readonly reactions: ReactionSpec[];
  readonly reactionTypes: ReactionTypeInfo[];

  private readonly substanceMap = new Map<string, Substance>();
  private readonly reactionMap = new Map<string, ReactionSpec>();
  private readonly reactionTypeMap = new Map<string, ReactionTypeInfo>();
  private issuesCache: ValidationIssue[] | null = null;
  private invalidReactionIds = new Set<string>();

  constructor(dataset: ChemistryDataset) {
    this.substances = dataset.substances;
    this.reactions = dataset.reactions;
    this.reactionTypes = dataset.reactionTypes;
    for (const s of dataset.substances) this.substanceMap.set(s.id, s);
    for (const r of dataset.reactions) this.reactionMap.set(r.id, r);
    for (const t of dataset.reactionTypes) this.reactionTypeMap.set(t.id, t);
  }

  getSubstance(id: string): Substance | undefined {
    return this.substanceMap.get(id);
  }

  getReaction(id: string): ReactionSpec | undefined {
    return this.reactionMap.get(id);
  }

  getReactionType(id: string): ReactionTypeInfo | undefined {
    return this.reactionTypeMap.get(id);
  }

  /** 某物质参与的全部反应（作为反应物或产物） */
  getRelatedReactions(speciesId: string): ReactionSpec[] {
    return this.reactions.filter(
      (r) =>
        r.reactants.some((t) => t.species === speciesId) ||
        r.products.some((t) => t.species === speciesId)
    );
  }

  /** 按优先级降序排列的候选反应（仅数据顺序与 priority 决定，不含可用性） */
  getOrderedReactions(allowed: string[]): ReactionSpec[] {
    return this.reactions
      .map((r, index) => ({ r, index }))
      .filter(({ r }) => allowed.includes(r.id))
      .sort((a, b) => b.r.priority - a.r.priority || a.index - b.index)
      .map(({ r }) => r);
  }

  // -------------------------------------------------------------------------
  // 数据校验
  // -------------------------------------------------------------------------

  validateReactionData(): ValidationIssue[] {
    if (this.issuesCache) return this.issuesCache;
    const issues: ValidationIssue[] = [];
    const invalidReactions = new Set<string>();
    const addReactionIssue = (reactionId: string, code: string, message: string) => {
      issues.push({ reactionId, code, message });
      invalidReactions.add(reactionId);
    };
    const addSubstanceIssue = (species: string, code: string, message: string) => {
      issues.push({ species, code, message });
    };

    const seenSubstances = new Set<string>();
    for (const s of this.substances) {
      if (seenSubstances.has(s.id)) addSubstanceIssue(s.id, 'duplicate_substance', `物质 id 重复: ${s.id}`);
      seenSubstances.add(s.id);
      if (!s.nameZh || !s.nameEn || !s.displayFormula || !s.structure || !s.summary || s.properties.length === 0) {
        addSubstanceIssue(s.id, 'incomplete_substance', `物质 ${s.id} 的字段不完整`);
      }
      if (s.conductivity < 0 || s.conductivity > 1) {
        addSubstanceIssue(s.id, 'invalid_conductivity', `物质 ${s.id} 的导电性必须在 0..1`);
      }
      if (s.category === 'special') {
        if (Object.keys(s.composition).length !== 0) {
          addSubstanceIssue(s.id, 'prop_has_composition', `特殊道具 ${s.id} 不应具有元素组成`);
        }
      } else {
        if (!s.formula) addSubstanceIssue(s.id, 'missing_formula', `物质 ${s.id} 缺少化学式`);
        else {
          try {
            const parsed = parseFormula(s.formula);
            if (!sameComposition(parsed, s.composition)) {
              addSubstanceIssue(s.id, 'composition_mismatch', `物质 ${s.id} 的组成与其化学式 ${s.formula} 不一致`);
            }
          } catch (error) {
            addSubstanceIssue(s.id, 'formula_parse_error', `物质 ${s.id} 化学式无法解析: ${(error as Error).message}`);
          }
        }
        if (!Number.isFinite(s.molarMass) || s.molarMass <= 0) {
          addSubstanceIssue(s.id, 'invalid_molar_mass', `物质 ${s.id} 的摩尔质量无效`);
        }
      }
      if (s.bond) {
        if (s.category !== 'element') {
          addSubstanceIssue(s.id, 'bond_not_element', `只有元素才能定义成键规则: ${s.id}`);
        }
        const product = this.substanceMap.get(s.bond.product);
        if (!product) {
          addSubstanceIssue(s.id, 'unknown_bond_product', `元素 ${s.id} 的成键产物 ${s.bond.product} 不存在`);
        } else {
          const expected: Record<string, number> = { [s.id]: s.bond.atomsPerProduct };
          if (!sameComposition(product.composition, expected)) {
            addSubstanceIssue(
              s.id,
              'bond_composition_mismatch',
              `元素 ${s.id} 的成键规则要求 ${s.bond.atomsPerProduct} 个原子生成 ${s.bond.product}，但产物组成不符（原子不守恒）`
            );
          }
        }
        if (!Number.isInteger(s.bond.atomsPerProduct) || s.bond.atomsPerProduct < 2) {
          addSubstanceIssue(s.id, 'invalid_bond_rule', `元素 ${s.id} 的成键原子数必须为 ≥2 的整数`);
        }
      }
    }

    const seenReactions = new Set<string>();
    for (const r of this.reactions) {
      const rid = r.id;
      if (seenReactions.has(rid)) addReactionIssue(rid, 'duplicate_reaction', `反应 id 重复: ${rid}`);
      seenReactions.add(rid);

      if (!r.nameZh || !r.nameEn || !r.equation || !r.explanation) {
        addReactionIssue(rid, 'incomplete_reaction', `反应 ${rid} 的名称/方程式/说明不完整`);
      }
      if (!r.reactionType.length || r.reactionType.some((t) => !this.reactionTypeMap.has(t))) {
        addReactionIssue(rid, 'unknown_reaction_type', `反应 ${rid} 引用了未注册的反应类型`);
      }
      if (r.energy !== 'exothermic' && r.energy !== 'endothermic') {
        addReactionIssue(rid, 'invalid_energy', `反应 ${rid} 的能量变化标记无效`);
      }
      if (!Number.isInteger(r.priority)) {
        addReactionIssue(rid, 'invalid_priority', `反应 ${rid} 的优先级必须为整数`);
      }
      if (!Number.isInteger(r.maxPerMove) || r.maxPerMove <= 0) {
        addReactionIssue(rid, 'invalid_max_per_move', `反应 ${rid} 的 maxPerMove 必须为正整数`);
      }
      for (const c of r.conditions) {
        if (!(c in REACTION_CONDITIONS)) addReactionIssue(rid, 'unknown_condition', `反应 ${rid} 引用了未知条件: ${c}`);
      }
      if (r.catalyst) {
        const catalyst = this.substanceMap.get(r.catalyst);
        if (!catalyst) addReactionIssue(rid, 'unknown_catalyst', `反应 ${rid} 的催化剂 ${r.catalyst} 不存在`);
        else if (catalyst.category !== 'catalyst') {
          addReactionIssue(rid, 'invalid_catalyst', `反应 ${rid} 指定的 ${r.catalyst} 不是催化剂类物质`);
        }
      }
      const effect = r.effect;
      if (!effect || !VALID_KINDS.includes(effect.kind)) {
        addReactionIssue(rid, 'invalid_effect_kind', `反应 ${rid} 的效果类型无效`);
      } else {
        const numericFields: Array<keyof typeof effect> = [
          'heat',
          'heatRadius',
          'blastRadius',
          'emitsElectrons',
          'chargeRadius',
          'shake'
        ];
        for (const field of numericFields) {
          if (!Number.isFinite(effect[field] as number)) {
            addReactionIssue(rid, 'invalid_effect_number', `反应 ${rid} 的效果字段 ${field} 无效`);
          }
        }
        if (effect.heatRadius < 0 || effect.blastRadius < 0 || effect.chargeRadius < 0) {
          addReactionIssue(rid, 'invalid_effect_radius', `反应 ${rid} 的效果半径不能为负`);
        }
      }
      if (!Number.isFinite(r.baseScore) || r.baseScore < 0) {
        addReactionIssue(rid, 'invalid_score', `反应 ${rid} 的基础分数无效`);
      }

      if (!r.reactants.length || !r.products.length) {
        addReactionIssue(rid, 'empty_side', `反应 ${rid} 的反应物或生成物为空`);
        continue;
      }

      let termsValid = true;
      for (const term of [...r.reactants, ...r.products]) {
        if (!this.substanceMap.has(term.species)) {
          addReactionIssue(rid, 'unknown_species', `反应 ${rid} 引用了未知物质: ${term.species}`);
          termsValid = false;
        }
        if (!Number.isInteger(term.coeff) || term.coeff <= 0) {
          addReactionIssue(rid, 'invalid_coefficient', `反应 ${rid} 中 ${term.species} 的化学计量系数必须为正整数`);
          termsValid = false;
        }
      }
      if (!termsValid) continue;

      // 原子守恒
      const elements = new Set<string>();
      for (const term of [...r.reactants, ...r.products]) {
        const sub = this.substanceMap.get(term.species)!;
        for (const el of Object.keys(sub.composition)) elements.add(el);
      }
      const imbalance: string[] = [];
      for (const el of elements) {
        let left = 0;
        let right = 0;
        for (const term of r.reactants) {
          left += term.coeff * (this.substanceMap.get(term.species)!.composition[el] ?? 0);
        }
        for (const term of r.products) {
          right += term.coeff * (this.substanceMap.get(term.species)!.composition[el] ?? 0);
        }
        if (Math.abs(left - right) > 1e-9) imbalance.push(`${el}: 左 ${left} / 右 ${right}`);
      }
      if (imbalance.length) {
        addReactionIssue(rid, 'atom_imbalance', `反应 ${rid} 原子不守恒（${imbalance.join('，')}）`);
      }

      // 电荷守恒
      let chargeLeft = 0;
      let chargeRight = 0;
      for (const term of r.reactants) chargeLeft += term.coeff * this.substanceMap.get(term.species)!.charge;
      for (const term of r.products) chargeRight += term.coeff * this.substanceMap.get(term.species)!.charge;
      if (Math.abs(chargeLeft - chargeRight) > 1e-9) {
        addReactionIssue(rid, 'charge_imbalance', `反应 ${rid} 电荷不守恒（左 ${chargeLeft} / 右 ${chargeRight}）`);
      }

      // 棋盘可执行性：产物棋子总数不能多于反应物棋子总数（产物需放回反应物占据的格子）
      const reactantTiles = r.reactants.reduce((sum, t) => sum + t.coeff, 0);
      const productTiles = r.products.reduce((sum, t) => sum + t.coeff, 0);
      if (productTiles > reactantTiles) {
        addReactionIssue(
          rid,
          'tile_count_overflow',
          `反应 ${rid} 的产物棋子数（${productTiles}）超过反应物棋子数（${reactantTiles}），无法在棋盘上原位生成`
        );
      }
    }

    this.invalidReactionIds = invalidReactions;
    this.issuesCache = issues;
    return issues;
  }

  isReactionValid(id: string): boolean {
    this.validateReactionData();
    return this.reactionMap.has(id) && !this.invalidReactionIds.has(id);
  }

  // -------------------------------------------------------------------------
  // 条件判定
  // -------------------------------------------------------------------------

  private findAdjacentProp(grid: TileGrid, cells: Pos[], species: string): Pos | null {
    const found: Pos[] = [];
    const seen = new Set<string>();
    for (const cell of cells) {
      for (const q of neighbors(grid, cell)) {
        const key = posKey(q);
        if (seen.has(key)) continue;
        seen.add(key);
        if (grid[q.r][q.c]?.species === species) found.push(q);
      }
    }
    found.sort((a, b) => a.r - b.r || a.c - b.c);
    return found[0] ?? null;
  }

  /** 判定单个反应条件在当前棋盘/环境/反应物位置下是否满足 */
  checkCondition(
    cond: ConditionId,
    _spec: ReactionSpec,
    grid: TileGrid,
    env: EnvQuery,
    cells: Pos[],
    center: Pos,
    ambient: ConditionId[]
  ): { ok: boolean; prop: Pos | null } {
    if (ambient.includes(cond)) return { ok: true, prop: null };
    const temp = env.tempAt(center);
    switch (cond) {
      case 'ignite': {
        if (temp >= IGNITE_TEMP) return { ok: true, prop: null };
        const prop = this.findAdjacentProp(grid, cells, 'igniter');
        return prop ? { ok: true, prop } : { ok: false, prop: null };
      }
      case 'heat': {
        if (temp >= HEAT_TEMP) return { ok: true, prop: null };
        const prop = this.findAdjacentProp(grid, cells, 'heatpack');
        return prop ? { ok: true, prop } : { ok: false, prop: null };
      }
      case 'highTemp': {
        if (temp >= HIGH_TEMP) return { ok: true, prop: null };
        const prop = this.findAdjacentProp(grid, cells, 'heatpack');
        return prop ? { ok: true, prop } : { ok: false, prop: null };
      }
      case 'highPressure':
        return { ok: false, prop: null };
      case 'dissolve': {
        const waterInCells = cells.some((p) => grid[p.r][p.c]?.species === 'H2O');
        if (waterInCells) return { ok: true, prop: null };
        for (const p of cells) {
          if (neighbors(grid, p).some((q) => grid[q.r][q.c]?.species === 'H2O')) return { ok: true, prop: null };
        }
        return { ok: false, prop: null };
      }
      case 'excessO2': {
        const o2Count = cellsInRadius(grid, center, EXCESS_O2_RANGE).filter(
          (p) => grid[p.r][p.c]?.species === 'O2'
        ).length;
        return o2Count >= 2 ? { ok: true, prop: null } : { ok: false, prop: null };
      }
      default:
        return { ok: false, prop: null };
    }
  }

  /** 一次性判定某反应实例的全部条件（含催化剂），返回缺失条件与需消耗道具 */
  evaluateInstanceConditions(spec: ReactionSpec, grid: TileGrid, env: EnvQuery, cells: Pos[], center: Pos, ctx: RunContext): {
    ok: boolean;
    usedProps: Pos[];
    missingConditions: ConditionId[];
    missingCatalyst: string | null;
  } {
    const missingConditions: ConditionId[] = [];
    const used = new Map<string, Pos>();
    for (const cond of spec.conditions) {
      const res = this.checkCondition(cond, spec, grid, env, cells, center, ctx.ambient);
      if (!res.ok) missingConditions.push(cond);
      else if (res.prop) used.set(posKey(res.prop), res.prop);
    }
    let missingCatalyst: string | null = null;
    if (spec.catalyst) {
      const catPos = this.findAdjacentProp(grid, cells, spec.catalyst);
      if (!catPos) missingCatalyst = spec.catalyst;
    }
    return {
      ok: missingConditions.length === 0 && !missingCatalyst,
      usedProps: [...used.values()].sort((a, b) => a.r - b.r || a.c - b.c),
      missingConditions,
      missingCatalyst
    };
  }

  // -------------------------------------------------------------------------
  // 棋盘上的反应实例搜索
  // -------------------------------------------------------------------------

  private findInstanceOf(spec: ReactionSpec, grid: TileGrid, env: EnvQuery, ctx: RunContext): ReactionInstance | null {
    if (!this.isReactionValid(spec.id)) return null;
    const need = new Map<string, number>();
    for (const term of spec.reactants) need.set(term.species, term.coeff);
    const reactantSpecies = new Set(need.keys());
    const rows = grid.length;
    const cols = rows ? grid[0].length : 0;

    for (let ar = 0; ar < rows; ar += 1) {
      for (let ac = 0; ac < cols; ac += 1) {
        const anchor = grid[ar][ac];
        if (!anchor || !reactantSpecies.has(anchor.species)) continue;

        // BFS：收集与 anchor 连通（可穿过同种反应物棋子）的精确计量比反应物集合
        const queue: Pos[] = [{ r: ar, c: ac }];
        const visited = new Set<string>([posKey({ r: ar, c: ac })]);
        const selected: Pos[] = [];
        const counts = new Map<string, number>();
        const numNeeded = spec.reactants.reduce((sum, t) => sum + t.coeff, 0);

        while (queue.length && selected.length < numNeeded) {
          const p = queue.shift()!;
          const tile = grid[p.r][p.c];
          if (!tile) continue;
          if (!reactantSpecies.has(tile.species)) continue;
          const have = counts.get(tile.species) ?? 0;
          const wanted = need.get(tile.species) ?? 0;
          if (have >= wanted) {
            // 该物质配额已满：不选入反应物，但仍允许继续向外扩展连通搜索
            for (const q of neighbors(grid, p)) {
              const key = posKey(q);
              if (visited.has(key)) continue;
              visited.add(key);
              const t = grid[q.r][q.c];
              if (t && reactantSpecies.has(t.species)) queue.push(q);
            }
            continue;
          }
          selected.push(p);
          counts.set(tile.species, have + 1);
          for (const q of neighbors(grid, p)) {
            const key = posKey(q);
            if (visited.has(key)) continue;
            visited.add(key);
            const t = grid[q.r][q.c];
            if (t && reactantSpecies.has(t.species)) queue.push(q);
          }
        }

        if (selected.length !== numNeeded) continue;
        let countsOk = true;
        for (const [sp, n] of need) {
          if ((counts.get(sp) ?? 0) !== n) countsOk = false;
        }
        if (!countsOk) continue;

        const center = {
          r: Math.round(selected.reduce((s, p) => s + p.r, 0) / selected.length),
          c: Math.round(selected.reduce((s, p) => s + p.c, 0) / selected.length)
        };
        const cond = this.evaluateInstanceConditions(spec, grid, env, selected, center, ctx);
        if (!cond.ok) continue;
        return { reaction: spec, reactantCells: selected, center, usedProps: cond.usedProps };
      }
    }
    return null;
  }

  /** 按优先级寻找当前棋盘上可立即发生的下一个反应（queue head）；skip 用于跳过本轮已达次数上限的反应 */
  findNextReaction(grid: TileGrid, env: EnvQuery, ctx: RunContext, skip?: Set<string>): ReactionInstance | null {
    for (const spec of this.getOrderedReactions(ctx.allowed)) {
      if (skip?.has(spec.id)) continue;
      const inst = this.findInstanceOf(spec, grid, env, ctx);
      if (inst) return inst;
    }
    return null;
  }

  /** 列出当前棋盘上所有立即可反应的实例（用于 UI 的“可反应提示”） */
  findReadyHints(grid: TileGrid, env: EnvQuery, ctx: RunContext): ReactiveHint[] {
    const hints: ReactiveHint[] = [];
    for (const spec of this.getOrderedReactions(ctx.allowed)) {
      const inst = this.findInstanceOf(spec, grid, env, ctx);
      if (inst) hints.push({ reactionId: spec.id, cells: inst.reactantCells });
    }
    return hints;
  }

  /** 只判断某个反应是否存在实例（不关心优先级），供测试与预测使用 */
  canReactNow(reactionId: string, grid: TileGrid, env: EnvQuery, ctx: RunContext): boolean {
    const spec = this.reactionMap.get(reactionId);
    if (!spec) return false;
    return this.findInstanceOf(spec, grid, env, ctx) !== null;
  }
}
