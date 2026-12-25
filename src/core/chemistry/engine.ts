/**
 * ChemistryEngine —— 独立的化学反应规则引擎。
 * 不依赖棋盘、界面或存档；所有反应均由数据驱动，支持：
 *  - 数据校验（化学式/组成一致、配平、原子守恒、电荷守恒、条件/催化剂/类型合法性）
 *  - 可行性判定（反应物数量、条件、催化剂、关卡允许列表）
 *  - 反应执行（按化学计量消耗反应物、生成产物）
 *  - 棋盘自动反应链与实验台手动反应 + 连锁反应（有轮次上限与循环保护）
 */
import { parseFormula, sameComposition } from './formula';
import { Pool, type Stock } from './stock';
import {
  MAX_CHAIN_ROUNDS,
  REACTION_CONDITIONS,
  type ChemistryDataset,
  type ConditionId,
  type ReactionSpec,
  type ReactionTypeInfo,
  type Substance
} from './types';

export interface ValidationIssue {
  code: string;
  message: string;
  reactionId?: string;
  species?: string;
}

export interface MissingReactant {
  species: string;
  need: number;
  have: number;
}

export interface Feasibility {
  reactionId: string;
  ok: boolean;
  unknownReaction: boolean;
  notAllowed: boolean;
  invalidData: boolean;
  missing: MissingReactant[];
  missingConditions: ConditionId[];
  missingCatalyst: string | null;
}

export interface RunContext {
  trigger: 'board' | 'lab';
  /** 本关允许的反应 id 列表 */
  allowed: string[];
  /** 当前生效的条件（关卡环境条件 + 实验台开关） */
  ambient: ConditionId[];
  /** 可用催化剂数量，如 { Fe: 1 } */
  catalysts?: Record<string, number>;
  /** 单次反应链最大处理次数，默认 MAX_CHAIN_ROUNDS */
  maxRounds?: number;
}

export interface ReactionEvent {
  reactionId: string;
  /** 本次反应链中的第几轮（1 起） */
  round: number;
  /** 是否由新产物触发的连锁轮次（round ≥ 2 且反应与上一轮不同） */
  chained: boolean;
  consumed: Record<string, number>;
  produced: Record<string, number>;
}

export interface LabOutcome {
  ok: boolean;
  feasibility: Feasibility;
  events: ReactionEvent[];
}

export interface LabCandidate {
  reaction: ReactionSpec;
  feasibility: Feasibility;
}

export class ChemistryEngine {
  readonly substances: Substance[];
  readonly reactions: ReactionSpec[];
  readonly reactionTypes: ReactionTypeInfo[];

  private readonly substanceMap = new Map<string, Substance>();
  private readonly reactionMap = new Map<string, ReactionSpec>();
  private readonly reactionTypeMap = new Map<string, ReactionTypeInfo>();
  private readonly speciesIds: string[] = [];
  private issuesCache: ValidationIssue[] | null = null;
  private invalidReactionIds = new Set<string>();

