import type { BoardSnapshot, Pos } from '../core/chemistry/types';
import type { MoveResult, SwapPreview } from '../core/game/GameController';

export interface BoardPreferences {
  /** 动画时长倍率：<1 更快（标准 1 / 快速 0.6） */
  animSpeed: number;
  /** 是否启用镜头震动 */
  shake: boolean;
}

export interface ReactiveHint {
  reactionId: string;
  cells: Pos[];
}

/** Phaser 棋盘场景与游戏界面层之间的桥接接口 */
export interface BoardBridge {
  /** 逻辑棋盘的只读快照（用于初始化 / 洗牌后重建） */
  getSnapshot(): BoardSnapshot;
  /** 当前局部温度场快照 */
  getTemp(): number[][];
  /** 请求控制器执行一次交换（立即结算，返回完整帧序列） */
  trySwap(a: Pos, b: Pos): MoveResult;
  /** 交换预览：是否有效、是否形成三消、将触发的反应 */
  previewSwap(a: Pos, b: Pos): SwapPreview;
  /** 当前棋盘上满足条件的可反应提示 */
  getReactiveHints(): ReactiveHint[];
  /** 所有帧动画播放完毕后的回调（刷新 HUD / 解锁图鉴 / 弹结算） */
  onSwapResolved(result: MoveResult): void;
  /** 无效交换（棋盘未变化） */
  onInvalidSwap(): void;
  /** 选中棋子提示音 */
  onTileSelected?(): void;
  /** 每一帧动画开始播放时的回调（供界面层播放音效） */
  onFrameAction?(frameIndex: number, result: MoveResult): void;
  /** 当前玩家设置：动画速度与镜头震动 */
  getPreferences?(): BoardPreferences;
}
