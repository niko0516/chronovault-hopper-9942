import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createInitialState,
  EMPTY_INPUT,
  formatTicks,
  isLethalTile,
  isSolidTile,
  serializeExactState,
  stepSimulation,
} from "../src/engine/physics.ts";
import { runDeterministicReplay } from "../src/engine/replay.ts";
import { createMulberry32 } from "../src/engine/prng.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = process.env.CHRONOVAULT_ROOT || path.resolve(__dirname, "../..");
const tuning = JSON.parse(fs.readFileSync(path.join(rootDir, "02_inputs/physics_tuning.json"), "utf8"));
const pack = JSON.parse(fs.readFileSync(path.join(rootDir, "02_inputs/levels_9942.json"), "utf8"));

function makeCustomLevel(grid, initialPhase = "solar") {
  return {
    id: 99,
    code: "TEST",
    name: "Unit Test Sandbox",
    subtitle: "Synthetic Physics Probe",
    initialPhase,
    parTicks: 120,
    grid,
    goldenReplay: [],
  };
}

const results = [];

function runTest(id, name, fn) {
  try {
    fn();
    results.push({ id, name, passed: true });
    console.log(`  PASS [${id}] ${name}`);
  } catch (err) {
    results.push({ id, name, passed: false, error: err?.message || String(err) });
    console.error(`  FAIL [${id}] ${name}:`, err?.message || err);
  }
}

console.log("=== ChronoVault Hopper (#9942) Deterministic Physics Test Suite ===");

// T01: Grid dimensions and spawn integrity across all 3 levels
runTest("T01", "All 3 levels satisfy 24x14 grid dimensions, unique spawn/goal, and 3 shards", () => {
  assert.equal(pack.levels.length, 3);
  for (const lvl of pack.levels) {
    assert.equal(lvl.grid.length, tuning.grid.rows);
    let pCnt = 0, gCnt = 0, cCnt = 0;
    for (const row of lvl.grid) {
      assert.equal(row.length, tuning.grid.cols);
      for (const ch of row) {
        if (ch === "P") pCnt++;
        if (ch === "G") gCnt++;
        if (ch === "C") cCnt++;
      }
    }
    assert.equal(pCnt, 1, `Level ${lvl.id} spawn count`);
    assert.equal(gCnt, 1, `Level ${lvl.id} goal count`);
    assert.equal(cCnt, 3, `Level ${lvl.id} shard count`);
  }
});

// T02: Phase tile solidity & lethality truth table
runTest("T02", "Phase solidity (S/L) and laser lethality (A/B) follow strict symmetry", () => {
  assert.equal(isSolidTile("#", "solar"), true);
  assert.equal(isSolidTile("#", "lunar"), true);
  assert.equal(isSolidTile("S", "solar"), true);
  assert.equal(isSolidTile("S", "lunar"), false);
  assert.equal(isSolidTile("L", "solar"), false);
  assert.equal(isSolidTile("L", "lunar"), true);
  assert.equal(isLethalTile("^", "solar"), true);
  assert.equal(isLethalTile("^", "lunar"), true);
  assert.equal(isLethalTile("A", "solar"), true);
  assert.equal(isLethalTile("A", "lunar"), false);
  assert.equal(isLethalTile("B", "solar"), false);
  assert.equal(isLethalTile("B", "lunar"), true);
});

// T03: Unrounded bit-identical fixed timestep determinism across all 3 levels
runTest("T03", "Two independent simulations yield unrounded bit-identical full simulation states", () => {
  for (const lvl of pack.levels) {
    const r1 = runDeterministicReplay(lvl, tuning);
    const r2 = runDeterministicReplay(lvl, tuning);
    assert.deepStrictEqual(r1.finalState, r2.finalState);
    assert.equal(serializeExactState(r1.finalState), serializeExactState(r2.finalState));
    assert.equal(r1.ticksUsed, r2.ticksUsed);
  }
});

// T04: Mulberry32 PRNG deterministic reproducibility
runTest("T04", "Mulberry32 PRNG seeded with 9942 produces identical streams", () => {
  const g1 = createMulberry32(9942);
  const g2 = createMulberry32(9942);
  for (let i = 0; i < 32; i++) {
    assert.equal(g1(), g2());
  }
});

