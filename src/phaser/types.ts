import type { Grid, Pos } from '../core/board';
import type { MoveResult } from '../core/game/GameController';

/** Phaser 棋盘场景与游戏界面层之间的桥接接口 */
export interface BoardBridge {
  getGrid(): Grid;
  getElements(): string[];
  /** 同步请求控制器执行一次交换（并立即更新逻辑状态） */
  trySwap(a: Pos, b: Pos): MoveResult;
  /** 当所有消除 / 下落 / 洗牌动画播放完毕后回调（用于刷新 HUD、结算） */
  onMoveResolved(result: MoveResult): void;
  /** 无效交换（已还原）回调 */
  onInvalidSwap(): void;
  /** 选中一个元素棋子（用于播放提示音） */
  onTileSelected?(): void;
}
