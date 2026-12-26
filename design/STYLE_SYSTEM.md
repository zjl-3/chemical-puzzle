# 视觉与音频风格系统（higgsfield-game-generation skill 应用记录）

> 依据官方 `higgsfield-game-generation` skill（v0.12.0，GitHub `higgsfield-ai/skills` 历史版本 `9db2e5b`）的 `references/game-design-system.md` 与 `references/stylization.md` 制定。
> 本项目为既有 Phaser 3 游戏的持续迭代：所有表现资产均为 **运行时程序化生成**（Canvas / SVG / Web Audio），不依赖外部图片 / 音频文件；本文件固化统一风格合同与资产清单，供后续通过模型生成替换或扩充时保持同一视觉语言。

## STYLE FORMULA（逐字节用于一切视觉提示词）

> Flat vector sci-fi laboratory glassware aesthetic with soft neon rim gradients and crisp geometric silhouettes. Rounded tiles and circular atom motifs with thin luminous outlines and precise molecular bond geometry. Deep navy laboratory environment, elements in cool spectral accents with pale ivory symbols, compounds in muted teal-blue glass tones, reactive props in warm amber-orange, rare hazards in violet, charge effects in acid yellow. Focused low-glare lab mood. High contrast between luminous pieces and deep navy board, readable atom labels, consistent flat frontal puzzle perspective.

（共 84 词，满足 60–90 词要求；perspective 词为 `flat frontal`，对应 8×8 平面解谜棋盘。）

## 角色调色板（Block 3：按角色，而非全局单色）

| 角色 | 色彩策略 | 实现位置 |
| --- | --- | --- |
| 环境 / 棋盘底 | 深海军蓝低眩光实验室底 `#081120` / `#0b1426`，细青蓝描边 | `style.css`、`BoardScene.drawBackdrop` |
| 原子元素 | 冷色光谱强调色（H 冰蓝、O 珊瑚红、C 石墨灰、N 靛蓝、Na 琥珀、Cl 翠绿、Zn 银灰、Cs 紫） | `data/elements.ts`、`phaser/textures.ts` |
| 分子 / 化合物 | 深色玻璃底板 + 浅象牙原子符号 + 青蓝 / 青绿 / 紫等物质色，统一细亮描边 | `data/substances.ts`、`textures.drawMolecule` |
| 道具 / 高危反应物 | 暖琥珀橙（点火器、高温包、裂变核心）、冷蓝（低温包）、酸黄（电荷）、紫（稀有铯） | `textures.drawPropIcon`、`data/substances.ts` |
| 电荷 / 电链 | 酸性亮黄 `#fde047` + 白色核心闪电 | `BoardScene.drawLightning`、`updateEnvOverlay` |
| 热量 / 冷区 | 升温橙红覆盖层、降温冰蓝覆盖层（叠加模式 ADD，低透明度不遮挡符号） | `BoardScene.updateEnvOverlay` / `drawTransientHeat` |

## 可读性与无障碍规则

- 颜色只作辅助识别：每个元素棋子始终同时显示元素符号与原子序数；分子棋子显示化学式角标 + 原子连接图；道具显示图标 + 中文名。
- 关键信号多通道：可触发反应同时用「反应物连线 + 琥珀菱形角标 + 呼吸闪烁」，选中目标同时用「圆角光环 + 小圆点 + 颜色」，键盘光标独立为蓝色双线框。
- 信息层级：可交换目标 / 可触发的反应提示不会遮挡棋子符号；得分、连锁、反应记录同时在画面内文字与 DOM HUD 呈现。
- 动效可调：设置提供「动画速度（标准 / 快速）」与「镜头震动（开 / 关）」，关闭震动仍保留闪光与粒子反馈；支持键盘操作（方向键 / 空格 / 回车 / Esc）。

## 资产清单

完整清单见 [`assets.csv`](./assets.csv)。当前所有资产来源为运行时程序化生成（`procedural-*`），已在真实页面中按 8×8 棋盘实际显示尺寸（76px 棋子）验证可读性。

## 关于 Higgsfield CLI 与模型生成

- 官方仓库 `higgsfield-ai/skills` 的 `main` 分支已将该 skill 合并进 `higgsfield-websites`（提交 `383c14a`），本技能包取自其最后一个独立版本 `9db2e5b`（v0.12.0），含 `SKILL.md`、`references/*` 与 `scripts/*`。
- 技能包已安装到用户级 `~/.workbuddy/skills/higgsfield-game-generation`。
- 官方安装脚本仅支持 macOS / Linux（`uname` 检测），当前 Windows 环境无法直接安装 `higgsfield` CLI，也没有已登录的 Higgsfield 账号会话；因此本迭代**没有调用模型生成资产**，而是按同一 STYLE FORMULA 与角色调色板完善程序化资产，并在清单中记录可替换位置。若后续在受支持环境登录 CLI，可按 `design/assets.csv` 中 `regenerate_candidate` 标记的条目逐项生成并替换（保持公式逐字节一致）。