// T05: Exact Coyote Time upper bound (airborne tick 6 SUCCEEDS)
runTest("T05", "Coyote Time succeeds on the exact 6th airborne tick after walking off a ledge", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P...................#",
    "#####..................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.....................G#",
    "########################",
    "########################",
  ]);
  const s = createInitialState(lvl, tuning);
  let airTicks = 0;
  let jumpedAtAirTick = -1;
  for (let i = 0; i < 120; i++) {
    const inp = { left: false, right: true, jump: false, phaseToggle: false };
    if (!s.player.onGround) {
      airTicks++;
      if (airTicks === 6) inp.jump = true;
    }
    stepSimulation(s, inp, tuning);
    if (s.lastEvents.includes("jump")) {
      jumpedAtAirTick = airTicks;
      assert.ok(s.player.vy < -400);
      break;
    }
  }
  assert.equal(jumpedAtAirTick, 6, `Expected Coyote jump to succeed at exact airborne tick 6, got ${jumpedAtAirTick}`);
});

// T06: Exact Coyote Time expiration bound (airborne tick 7 REJECTED)
runTest("T06", "Coyote Time expires on the exact 7th airborne tick (mid-air jump rejected)", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P...................#",
    "#####..................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.....................G#",
    "########################",
    "########################",
  ]);
  const s = createInitialState(lvl, tuning);
  let airTicks = 0;
  let jumped = false;
  for (let i = 0; i < 120; i++) {
    const inp = { left: false, right: true, jump: false, phaseToggle: false };
    if (!s.player.onGround) {
      airTicks++;
      if (airTicks === 7) inp.jump = true;
    }
    stepSimulation(s, inp, tuning);
    if (s.lastEvents.includes("jump")) jumped = true;
    if (airTicks >= 9) break;
  }
  assert.equal(jumped, false, "Expected Coyote jump to be strictly rejected on airborne tick 7");
});

// T07: Exact Jump Buffer bounds (7 ticks before touchdown fires ON touchdown tick; 8 ticks before expires)
runTest("T07", "Jump Buffer fires on exact touchdown tick when pressed 7 ticks early, and expires at 8 ticks early", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P...................#",
    "#......................#",
    "#.....................G#",
    "########################",
    "########################",
  ]);

  // First measure exact natural touchdown tick without jumping
  const probe = createInitialState(lvl, tuning);
  let landTick = -1;
  for (let t = 1; t <= 60; t++) {
    stepSimulation(probe, EMPTY_INPUT, tuning);
    if (probe.lastEvents.includes("land")) {
      landTick = t;
      break;
    }
  }
  assert.ok(landTick >= 10, `Expected natural landing tick >= 10, got ${landTick}`);

  // Case A: Press jump strictly 7 ticks prior to touchdown (landTick - 7) -> must land AND jump on exact touchdown tick!
  const sOk = createInitialState(lvl, tuning);
  const pressOkTick = landTick - 7;
  let sawSameTickLandAndJump = false;
  for (let t = 1; t <= landTick + 2; t++) {
    stepSimulation(sOk, { ...EMPTY_INPUT, jump: t >= pressOkTick }, tuning);
    if (t === landTick) {
      sawSameTickLandAndJump = sOk.lastEvents.includes("land") && sOk.lastEvents.includes("jump");
    }
  }
  assert.equal(sawSameTickLandAndJump, true, `Expected buffered jump pressed at tick ${pressOkTick} (7 ticks early) to fire on exact touchdown tick ${landTick}`);

  // Case B: Press jump strictly 8 ticks prior (landTick - 8 -> 7-tick buffer expires before landing)
  const sExp = createInitialState(lvl, tuning);
  const pressExpTick = landTick - 8;
  let jumpedExpired = false;
  for (let t = 1; t <= landTick + 2; t++) {
    stepSimulation(sExp, { ...EMPTY_INPUT, jump: t >= pressExpTick }, tuning);
    if (sExp.lastEvents.includes("jump")) jumpedExpired = true;
  }
  assert.equal(jumpedExpired, false, "Expected jump pressed 8 ticks before touchdown to expire without jumping");
});

