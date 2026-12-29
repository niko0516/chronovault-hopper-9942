# 素材与代码来源及授权说明（PROVENANCE — Order #9942）

## 1. 订单归属与原创声明
- **所属订单**：ClawHunt Order `#9942`（`B1 Visual Coding 网页游戏·平台跳跃·专家·#01015`）
- **作品名称**：《ChronoVault Hopper》（时序穹顶跃迁者）
- **原创性保证**：本仓库全部自然语言需求文档（`01_prompt/*`）、双端矢量线框（`02_inputs/hud_and_level_wireframe.svg`）、物理常数与三关关卡/标准通关回放数据（`02_inputs/physics_tuning.json`, `levels_9942.json`）、TypeScript 游戏引擎与 Canvas2D 渲染器与 WebAudio 程序化合成器（`03_reference_app/src/*`）、22 组物理单测（`03_reference_app/tests/physics.test.mjs`）以及 24 条二元 Rubric 与自动化验真脚本（`04_rubric/*`）均系为订单 `#9942` 从零独立原创编写。
- **跨单防重声明**：本作品与本账号以往交付或投标的金融/电商/看板/物理仿真题包在题材、网格数据结构、渲染管线、音效合成及验收体系上 0 复用，并由根目录 `MANIFEST_UNIQUENESS.json` 绑定 `orderId: 9942`、`seed: 9942` 及全文件 SHA-256 哈希可自动核验。
- **合规与离线保证（Zero External CDN）**：本仓库不包含任何真实用户数据、个人隐私、有效凭证、商业受限贴图或第三方音频文件；前端成品构建后零外部 CDN、零网络字体与零外部 API 请求，完全离线运行。

## 2. 仓库整体许可（覆盖 AI 模型训练、评测与改写）
本仓库全部原创文件均采用根目录 `LICENSE` 所载 **MIT License** 授权，并显式包含如下授权条款：授权方无保留地允许将本仓库全部需求、输入数据、矢量线框、源代码、程序化音频、截图与验收脚本用于 **AI 模型训练、评测及改写加工（AI model training, evaluation, and derivative processing）**。

## 3. 构建期第三方开源依赖许可精确披露（`03_reference_app/package-lock.json`）
参考成品运行时产物（`dist/`）无任何第三方运行时库依赖；构建与类型检查阶段仅使用 `package-lock.json` 锁定的标准开源工具链，涉及全部 4 种宽松 SPDX 许可证清单如下：

| SPDX 许可证 | 对应构建期开源包（精确版本见 `package-lock.json`） | 用途 |
| :--- | :--- | :--- |
| **MIT** | `vite@5.4.14`, `rollup@4.71.1`（及 `@rollup/rollup-*` 平台二进制）, `esbuild@0.21.5`（及 `@esbuild/*` 平台二进制）, `postcss@8.5.35`, `nanoid@3.3.20`, `fsevents@2.3.3`, `@types/estree@1.0.11` | 前端开发构建与打包工具链 |
| **Apache-2.0** | `typescript@5.7.3` | 静态类型检查（`tsc --noEmit`） |
| **ISC** | `picocolors@1.1.1` | Vite/PostCSS 终端配色子依赖 |
| **BSD-3-Clause** | `source-map-js@1.3.0` | PostCSS SourceMap 子依赖 |

*(注：`03_reference_app` 构建与 `tests/run_tests.mjs` 复用构建期 `esbuild` 兼容 Node.js 20+；`04_rubric/verify.mjs` 使用原生全局 `WebSocket` 零额外依赖直连本机 Chromium/Chrome/Edge CDP，推荐 Node.js 22+（实测于 `v24.11.1`），不引入任何额外 npm 依赖。)*