  constructor(dataset: ChemistryDataset) {
    this.substances = dataset.substances;
    this.reactions = dataset.reactions;
    this.reactionTypes = dataset.reactionTypes;
    for (const s of dataset.substances) {
      if (!this.substanceMap.has(s.id)) this.speciesIds.push(s.id);
      this.substanceMap.set(s.id, s);
    }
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

  /** 棋盘自动反应候选（按数据顺序），仍受关卡 allowed 限制 */
  getAutoReactions(allowed: string[]): ReactionSpec[] {
    return this.reactions.filter((r) => r.trigger === 'auto' && allowed.includes(r.id));
  }

  /**
   * 校验整个反应数据集。
   * 返回空数组表示数据完全合法（配平、原子守恒、电荷守恒、字段完整等）。
   */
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

    // ---- 物质数据 ----
    const seenSubstances = new Set<string>();
    for (const s of this.substances) {
      if (seenSubstances.has(s.id)) addSubstanceIssue(s.id, 'duplicate_substance', `物质 id 重复: ${s.id}`);
      seenSubstances.add(s.id);
      if (!s.nameZh || !s.nameEn || !s.formula || !s.structure || !s.summary || s.properties.length === 0) {
        addSubstanceIssue(s.id, 'incomplete_substance', `物质 ${s.id} 的图鉴字段不完整`);
      }
      try {
        const parsed = parseFormula(s.formula);
        if (!sameComposition(parsed, s.composition)) {
          addSubstanceIssue(
            s.id,
            'composition_mismatch',
            `物质 ${s.id} 的组成与其化学式 ${s.formula} 不一致`
          );
        }
      } catch (error) {
        addSubstanceIssue(s.id, 'formula_parse_error', `物质 ${s.id} 化学式无法解析: ${(error as Error).message}`);
      }
      if (!Number.isFinite(s.molarMass) || s.molarMass <= 0) {
        addSubstanceIssue(s.id, 'invalid_molar_mass', `物质 ${s.id} 的摩尔质量无效`);
      }
    }

    // ---- 反应数据 ----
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
      if (r.trigger !== 'auto' && r.trigger !== 'lab') {
        addReactionIssue(rid, 'invalid_trigger', `反应 ${rid} 的触发方式无效`);
      }
      for (const c of r.conditions) {
        if (!(c in REACTION_CONDITIONS)) {
          addReactionIssue(rid, 'unknown_condition', `反应 ${rid} 引用了未知条件: ${c}`);
        }
      }
      if (r.catalyst) {
        const catalyst = this.substanceMap.get(r.catalyst);
        if (!catalyst) {
          addReactionIssue(rid, 'unknown_catalyst', `反应 ${rid} 的催化剂 ${r.catalyst} 不存在`);
        } else if (catalyst.category !== 'catalyst') {
          addReactionIssue(rid, 'invalid_catalyst', `反应 ${rid} 指定的 ${r.catalyst} 不是催化剂类物质`);
        }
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

      // 原子守恒（元素守恒）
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
      for (const term of r.reactants) {
        chargeLeft += term.coeff * this.substanceMap.get(term.species)!.charge;
      }
      for (const term of r.products) {
        chargeRight += term.coeff * this.substanceMap.get(term.species)!.charge;
      }
      if (Math.abs(chargeLeft - chargeRight) > 1e-9) {
        addReactionIssue(rid, 'charge_imbalance', `反应 ${rid} 电荷不守恒（左 ${chargeLeft} / 右 ${chargeRight}）`);
      }
    }

    this.invalidReactionIds = invalidReactions;
    this.issuesCache = issues;
    return issues;
  }

  // ---------------------------------------------------------------------------
  // 可行性判定
  // ---------------------------------------------------------------------------

  private conditionMet(cond: ConditionId, pool: Stock, ctx: RunContext): boolean {
    if (ctx.ambient.includes(cond)) return true;
    if (cond === 'excessO2') return pool.count('O2') >= 2;
    return false;
  }

  evaluate(reactionId: string, pool: Stock, ctx: RunContext): Feasibility {
    const base: Feasibility = {
      reactionId,
      ok: false,
      unknownReaction: false,
      notAllowed: false,
      invalidData: false,
      missing: [],
      missingConditions: [],
      missingCatalyst: null
    };
    this.validateReactionData();
    const spec = this.reactionMap.get(reactionId);
    if (!spec) return { ...base, unknownReaction: true, invalidData: true };

    const invalidData = this.invalidReactionIds.has(reactionId);
    const notAllowed = !ctx.allowed.includes(reactionId);
    const missing: MissingReactant[] = [];
    for (const term of spec.reactants) {
      const have = pool.count(term.species);
      if (have < term.coeff) missing.push({ species: term.species, need: term.coeff, have });
    }
    const missingConditions: ConditionId[] = [];
    for (const cond of spec.conditions) {
      if (!this.conditionMet(cond, pool, ctx)) missingConditions.push(cond);
    }
    let missingCatalyst: string | null = null;
    if (spec.catalyst) {
      const have = ctx.catalysts?.[spec.catalyst] ?? 0;
      if (have < 1) missingCatalyst = spec.catalyst;
    }

    return {
      reactionId,
      ok: !invalidData && !notAllowed && missing.length === 0 && missingConditions.length === 0 && !missingCatalyst,
      unknownReaction: false,
      notAllowed,
      invalidData,
      missing,
      missingConditions,
      missingCatalyst
    };
  }

  // ---------------------------------------------------------------------------
  // 执行
  // ---------------------------------------------------------------------------

  private applyReaction(spec: ReactionSpec, pool: Stock): { consumed: Record<string, number>; produced: Record<string, number> } {
    const consumed: Record<string, number> = {};
    const produced: Record<string, number> = {};
    // 先整体校验再扣除，避免出现部分消耗（中途失败导致资源丢失）
    for (const term of spec.reactants) {
      if (pool.count(term.species) < term.coeff) {
        throw new Error(`反应 ${spec.id} 反应物不足: ${term.species}`);
      }
    }
    for (const term of spec.reactants) {
      const ok = pool.remove(term.species, term.coeff);
      if (!ok) throw new Error(`反应 ${spec.id} 消耗反应物失败: ${term.species}`);
      consumed[term.species] = (consumed[term.species] ?? 0) + term.coeff;
    }
    for (const term of spec.products) {
      pool.add(term.species, term.coeff);
      produced[term.species] = (produced[term.species] ?? 0) + term.coeff;
    }
    return { consumed, produced };
  }

