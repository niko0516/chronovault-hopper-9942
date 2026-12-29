import "./style.css";
import { LEVELS_PACK, PHYSICS_TUNING } from "./engine/data.ts";
import {
  computeStateSignature,
  createInitialState,
  EMPTY_INPUT,
  formatTicks,
  stepSimulation,
} from "./engine/physics.ts";
import { expandReplay } from "./engine/replay.ts";
import type { InputFrame, LevelDefinition, SimState } from "./engine/types.ts";
import { ProceduralSynth } from "./audio/synth.ts";
import { CanvasRenderer } from "./render/canvasRenderer.ts";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

const hudLevelSub = document.getElementById("hud-level-sub")!;
const hudPhasePill = document.getElementById("hud-phase-pill")!;
const hudPhaseText = document.getElementById("hud-phase-text")!;
const hudShards = document.getElementById("hud-shards")!;
const hudDeaths = document.getElementById("hud-deaths")!;
const hudTime = document.getElementById("hud-time")!;
const clearCtaBar = document.getElementById("clear-cta-bar") as HTMLDivElement;
const btnClearNext = document.getElementById("btn-clear-next") as HTMLButtonElement;
const btnClearReplay = document.getElementById("btn-clear-replay") as HTMLButtonElement;

const btnReplay = document.getElementById("btn-replay") as HTMLButtonElement;
const btnPause = document.getElementById("btn-pause") as HTMLButtonElement;
const btnRestart = document.getElementById("btn-restart") as HTMLButtonElement;
const btnMute = document.getElementById("btn-mute") as HTMLButtonElement;
const levelButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-level]")];

const synth = new ProceduralSynth();
const renderer = new CanvasRenderer(PHYSICS_TUNING);

let currentLevelIndex = 0;
let state: SimState = createInitialState(LEVELS_PACK.levels[0], PHYSICS_TUNING);
let replayFrames: InputFrame[] = [];
let replayCursor = 0;
let replayActive = false;

const manualInput: InputFrame = { ...EMPTY_INPUT };
let phaseQueued = false;
let jumpQueued = false;

function clearTransientInputs(preserveHeldPhaseEdge = false): void {
  phaseQueued = false;
  jumpQueued = false;
  if (!preserveHeldPhaseEdge) {
    manualInput.left = false;
    manualInput.right = false;
    manualInput.jump = false;
    manualInput.phaseToggle = false;
  }
}

function getLevel(index: number): LevelDefinition {
  const clamped = Math.max(0, Math.min(LEVELS_PACK.levels.length - 1, index));
  return LEVELS_PACK.levels[clamped];
}

function renderNow(): void {
  const progress =
    replayActive && replayFrames.length > 0 ? Math.min(1, replayCursor / replayFrames.length) : 0;
  renderer.render(ctx, state, replayActive, progress);
  syncHud();
}

function loadLevel(index: number): void {
  currentLevelIndex = Math.max(0, Math.min(LEVELS_PACK.levels.length - 1, index));
  const lvl = getLevel(currentLevelIndex);
  state = createInitialState(lvl, PHYSICS_TUNING);
  const heldPhase = manualInput.phaseToggle;
  clearTransientInputs(false);
  // Restore only held phaseToggle state in prevInput so holding Shift across restart never double-flips
  manualInput.phaseToggle = heldPhase;
  state.prevInput = { ...EMPTY_INPUT, phaseToggle: heldPhase };
  replayActive = false;
  replayFrames = [];
  replayCursor = 0;
  renderer.resetEffects();
  updateLevelButtons();
  renderNow();
}

function startGoldenReplay(): void {
  const lvl = getLevel(currentLevelIndex);
  state = createInitialState(lvl, PHYSICS_TUNING);
  replayFrames = expandReplay(lvl.goldenReplay);
  replayCursor = 0;
  replayActive = true;
  clearTransientInputs(false);
  renderer.resetEffects();
  renderNow();
}

function togglePause(): void {
  if (state.status === "playing") {
    state.status = "paused";
  } else if (state.status === "paused") {
    state.status = "playing";
  }
  renderNow();
}

function updateLevelButtons(): void {
  const activeId = currentLevelIndex + 1;
  for (const btn of levelButtons) {
    const isActive = Number(btn.dataset.level) === activeId;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
  }
}

