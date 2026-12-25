/**
 * EffectSystem —— 表现层事件描述（纯数据）。
 * 规则层只产生“发生了什么效果”的事件，由 Phaser 棋盘场景负责把这些事件演绎成动画与音效。
 */
import type { BoardSnapshot, Pos, ReactionKind } from './chemistry/types';

export type EffectType = ReactionKind | 'heatwave' | 'lightning' | 'charge' | 'bond' | 'prop' | 'cooling';

export interface EffectEvent {
  type: EffectType;
  center?: Pos;
  cells: Pos[];
  radius?: number;
  palette?: string;
  label?: string;
  delta?: number;
  /** 闪电连接的坐标对 */
  paths?: Array<[Pos, Pos]>;
  /** 道具图标 key */
  icon?: string;
}

export interface MatchGroupInfo {
  species: string;
  cells: Pos[];
  /** 元素成键产物（如 O2） */
  productSpecies?: string;
  productCount: number;
  leftover: number;
  /** 本组中被真正清除（格子腾空）的棋子 */
  cleared: Array<{ species: string; pos: Pos }>;
  /** 非成键元素匹配释放的热量 / 电荷 */
  heat?: number;
  charge?: number;
}

export type FrameAction =
  | {
      kind: 'match';
      groups: MatchGroupInfo[];
      effects: EffectEvent[];
      score: number;
      combo: number;
    }
  | {
      kind: 'reaction';
      reactionId: string;
      nameZh: string;
      equation: string;
      reactants: Pos[];
      products: Pos[];
      effects: EffectEvent[];
      score: number;
      /** 本步内第几个反应事件（从 1 起） */
      round: number;
      chained: boolean;
    }
  | {
      kind: 'electric';
      components: Array<{ cells: Pos[]; links: Array<[Pos, Pos]> }>;
      triggeredNuclei: Pos[];
      effects: EffectEvent[];
      score: number;
      round: number;
      chained: boolean;
    }
  | {
      kind: 'nuclear';
      nuclear: 'fission' | 'fusion';
      center: Pos;
      effects: EffectEvent[];
      score: number;
      round: number;
      chained: boolean;
    }
  | {
      kind: 'prop';
      propId: string;
      center: Pos;
      detail: string;
      effects: EffectEvent[];
      score: number;
    }
  | {
      kind: 'settle';
      reason: 'gravity';
    };

export interface BoardFrame {
  grid: BoardSnapshot;
  temp: number[][];
  action: FrameAction;
}
