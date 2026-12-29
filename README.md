# ChronoVault Hopper — B1 Visual Coding 网页游戏 · 平台跳跃 · 专家级评测题（订单 #9942）

本仓库为 ClawHunt 订单 **`#9942`** 专属原创的 Visual Coding 单仓四部分完整题包：**《ChronoVault Hopper》（时序穹顶跃迁者）双相位精密平台跳跃网页游戏**。

## 为什么是“专家级”？
本题复杂度源于**确定性精密跳跃物理手感 + 双相位时空机关状态耦合 + 可量化全自动回放通关验真**，而非堆砌冗长素材：
1. **固定步长 `60Hz (dt=1/60s)` 确定性引擎**：纯无状态 DOM 隔离物理内核，AABB 分轴扫掠防穿墙、防 NaN、跨机器与无头环境位级一致；
2. **四项精密平台跳跃手感机制**：Coyote Time（`100ms / 6 ticks`）、Jump Buffer（`~120ms / 7 ticks`）、松键可变跳高（`0.50` 速度截断）、墙面滑行限速（`<= 135 px/s`）与左右对称蹬墙跳（`±290 px/s`）；
3. **Solar（琥珀金 `#F59E0B`）× Lunar（电光青 `#06B6D4`）双相位耦合**：相位实体/虚体平台互换、双相位激光门开关切换，以及虚体切相重叠时的安全挤压重生判定（杜绝卡死墙内）；
4. **3 套递增关卡与 100% 实测确定性通关录像**：每套关卡均带 3 枚时序水晶与经引擎实跑验真的 `goldenReplay` 标准按键帧序列（全部 0 死亡、3/3 水晶通关），前端一键 `Replay Demo` 可视化回放；
5. **零外部 CDN 与 24 条二元 Rubric 自动验真**：纯 `TypeScript 5 + Vite 5 + Canvas2D + WebAudio`，离线一键编译、运行 22 组物理单测与无头 Chromium 1440×900 / 390×844 全量验真。

## 仓库目录结构
```text
chronovault-hopper-9942/
├── README.md                              # 总览与一键验收命令
├── LICENSE                                # MIT 许可（显式授权覆盖 AI 训练、评测与改写）
├── PROVENANCE.md                          # 全仓原创来源、零外链保证与第三方许可披露
├── MANIFEST_UNIQUENESS.json               # 订单 #9942 专属唯一性声明与全文件 SHA-256 清单
├── 01_prompt/
│   ├── prompt_v1.md                       # 初版委托：固定步长 Tilemap 碰撞与基础跑跳
│   ├── prompt_v2_evolution.md             # 二轮演进：四项精密跳跃手感与双相位机关
│   ├── prompt_v3_evolution.md             # 三轮演进：3 关递进、确定性回放、合成音效与双端触控
│   └── REQUIREMENT_TRACEABILITY.md        # 需求 → 源码 → Rubric 逐条追踪矩阵
├── 02_inputs/
│   ├── hud_and_level_wireframe.svg        # 1440×900 与 390×844 双端矢量线框参考图
│   ├── levels_9942.json                   # 3 关完整网格数据与实测通关 goldenReplay 序列
│   └── physics_tuning.json                # 显式物理与手感常数配置
├── 03_reference_app/                      # 离线可运行 TS + Vite + Canvas2D + WebAudio 参考成品
└── 04_rubric/
    ├── rubric.json & rubric.md            # 24 条客观可判定（是/否）二元验收标准
    ├── verify_structure.mjs               # 标准 1 & 5 结构与 SHA-256 防重验真
    ├── verify.mjs                         # 标准 3 22 组物理单测 + 24 条无头浏览器验真 + 4 截图
    ├── verify_provenance.mjs              # 标准 4 来源与开源许可精确核验
    ├── structure_report.json              # 结构与防重实测报告
    ├── verify_report.json                 # 24/24 实测验收报告
    ├── provenance_report.json             # 许可与来源实测报告
    └── screenshots/                       # 4 张桌面/移动高清实机 PNG 截图
```

## 干净环境一键复现验收命令
```bash
# 1. 构建并校验编译零报错（标准 2）
cd 03_reference_app
npm ci
npx tsc --noEmit
npm run build

# 2. 运行 22 组物理单测 + 24 条二元 Rubric 无头浏览器验收（标准 3）
node ../04_rubric/verify.mjs

# 3. 校验四部分目录完整性与 #9942 SHA-256 防重清单（标准 1 & 5）
node ../04_rubric/verify_structure.mjs

# 4. 校验全仓来源登记与第三方许可准确披露（标准 4）
node ../04_rubric/verify_provenance.mjs
```