function syncHud(): void {
  const lvl = getLevel(currentLevelIndex);
  hudLevelSub.textContent = `${lvl.code} · ${lvl.name}`;
  const isSolar = state.phase === "solar";
  hudPhasePill.classList.toggle("phase-solar", isSolar);
  hudPhasePill.classList.toggle("phase-lunar", !isSolar);
  hudPhaseText.textContent = isSolar ? "SOLAR" : "LUNAR";
  hudShards.textContent = `${state.shardsCollected}/${state.shards.length}`;
  hudDeaths.textContent = String(state.deaths);
  hudTime.textContent = formatTicks(state.tick, PHYSICS_TUNING.simulation.fixedHz);
  btnPause.innerHTML =
    state.status === "paused"
      ? 'Resume<span class="kbd-hint"> (P)</span>'
      : 'Pause<span class="kbd-hint"> (P)</span>';
  btnReplay.textContent = replayActive ? "Stop Replay" : "Replay Demo";
  btnMute.textContent = synth.isMuted() ? "Audio: OFF" : "Audio: ON";

  const isCleared = state.status === "cleared";
  clearCtaBar.hidden = !isCleared;
  if (isCleared) {
    const isFinal = currentLevelIndex >= LEVELS_PACK.levels.length - 1;
    btnClearNext.textContent = isFinal ? "Play Again from L1 (N)" : "Next Level (N)";
  }
}

function cancelReplayOnManualAction(): void {
  if (replayActive) {
    replayActive = false;
    replayFrames = [];
    replayCursor = 0;
  }
}

window.addEventListener("keydown", (e) => {
  const code = e.code;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code)) {
    e.preventDefault();
  }
  if (code === "ArrowLeft" || code === "KeyA") {
    cancelReplayOnManualAction();
    manualInput.left = true;
  } else if (code === "ArrowRight" || code === "KeyD") {
    cancelReplayOnManualAction();
    manualInput.right = true;
  } else if (code === "ArrowUp" || code === "KeyW" || code === "Space") {
    cancelReplayOnManualAction();
    manualInput.jump = true;
    if (!e.repeat) jumpQueued = true;
  } else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyJ" || code === "KeyK" || code === "KeyX") {
    if (!e.repeat) {
      cancelReplayOnManualAction();
      manualInput.phaseToggle = true;
      phaseQueued = true;
    }
  } else if (code === "KeyP" && !e.repeat) {
    togglePause();
  } else if (code === "KeyR" && !e.repeat) {
    loadLevel(currentLevelIndex);
  } else if (code === "KeyN" && !e.repeat && state.status === "cleared") {
    loadLevel((currentLevelIndex + 1) % LEVELS_PACK.levels.length);
  } else if (code === "Digit1") {
    loadLevel(0);
  } else if (code === "Digit2") {
    loadLevel(1);
  } else if (code === "Digit3") {
    loadLevel(2);
  }
});

window.addEventListener("keyup", (e) => {
  const code = e.code;
  if (code === "ArrowLeft" || code === "KeyA") manualInput.left = false;
  else if (code === "ArrowRight" || code === "KeyD") manualInput.right = false;
  else if (code === "ArrowUp" || code === "KeyW" || code === "Space") manualInput.jump = false;
  else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyJ" || code === "KeyK" || code === "KeyX") {
    manualInput.phaseToggle = false;
  }
});

window.addEventListener("blur", () => {
  clearTransientInputs(false);
});

for (const btn of levelButtons) {
  btn.addEventListener("click", () => {
    const lvlNum = Number(btn.dataset.level) || 1;
    btn.blur();
    loadLevel(lvlNum - 1);
  });
}

btnReplay.addEventListener("click", () => {
  btnReplay.blur();
  if (replayActive) {
    cancelReplayOnManualAction();
    renderNow();
  } else {
    startGoldenReplay();
  }
});
btnPause.addEventListener("click", () => {
  btnPause.blur();
  togglePause();
});
btnRestart.addEventListener("click", () => {
  btnRestart.blur();
  loadLevel(currentLevelIndex);
});
btnMute.addEventListener("click", () => {
  btnMute.blur();
  synth.toggleMute();
  syncHud();
});
btnClearNext.addEventListener("click", () => {
  btnClearNext.blur();
  loadLevel((currentLevelIndex + 1) % LEVELS_PACK.levels.length);
});
btnClearReplay.addEventListener("click", () => {
  btnClearReplay.blur();
  loadLevel(currentLevelIndex);
});