  private stateKey(id: string, pool: Stock): string {
    const counts = this.speciesIds.map((s) => pool.count(s)).join(',');
    return `${id}|${counts}`;
  }

  /**
   * 棋盘自动反应链：反复寻找当前库存下可执行的自动反应并执行，直到没有可执行反应或达到轮次上限。
   * - 优先执行本轮链中尚未出现过的反应；
   * - 以“反应 id + 库存状态”去重，防止同一反应在相同状态下无限循环；
   * - 每轮最多执行 1 个计量单位（按方程式系数）。
   */
  runAutoChain(pool: Stock, ctx: RunContext): ReactionEvent[] {
    const candidates = this.reactions.filter((r) => r.trigger === 'auto' && ctx.allowed.includes(r.id));
    const events: ReactionEvent[] = [];
    const seen = new Set<string>();
    const used = new Set<string>();
    const maxRounds = Math.max(1, Math.floor(ctx.maxRounds ?? MAX_CHAIN_ROUNDS));
    let prevId: string | null = null;

    for (let round = 1; round <= maxRounds; round += 1) {
      const applicable = candidates.filter((r) => this.evaluate(r.id, pool, ctx).ok);
      if (!applicable.length) break;
      const ordered = [...applicable.filter((r) => !used.has(r.id)), ...applicable.filter((r) => used.has(r.id))];
      let picked: ReactionSpec | null = null;
      for (const r of ordered) {
        const sig = this.stateKey(r.id, pool);
        if (seen.has(sig)) continue;
        picked = r;
        seen.add(sig);
        break;
      }
      if (!picked) break;
      const result = this.applyReaction(picked, pool);
      used.add(picked.id);
      events.push({
        reactionId: picked.id,
        round,
        chained: round >= 2 && picked.id !== prevId,
        consumed: result.consumed,
        produced: result.produced
      });
      prevId = picked.id;
    }
    return events;
  }

  /**
   * 实验台反应：先验证玩家指定反应，再执行；随后自动检查新产物能否触发下一条已解锁反应（连锁反应）。
   * 连锁规则：后续轮次只选择本次链中尚未执行过的反应；最多执行 maxRounds 轮。
   */
  runLabReaction(reactionId: string, pool: Stock, ctx: RunContext): LabOutcome {
    const labCtx: RunContext = { ...ctx, trigger: 'lab' };
    const feasibility = this.evaluate(reactionId, pool, labCtx);
    if (!feasibility.ok) return { ok: false, feasibility, events: [] };

    const spec = this.reactionMap.get(reactionId)!;
    const events: ReactionEvent[] = [];
    const used = new Set<string>([spec.id]);
    const first = this.applyReaction(spec, pool);
    events.push({ reactionId: spec.id, round: 1, chained: false, ...first });

    const candidates = this.reactions.filter((r) => labCtx.allowed.includes(r.id));
    const maxRounds = Math.max(1, Math.floor(labCtx.maxRounds ?? MAX_CHAIN_ROUNDS));
    for (let round = 2; round <= maxRounds; round += 1) {
      const next = candidates.find((r) => !used.has(r.id) && this.evaluate(r.id, pool, labCtx).ok);
      if (!next) break;
      used.add(next.id);
      const result = this.applyReaction(next, pool);
      events.push({ reactionId: next.id, round, chained: true, ...result });
    }
    return { ok: true, feasibility, events };
  }

  /**
   * 实验台反应预览：根据玩家放入反应物槽的物质与当前条件，列出可能发生的反应及其可行性。
   * 候选条件：反应的所有反应物都出现在已选物质中（数量可以不足，以便向玩家展示“还差多少”）。
   */
  findLabCandidates(selection: Record<string, number>, ctx: Omit<RunContext, 'trigger'>): LabCandidate[] {
    const keys = Object.keys(selection).filter((id) => selection[id] > 0);
    if (!keys.length) return [];
    const selected = new Set(keys);
    const pool = new Pool(selection);
    const fullCtx: RunContext = { ...ctx, trigger: 'lab' };
    return this.reactions
      .filter((r) => fullCtx.allowed.includes(r.id) && r.reactants.every((t) => selected.has(t.species)))
      .map((r) => ({ reaction: r, feasibility: this.evaluate(r.id, pool, fullCtx) }));
  }
}
