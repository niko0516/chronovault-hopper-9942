# 需求追踪矩阵（Requirement Traceability Matrix — Order #9942）

| 需求阶段 | 需求编号 | 核心要求摘要 | 对应源码 / 数据位置 | 对应 Rubric 编号 |
| :--- | :--- | :--- | :--- | :--- |
| v1 | R1.1 | 固定步长 `dt=1/60s` 整数 tick 推进，跨机/无头位级零漂移 | `02_inputs/physics_tuning.json`, `03_reference_app/src/engine/physics.ts` (`stepSimulation`, `serializeExactState`) | `Q-01`, `Q-07` |
| v1 | R1.2 | `24×34` 玩家 AABB 分轴扫掠碰撞，零穿墙、零 NaN | `03_reference_app/src/engine/physics.ts` (`stepSimulation`, `hasSolidOverlap`) | `Q-08` |
| v1 | R1.3 | 键盘移动/跳跃、尖刺与越界瞬时出生点重生、终点星门过关 | `03_reference_app/src/engine/physics.ts` (`respawnPlayer`), `03_reference_app/src/main.ts` | `F-01`, `F-04` |
| v1 | R1.4 | 纯离线 `TS+Vite+Canvas2D`，零外链 CDN，干净目录构建 | `03_reference_app/package.json`, `03_reference_app/vite.config.ts` | `V-01`, `V-02` |
| v2 | R2.1 | 土狼时间 Coyote Time（`6 ticks / 100ms`）第 6 帧精确有效、第 7 帧精确失效 | `03_reference_app/src/engine/physics.ts` (`coyoteTimer`) | `Q-02` |
| v2 | R2.2 | 跳跃输入缓冲 Jump Buffer（`7 ticks / ~120ms`）落地当帧立即自动起跳、第 8 帧过期 | `03_reference_app/src/engine/physics.ts` (`jumpBufferTimer`) | `Q-03` |
| v2 | R2.3 | 松键可变跳高（上升态松键速度乘 `0.50`）短跳显著低于满跳 | `03_reference_app/src/engine/physics.ts` (`jumpCutMultiplier`) | `Q-04` |
| v2 | R2.4 | 墙面滑行首触帧即刻限速（`<= 135 px/s`）与左右蹬墙跳对称水平反推 | `03_reference_app/src/engine/physics.ts` (`detectWallDir`, `wallJumpLock`) | `Q-05` |
| v2 | R2.5 | Solar/Lunar 双相位切换、相位平台实虚互换、相位激光门致命切换 | `03_reference_app/src/engine/physics.ts` (`isSolidTile`, `isLethalTile`), `src/render/canvasRenderer.ts` | `V-04`, `V-05`, `F-02` |
| v2 | R2.6 | 切相嵌入实心块触发安全挤压重生（死亡 +1、归位出生点与初相） | `03_reference_app/src/engine/physics.ts` (`hasSolidOverlap`, `respawnPlayer`) | `Q-06` |
| v3 | R3.1 | 3 套递进关卡（含 9 枚时序水晶与 3 条验证通过的标准通关回放序列） | `02_inputs/levels_9942.json`, `03_reference_app/src/engine/data.ts` | `F-05`, `Q-07` |
| v3 | R3.2 | 确定性按键录像回放引擎与一键 `Replay Demo` 浏览器播放 | `03_reference_app/src/engine/replay.ts`, `03_reference_app/src/main.ts` | `F-06`, `Q-07` |
| v3 | R3.3 | WebAudio 程序化合成音效与静音开关，无头环境零报错降级 | `03_reference_app/src/audio/synth.ts` (`ProceduralSynth`) | `F-07`, `V-02` |
| v3 | R3.4 | `1440×900` 桌面无溢出高对比 HUD、最终关 CTA 与 `390×844` 移动端全四键虚拟触控 | `03_reference_app/index.html`, `src/style.css`, `src/main.ts` | `V-03`, `V-06`, `V-07`, `V-08`, `F-03`, `F-08` |