// T08: Variable jump height (short tap vs full hold)
runTest("T08", "Releasing jump early cuts ascent height significantly below full-hold jump", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P..................G#",
    "########################",
    "########################",
  ]);
  const sShort = createInitialState(lvl, tuning);
  const sFull = createInitialState(lvl, tuning);
  let minYShort = sShort.player.y;
  let minYFull = sFull.player.y;

  for (let t = 0; t < 40; t++) {
    stepSimulation(sShort, { ...EMPTY_INPUT, jump: t < 3 }, tuning);
    stepSimulation(sFull, { ...EMPTY_INPUT, jump: true }, tuning);
    if (sShort.player.y < minYShort) minYShort = sShort.player.y;
    if (sFull.player.y < minYFull) minYFull = sFull.player.y;
  }
  const hShort = sShort.spawnY - minYShort;
  const hFull = sFull.spawnY - minYFull;
  assert.ok(hFull > 88 && hFull < 105, `Full jump height expected ~97px, got ${hFull.toFixed(1)}`);
  assert.ok(hShort < hFull * 0.65, `Short jump (${hShort.toFixed(1)}) must be <65% of full jump (${hFull.toFixed(1)})`);
});

// T09: Wall slide clamps downward velocity on EVERY wall-contact tick including first impact tick
runTest("T09", "Wall sliding clamps falling speed to <= 135 px/s from the very first wall-contact tick", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#...P#.................#",
    "#....#.................#",
    "#....#.................#",
    "#....#.................#",
    "#....#.................#",
    "#....#.................#",
    "#....#.................#",
    "#....#.................#",
    "#....#.................#",
    "#.....................G#",
    "########################",
    "########################",
  ]);
  const s = createInitialState(lvl, tuning);
  let wallContactTicks = 0;
  for (let t = 0; t < 60; t++) {
    stepSimulation(s, { left: false, right: true, jump: false, phaseToggle: false }, tuning);
    if (!s.player.onGround && s.player.wallDir === 1 && s.player.vy > 0) {
      wallContactTicks++;
      assert.equal(s.player.wallSliding, true, `Tick ${t + 1}: expected wallSliding=true on wall contact`);
      assert.ok(
        s.player.vy <= tuning.wall.wallSlideMaxSpeed + 1e-6,
        `Tick ${t + 1}: wall slide vy=${s.player.vy} exceeded max ${tuning.wall.wallSlideMaxSpeed}`
      );
    }
  }
  assert.ok(wallContactTicks >= 20, `Expected >=20 wall-slide ticks, got ${wallContactTicks}`);
});

// T10: Left vs Right wall-jump kick velocities have exact opposite horizontal signs
runTest("T10", "Left and Right wall jumps launch horizontally away from wall with exact opposite vx", () => {
  const leftWallLvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#.#P...................#",
    "#.#....................#",
    "#.#....................#",
    "#.#....................#",
    "#.#....................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.....................G#",
    "########################",
    "########################",
  ]);
  const rightWallLvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#...................P#.#",
    "#....................#.#",
    "#....................#.#",
    "#....................#.#",
    "#....................#.#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..G...................#",
    "########################",
    "########################",
  ]);

  const sL = createInitialState(leftWallLvl, tuning);
  let vxFromLeft = 0;
  for (let t = 0; t < 35; t++) {
    const pressJump = sL.player.wallDir === -1;
    stepSimulation(sL, { left: !pressJump, right: false, jump: pressJump, phaseToggle: false }, tuning);
    if (sL.lastEvents.includes("wall_jump")) {
      vxFromLeft = sL.player.vx;
      break;
    }
  }

  const sR = createInitialState(rightWallLvl, tuning);
  let vxFromRight = 0;
  for (let t = 0; t < 35; t++) {
    const pressJump = sR.player.wallDir === 1;
    stepSimulation(sR, { left: false, right: !pressJump, jump: pressJump, phaseToggle: false }, tuning);
    if (sR.lastEvents.includes("wall_jump")) {
      vxFromRight = sR.player.vx;
      break;
    }
  }

  assert.equal(vxFromLeft, tuning.wall.wallJumpVx, "Left wall jump should kick +vx");
  assert.equal(vxFromRight, -tuning.wall.wallJumpVx, "Right wall jump should kick -vx");
});

