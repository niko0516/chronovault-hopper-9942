import type {
  InputFrame,
  LevelDefinition,
  Phase,
  PhysicsTuning,
  Rect,
  ShardEntity,
  SimState,
} from "./types.ts";

export const EMPTY_INPUT: InputFrame = {
  left: false,
  right: false,
  jump: false,
  phaseToggle: false,
};

const EPS = 1e-6;

export function isSolidTile(tile: string, phase: Phase): boolean {
  if (tile === "#") return true;
  if (tile === "S") return phase === "solar";
  if (tile === "L") return phase === "lunar";
  return false;
}

export function isLethalTile(tile: string, phase: Phase): boolean {
  if (tile === "^") return true;
  if (tile === "A") return phase === "solar";
  if (tile === "B") return phase === "lunar";
  return false;
}

export function getTileAt(grid: string[], cols: number, rows: number, col: number, row: number): string {
  if (col < 0 || col >= cols) return "#"; // closed horizontal arena bounds
  if (row < 0) return "#"; // closed ceiling bound
  if (row >= rows) return "."; // open bottom abyss triggers fall death
  return grid[row][col] ?? ".";
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - EPS &&
    a.x + a.w > b.x + EPS &&
    a.y < b.y + b.h - EPS &&
    a.y + a.h > b.y + EPS
  );
}

function getHazardHitbox(tile: string, col: number, row: number, tileSize: number): Rect {
  const x = col * tileSize;
  const y = row * tileSize;
  if (tile === "^") {
    return { x: x + 7, y: y + tileSize - 18, w: tileSize - 14, h: 18 };
  }
  return { x: x + 13, y, w: tileSize - 26, h: tileSize };
}

function hasSolidOverlap(
  grid: string[],
  cols: number,
  rows: number,
  tileSize: number,
  phase: Phase,
  rect: Rect
): boolean {
  const minCol = Math.floor(rect.x / tileSize);
  const maxCol = Math.floor((rect.x + rect.w - EPS) / tileSize);
  const minRow = Math.floor(rect.y / tileSize);
  const maxRow = Math.floor((rect.y + rect.h - EPS) / tileSize);
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const t = getTileAt(grid, cols, rows, c, r);
      if (isSolidTile(t, phase)) {
        const tileRect: Rect = { x: c * tileSize, y: r * tileSize, w: tileSize, h: tileSize };
        if (rectsOverlap(rect, tileRect)) return true;
      }
    }
  }
  return false;
}

function detectWallDir(
  grid: string[],
  cols: number,
  rows: number,
  tileSize: number,
  phase: Phase,
  x: number,
  y: number,
  w: number,
  h: number,
  facing: 1 | -1
): -1 | 0 | 1 {
  const touchLeft = hasSolidOverlap(grid, cols, rows, tileSize, phase, {
    x: x - 1,
    y: y + 2,
    w: 1,
    h: h - 4,
  });
  const touchRight = hasSolidOverlap(grid, cols, rows, tileSize, phase, {
    x: x + w,
    y: y + 2,
    w: 1,
    h: h - 4,
  });
  if (touchLeft && !touchRight) return -1;
  if (touchRight && !touchLeft) return 1;
  if (touchLeft && touchRight) return facing === -1 ? -1 : 1;
  return 0;
}

export function createInitialState(level: LevelDefinition, tuning: PhysicsTuning): SimState {
  const tileSize = tuning.grid.tileSize;
  const rows = level.grid.length;
  const cols = level.grid[0]?.length ?? tuning.grid.cols;
  const pw = tuning.player.width;
  const ph = tuning.player.height;

  let spawnX = tileSize * 1 + (tileSize - pw) / 2;
  let spawnY = tileSize * (rows - 2) - ph;
  let goalRect: Rect = {
    x: (cols - 2) * tileSize + 4,
    y: (rows - 2) * tileSize + 2,
    w: tileSize - 8,
    h: tileSize - 2,
  };
  const shards: ShardEntity[] = [];
  let shardId = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = level.grid[r][c];
      if (ch === "P") {
        spawnX = c * tileSize + (tileSize - pw) / 2;
        spawnY = (r + 1) * tileSize - ph;
      } else if (ch === "G") {
        goalRect = {
          x: c * tileSize + 4,
          y: r * tileSize + 2,
          w: tileSize - 8,
          h: tileSize - 2,
        };
      } else if (ch === "C") {
        shards.push({
          id: shardId++,
          col: c,
          row: r,
          x: c * tileSize + tileSize / 2,
          y: r * tileSize + tileSize / 2,
          collected: false,
        });
      }
    }
  }

  const onGroundInit = hasSolidOverlap(level.grid, cols, rows, tileSize, level.initialPhase, {
    x: spawnX,
    y: spawnY + 1,
    w: pw,
    h: ph,
  });

  return {
    levelId: level.id,
    levelCode: level.code,
    levelName: level.name,
    cols,
    rows,
    tileSize,
    grid: level.grid,
    initialPhase: level.initialPhase,
    phase: level.initialPhase,
    phaseCooldown: 0,
    spawnX,
    spawnY,
    goalRect,
    shards,
    shardsCollected: 0,
    player: {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      w: pw,
      h: ph,
      facing: 1,
      onGround: onGroundInit,
      wallDir: 0,
      wallSliding: false,
      coyoteTimer: onGroundInit ? tuning.jumping.coyoteTicks : 0,
      jumpBufferTimer: 0,
      jumpCutApplied: false,
      wallJumpLock: 0,
    },
    status: "playing",
    tick: 0,
    deaths: 0,
    lastDeathReason: "none",
    phaseToggles: 0,
    prevInput: { ...EMPTY_INPUT },
    lastEvents: [],
  };
}