function bindHoldTouch(id: string, key: "left" | "right" | "jump"): void {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (e: Event) => {
    e.preventDefault();
    cancelReplayOnManualAction();
    manualInput[key] = true;
    if (key === "jump") jumpQueued = true;
    el.classList.add("pressed");
  };
  const up = (e: Event) => {
    e.preventDefault();
    manualInput[key] = false;
    el.classList.remove("pressed");
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("pointerleave", up);
}

bindHoldTouch("touch-left", "left");
bindHoldTouch("touch-right", "right");
bindHoldTouch("touch-jump", "jump");

const touchPhase = document.getElementById("touch-phase");
if (touchPhase) {
  touchPhase.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    cancelReplayOnManualAction();
    phaseQueued = true;
    touchPhase.classList.add("pressed");
  });
  touchPhase.addEventListener("pointerup", () => touchPhase.classList.remove("pressed"));
  touchPhase.addEventListener("pointercancel", () => touchPhase.classList.remove("pressed"));
}

function tickOnce(): void {
  if (state.status !== "playing") return;
  let frameInput: InputFrame;
  if (replayActive) {
    if (replayCursor < replayFrames.length) {
      frameInput = replayFrames[replayCursor++];
    } else {
      frameInput = EMPTY_INPUT;
      replayActive = false;
    }
  } else {
    frameInput = {
      left: manualInput.left,
      right: manualInput.right,
      jump: manualInput.jump || jumpQueued,
      phaseToggle: manualInput.phaseToggle || phaseQueued,
    };
    phaseQueued = false;
    jumpQueued = false;
  }

  const updated = stepSimulation(state, frameInput, PHYSICS_TUNING);
  renderer.onStep(updated);
  synth.playEvents(updated.lastEvents);
  if (updated.status === "cleared") {
    replayActive = false;
  }
}

let lastTimeMs = performance.now();
let accumulatorSec = 0;

function loop(nowMs: number): void {
  const rawDeltaSec = Math.max(0, (nowMs - lastTimeMs) / 1000);
  lastTimeMs = nowMs;
  const clampedDelta = Math.min(rawDeltaSec, PHYSICS_TUNING.simulation.maxFrameDeltaSec);
  accumulatorSec += clampedDelta;

  const fixedDt = PHYSICS_TUNING.simulation.dt;
  let steps = 0;
  while (accumulatorSec >= fixedDt && steps < 6) {
    tickOnce();
    accumulatorSec -= fixedDt;
    steps++;
  }

  renderNow();
  requestAnimationFrame(loop);
}

declare global {
  interface Window {
    __CHRONOVAULT__?: {
      getSnapshot: () => {
        levelId: number;
        status: string;
        phase: string;
        tick: number;
        deaths: number;
        shardsCollected: number;
        totalShards: number;
        phaseToggles: number;
        replayActive: boolean;
        muted: boolean;
        spawnX: number;
        spawnY: number;
        signature: string;
        player: { x: number; y: number; vx: number; vy: number; onGround: boolean; wallDir: number };
      };
      loadLevel: (index: number) => void;
      startGoldenReplay: () => void;
      stepTicks: (n: number) => void;
    };
  }
}

window.__CHRONOVAULT__ = {
  getSnapshot: () => ({
    levelId: state.levelId,
    status: state.status,
    phase: state.phase,
    tick: state.tick,
    deaths: state.deaths,
    shardsCollected: state.shardsCollected,
    totalShards: state.shards.length,
    phaseToggles: state.phaseToggles,
    replayActive,
    muted: synth.isMuted(),
    spawnX: state.spawnX,
    spawnY: state.spawnY,
    signature: computeStateSignature(state),
    player: {
      x: state.player.x,
      y: state.player.y,
      vx: state.player.vx,
      vy: state.player.vy,
      onGround: state.player.onGround,
      wallDir: state.player.wallDir,
    },
  }),
  loadLevel,
  startGoldenReplay,
  stepTicks: (n: number) => {
    const count = Math.max(0, Math.min(2000, Math.floor(n)));
    for (let i = 0; i < count; i++) tickOnce();
    renderNow();
  },
};

loadLevel(0);
requestAnimationFrame(loop);