// T11: Solar platform supports player in Solar and lets player drop through in Lunar
runTest("T11", "Phase toggle turns Solar floor into pass-through ghost causing clean fall", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P...................#",
    "#..SSS.................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.....................G#",
    "########################",
    "########################",
  ], "solar");
  const s = createInitialState(lvl, tuning);
  const startY = s.player.y;
  for (let t = 0; t < 10; t++) stepSimulation(s, EMPTY_INPUT, tuning);
  assert.equal(s.player.y, startY, "Player must stand steady on Solar tile in Solar phase");

  stepSimulation(s, { ...EMPTY_INPUT, phaseToggle: true }, tuning);
  assert.equal(s.phase, "lunar");
  for (let t = 0; t < 20; t++) stepSimulation(s, EMPTY_INPUT, tuning);
  assert.ok(s.player.y > startY + 45, "Player must fall cleanly through ghosted Solar tile");
});

// T12: Phase laser beam kills in matching phase and is safe in opposite phase
runTest("T12", "Solar laser beam (A) is lethal in Solar phase and safe in Lunar phase", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P.A................G#",
    "########################",
    "########################",
  ], "solar");

  const sSolar = createInitialState(lvl, tuning);
  for (let t = 0; t < 35; t++) {
    stepSimulation(sSolar, { left: false, right: true, jump: false, phaseToggle: false }, tuning);
    if (sSolar.deaths > 0) break;
  }
  assert.equal(sSolar.deaths, 1);
  assert.equal(sSolar.lastDeathReason, "hazard");

  const sLunar = createInitialState(lvl, tuning);
  stepSimulation(sLunar, { left: false, right: true, jump: false, phaseToggle: true }, tuning);
  for (let t = 0; t < 45; t++) {
    stepSimulation(sLunar, { left: false, right: true, jump: false, phaseToggle: false }, tuning);
  }
  assert.equal(sLunar.deaths, 0);
  assert.ok(sLunar.player.x > 6 * tuning.grid.tileSize, "Expected player to walk safely through inactive Solar laser");
});

// T13: Phase crush safety inside ghost Lunar block triggers clean respawn
runTest("T13", "Switching phase while overlapping ghost Lunar block triggers crush respawn with zero stuck state", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P.L................G#",
    "########################",
    "########################",
  ], "solar");
  const s = createInitialState(lvl, tuning);
  for (let t = 0; t < 40; t++) {
    stepSimulation(s, { left: false, right: true, jump: false, phaseToggle: false }, tuning);
    if (s.player.x >= 204) break;
  }
  assert.ok(s.player.x >= 200 && s.player.x <= 240, "Player should be inside ghost Lunar tile");
  stepSimulation(s, { ...EMPTY_INPUT, phaseToggle: true }, tuning);
  assert.equal(s.deaths, 1);
  assert.equal(s.lastDeathReason, "crush");
  assert.equal(s.player.x, s.spawnX);
  assert.equal(s.player.y, s.spawnY);
  assert.equal(s.phase, "solar");
});

// T14: Phase cooldown prevents rapid double-flip jitter within 4 ticks
runTest("T14", "Phase toggle cooldown prevents jitter flips within 4 ticks", () => {
  const s = createInitialState(pack.levels[0], tuning);
  stepSimulation(s, { ...EMPTY_INPUT, phaseToggle: true }, tuning);
  assert.equal(s.phase, "lunar");
  stepSimulation(s, EMPTY_INPUT, tuning);
  stepSimulation(s, { ...EMPTY_INPUT, phaseToggle: true }, tuning);
  assert.equal(s.phase, "lunar", "Flip inside 4-tick cooldown must be ignored");
  stepSimulation(s, EMPTY_INPUT, tuning);
  stepSimulation(s, EMPTY_INPUT, tuning);
  stepSimulation(s, EMPTY_INPUT, tuning);
  stepSimulation(s, { ...EMPTY_INPUT, phaseToggle: true }, tuning);
  assert.equal(s.phase, "solar", "Flip after cooldown expires must succeed");
});

// T15: Permanent spike hazard triggers death and resets shard count cleanly
runTest("T15", "Touching spike increments death count, resets position and uncollects stage shards", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..PC^................G#",
    "########################",
    "########################",
  ]);
  const s = createInitialState(lvl, tuning);
  let collectedBeforeDeath = false;
  for (let t = 0; t < 45; t++) {
    stepSimulation(s, { left: false, right: true, jump: false, phaseToggle: false }, tuning);
    if (s.shardsCollected === 1) collectedBeforeDeath = true;
    if (s.deaths === 1) break;
  }
  assert.equal(collectedBeforeDeath, true);
  assert.equal(s.deaths, 1);
  assert.equal(s.shardsCollected, 0, "Shards reset cleanly on death");
  assert.equal(s.player.x, s.spawnX);
});