export function respawnPlayer(state: SimState, tuning: PhysicsTuning, reason: "hazard" | "crush" | "fall"): void {
  state.deaths += 1;
  state.lastDeathReason = reason;
  state.phase = state.initialPhase;
  state.phaseCooldown = 0;

  for (const s of state.shards) {
    s.collected = false;
  }
  state.shardsCollected = 0;

  const p = state.player;
  p.x = state.spawnX;
  p.y = state.spawnY;
  p.vx = 0;
  p.vy = 0;
  p.facing = 1;
  p.wallDir = 0;
  p.wallSliding = false;
  p.jumpBufferTimer = 0;
  p.jumpCutApplied = false;
  p.wallJumpLock = 0;
  p.onGround = hasSolidOverlap(state.grid, state.cols, state.rows, state.tileSize, state.phase, {
    x: p.x,
    y: p.y + 1,
    w: p.w,
    h: p.h,
  });
  p.coyoteTimer = p.onGround ? tuning.jumping.coyoteTicks : 0;

  if (reason === "crush") state.lastEvents.push("death_crush");
  else if (reason === "fall") state.lastEvents.push("death_fall");
  else state.lastEvents.push("death_hazard");
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

export function stepSimulation(state: SimState, input: InputFrame, tuning: PhysicsTuning): SimState {
  state.lastEvents = [];
  if (state.status !== "playing") {
    state.prevInput = { ...input };
    return state;
  }

  const dt = tuning.simulation.dt;
  const ts = state.tileSize;
  const p = state.player;
  const wasOnGround = p.onGround;

  // 1. Phase toggle on rising edge
  const phaseEdge = input.phaseToggle && !state.prevInput.phaseToggle;
  if (phaseEdge && state.phaseCooldown === 0) {
    state.phase = state.phase === "solar" ? "lunar" : "solar";
    state.phaseCooldown = tuning.phase.phaseCooldownTicks;
    state.phaseToggles += 1;
    state.lastEvents.push(state.phase === "solar" ? "phase_solar" : "phase_lunar");

    // Safety crush check: overlapping newly solidified phase block triggers immediate respawn
    if (
      hasSolidOverlap(state.grid, state.cols, state.rows, ts, state.phase, {
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
      })
    ) {
      respawnPlayer(state, tuning, "crush");
      state.tick += 1;
      state.prevInput = { ...input };
      return state;
    }

    p.onGround = hasSolidOverlap(state.grid, state.cols, state.rows, ts, state.phase, {
      x: p.x,
      y: p.y + 1,
      w: p.w,
      h: p.h,
    });
  } else if (state.phaseCooldown > 0) {
    state.phaseCooldown -= 1;
  }

  if (p.wallJumpLock > 0) {
    p.wallJumpLock -= 1;
  }

  // 2. Jump buffer load (exact 7-tick window: pressed up to 7 ticks before touchdown still fires on landing tick)
  const jumpEdge = input.jump && !state.prevInput.jump;
  if (jumpEdge) {
    p.jumpBufferTimer = tuning.jumping.jumpBufferTicks;
  }

  // Refresh Coyote timer when grounded; airborne coyote is consumed BEFORE decrement so all 6 airborne ticks succeed
  if (p.onGround) {
    p.coyoteTimer = tuning.jumping.coyoteTicks;
  }

  // 3. Pre-move wall adjacency check (airborne wall jump may trigger in ascent or descent)
  p.wallDir = p.onGround
    ? 0
    : detectWallDir(state.grid, state.cols, state.rows, ts, state.phase, p.x, p.y, p.w, p.h, p.facing);
  p.wallSliding = false;

  // 4. Consume Jump (Ground / Coyote priority, then Wall Jump)
  let jumpedThisTick = false;
  if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
    p.vy = tuning.jumping.jumpVelocity;
    p.onGround = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.jumpCutApplied = false;
    jumpedThisTick = true;
    state.lastEvents.push("jump");
  } else if (p.jumpBufferTimer > 0 && p.wallDir !== 0) {
    p.vx = -p.wallDir * tuning.wall.wallJumpVx;
    p.vy = tuning.wall.wallJumpVy;
    p.facing = (-p.wallDir) as 1 | -1;
    p.wallJumpLock = tuning.wall.wallJumpLockTicks;
    p.jumpBufferTimer = 0;
    p.jumpCutApplied = false;
    jumpedThisTick = true;
    state.lastEvents.push("wall_jump");
  }

  // 5. Variable jump height cut when releasing jump while ascending
  if (!input.jump && p.vy < 0 && !p.jumpCutApplied) {
    p.vy *= tuning.jumping.jumpCutMultiplier;
    p.jumpCutApplied = true;
  }

  // 6. Horizontal acceleration / deceleration
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (p.wallJumpLock === 0) {
    if (moveDir !== 0) {
      p.facing = moveDir as 1 | -1;
      const accel = p.onGround ? tuning.movement.groundAccel : tuning.movement.airAccel;
      p.vx = approach(p.vx, moveDir * tuning.movement.maxRunSpeed, accel * dt);
    } else {
      const decel = p.onGround ? tuning.movement.groundDecel : tuning.movement.airDecel;
      p.vx = approach(p.vx, 0, decel * dt);
    }
  }

  // 7. Horizontal AABB sweep FIRST so fresh wall contact is clamped on the exact impact tick
  p.x += p.vx * dt;
  const xMinCol = Math.floor(p.x / ts);
  const xMaxCol = Math.floor((p.x + p.w - EPS) / ts);
  const xMinRow = Math.floor(p.y / ts);
  const xMaxRow = Math.floor((p.y + p.h - EPS) / ts);
  for (let r = xMinRow; r <= xMaxRow; r++) {
    for (let c = xMinCol; c <= xMaxCol; c++) {
      const t = getTileAt(state.grid, state.cols, state.rows, c, r);
      if (!isSolidTile(t, state.phase)) continue;
      const tileRect: Rect = { x: c * ts, y: r * ts, w: ts, h: ts };
      if (rectsOverlap({ x: p.x, y: p.y, w: p.w, h: p.h }, tileRect)) {
        if (p.vx > 0) {
          p.x = tileRect.x - p.w;
          p.vx = 0;
        } else if (p.vx < 0) {
          p.x = tileRect.x + tileRect.w;
          p.vx = 0;
        }
      }
    }
  }

  // 8. Gravity & immediate Wall Slide clamping (including first frame of horizontal wall contact)
  p.vy = Math.min(p.vy + tuning.jumping.gravity * dt, tuning.jumping.maxFallSpeed);
  if (!p.onGround) {
    const postXWallDir = detectWallDir(
      state.grid,
      state.cols,
      state.rows,
      ts,
      state.phase,
      p.x,
      p.y,
      p.w,
      p.h,
      p.facing
    );
    p.wallDir = postXWallDir;
    if (postXWallDir !== 0 && p.vy > 0 && moveDir !== -postXWallDir) {
      if (p.vy > tuning.wall.wallSlideMaxSpeed) {
        p.vy = tuning.wall.wallSlideMaxSpeed;
      }
      p.wallSliding = true;
    }
  }

  // 9. Vertical AABB sweep
  p.y += p.vy * dt;
  p.onGround = false;
  const yMinCol = Math.floor(p.x / ts);
  const yMaxCol = Math.floor((p.x + p.w - EPS) / ts);
  const yMinRow = Math.floor(p.y / ts);
  const yMaxRow = Math.floor((p.y + p.h - EPS) / ts);
  for (let r = yMinRow; r <= yMaxRow; r++) {
    for (let c = yMinCol; c <= yMaxCol; c++) {
      const t = getTileAt(state.grid, state.cols, state.rows, c, r);
      if (!isSolidTile(t, state.phase)) continue;
      const tileRect: Rect = { x: c * ts, y: r * ts, w: ts, h: ts };
      if (rectsOverlap({ x: p.x, y: p.y, w: p.w, h: p.h }, tileRect)) {
        if (p.vy > 0) {
          p.y = tileRect.y - p.h;
          p.vy = 0;
          p.onGround = true;
        } else if (p.vy < 0) {
          p.y = tileRect.y + tileRect.h;
          p.vy = 0;
        }
      }
    }
  }

  // Ground persistence probe when vy === 0
  if (!p.onGround && p.vy === 0) {
    p.onGround = hasSolidOverlap(state.grid, state.cols, state.rows, ts, state.phase, {
      x: p.x,
      y: p.y + 1,
      w: p.w,
      h: p.h,
    });
  }

  if (p.onGround && !wasOnGround) {
    state.lastEvents.push("land");
    p.jumpCutApplied = false;
    p.wallSliding = false;
    p.wallDir = 0;

    // Resolve buffered jump on the exact touchdown tick!
    if (p.jumpBufferTimer > 0) {
      p.vy = tuning.jumping.jumpVelocity;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.jumpCutApplied = false;
      jumpedThisTick = true;
      state.lastEvents.push("jump");
      if (!input.jump) {
        p.vy *= tuning.jumping.jumpCutMultiplier;
        p.jumpCutApplied = true;
      }
    }
  }

  // End-of-tick timer decay:
  // - Coyote decays once per airborne tick after leaving ground (so airborne ticks 1..6 succeed, tick 7+ rejects)
  // - Jump buffer decays once per unconsumed tick (so pressing 1..7 ticks prior to landing fires on touchdown, 8+ expires)
  if (p.onGround) {
    p.coyoteTimer = tuning.jumping.coyoteTicks;
    p.wallDir = 0;
    p.wallSliding = false;
  } else {
    if (!wasOnGround && !jumpedThisTick && p.coyoteTimer > 0) {
      p.coyoteTimer -= 1;
    }
    p.wallDir = detectWallDir(
      state.grid,
      state.cols,
      state.rows,
      ts,
      state.phase,
      p.x,
      p.y,
      p.w,
      p.h,
      p.facing
    );
  }

  if (!jumpedThisTick && !jumpEdge && p.jumpBufferTimer > 0) {
    p.jumpBufferTimer -= 1;
  }

  // 10. Finite & fall bounds guard
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
    respawnPlayer(state, tuning, "fall");
    state.tick += 1;
    state.prevInput = { ...input };
    return state;
  }
  if (p.y > state.rows * ts + 48) {
    respawnPlayer(state, tuning, "fall");
    state.tick += 1;
    state.prevInput = { ...input };
    return state;
  }

  const playerRect: Rect = { x: p.x, y: p.y, w: p.w, h: p.h };

  // 11. Collect Shards
  for (const s of state.shards) {
    if (s.collected) continue;
    const shardRect: Rect = { x: s.x - 12, y: s.y - 12, w: 24, h: 24 };
    if (rectsOverlap(playerRect, shardRect)) {
      s.collected = true;
      state.shardsCollected += 1;
      state.lastEvents.push("shard");
    }
  }

  // 12. Check Hazards (spikes & active phase lasers)
  const hMinCol = Math.max(0, Math.floor(p.x / ts));
  const hMaxCol = Math.min(state.cols - 1, Math.floor((p.x + p.w - EPS) / ts));
  const hMinRow = Math.max(0, Math.floor(p.y / ts));
  const hMaxRow = Math.min(state.rows - 1, Math.floor((p.y + p.h - EPS) / ts));
  for (let r = hMinRow; r <= hMaxRow; r++) {
    for (let c = hMinCol; c <= hMaxCol; c++) {
      const t = state.grid[r][c];
      if (!isLethalTile(t, state.phase)) continue;
      if (rectsOverlap(playerRect, getHazardHitbox(t, c, r, ts))) {
        respawnPlayer(state, tuning, "hazard");
        state.tick += 1;
        state.prevInput = { ...input };
        return state;
      }
    }
  }

  // 13. Check Goal Portal
  if (rectsOverlap(playerRect, state.goalRect)) {
    state.status = "cleared";
    state.lastEvents.push("clear");
  }

  state.tick += 1;
  state.prevInput = { ...input };
  return state;
}

export function formatTicks(ticks: number, fixedHz = 60): string {
  const totalCs = Math.round((ticks / fixedHz) * 100);
  const mins = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/**
 * Unrounded exact state snapshot for bit-identical determinism assertions.
 */
export function serializeExactState(state: SimState): string {
  return JSON.stringify({
    levelId: state.levelId,
    tick: state.tick,
    status: state.status,
    phase: state.phase,
    phaseCooldown: state.phaseCooldown,
    deaths: state.deaths,
    lastDeathReason: state.lastDeathReason,
    shardsCollected: state.shardsCollected,
    shards: state.shards.map((s) => s.collected),
    phaseToggles: state.phaseToggles,
    player: state.player,
  });
}

export function computeStateSignature(state: SimState): string {
  return serializeExactState(state);
}