// T16: Open abyss fall triggers death_fall without NaN coordinates
runTest("T16", "Falling into open abyss triggers death_fall and restores finite spawn coords", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#..P..................G#",
    "####...................#",
    "####...................#",
  ]);
  const s = createInitialState(lvl, tuning);
  for (let t = 0; t < 120; t++) {
    stepSimulation(s, { left: false, right: true, jump: false, phaseToggle: false }, tuning);
    if (s.deaths > 0) break;
  }
  assert.equal(s.deaths, 1);
  assert.equal(s.lastDeathReason, "fall");
  assert.ok(Number.isFinite(s.player.x) && Number.isFinite(s.player.y));
});

// T17: High-velocity vertical fall never tunnels through 1-tile floor
runTest("T17", "Max fall speed (660 px/s) never tunnels through single-tile solid floor", () => {
  const lvl = makeCustomLevel([
    "########################",
    "#..P...................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.....................G#",
    "########################",
    "#......................#",
  ]);
  const s = createInitialState(lvl, tuning);
  for (let t = 0; t < 90; t++) stepSimulation(s, EMPTY_INPUT, tuning);
  assert.equal(s.deaths, 0);
  assert.equal(s.player.onGround, true);
  assert.equal(s.player.y, 12 * 40 - 34);
});

// T18: Pause status freezes physics tick and coordinates
runTest("T18", "Paused simulation freezes tick counter and player position", () => {
  const s = createInitialState(pack.levels[0], tuning);
  stepSimulation(s, { left: false, right: true, jump: true, phaseToggle: false }, tuning);
  s.status = "paused";
  const sigBefore = serializeExactState(s);
  for (let t = 0; t < 20; t++) {
    stepSimulation(s, { left: false, right: true, jump: true, phaseToggle: true }, tuning);
  }
  assert.equal(serializeExactState(s), sigBefore);
});

// T19..T21: All 3 goldenReplays clear deterministically with 0 deaths and 3/3 shards
runTest("T19", "Level 1 (Dawn Meridian) goldenReplay clears deterministically with 0 deaths and 3/3 shards", () => {
  const r = runDeterministicReplay(pack.levels[0], tuning);
  assert.equal(r.cleared, true);
  assert.equal(r.deaths, 0);
  assert.equal(r.shardsCollected, 3);
  assert.ok(r.phaseToggles >= 1, "Level 1 must require phase toggling");
});

runTest("T20", "Level 2 (Eclipse Shaft) goldenReplay clears deterministically with 0 deaths and 3/3 shards", () => {
  const r = runDeterministicReplay(pack.levels[1], tuning);
  assert.equal(r.cleared, true);
  assert.equal(r.deaths, 0);
  assert.equal(r.shardsCollected, 3);
  assert.ok(r.phaseToggles >= 1);
});

runTest("T21", "Level 3 (Chrono Citadel) goldenReplay clears deterministically with 0 deaths and 3/3 shards", () => {
  const r = runDeterministicReplay(pack.levels[2], tuning);
  assert.equal(r.cleared, true);
  assert.equal(r.deaths, 0);
  assert.equal(r.shardsCollected, 3);
  assert.ok(r.phaseToggles >= 2);
});

// T22: Time formatter produces exact mm:ss.cc strings
runTest("T22", "formatTicks formats 0, 194, and 3660 ticks accurately at 60Hz", () => {
  assert.equal(formatTicks(0, 60), "00:00.00");
  assert.equal(formatTicks(194, 60), "00:03.23");
  assert.equal(formatTicks(3660, 60), "01:01.00");
});

const jsonOutIdx = process.argv.indexOf("--json-out");
if (jsonOutIdx >= 0 && process.argv[jsonOutIdx + 1]) {
  fs.writeFileSync(
    process.argv[jsonOutIdx + 1],
    JSON.stringify({ total: results.length, passed: results.filter((r) => r.passed).length, results }, null, 2) + "\n",
    "utf8"
  );
}

const passed = results.filter((r) => r.passed).length;
console.log(`\nSUMMARY: ${passed}/${results.length} physics tests passed.`);
if (passed !== results.length) {
  process.exit(1);
}
