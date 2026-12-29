import type { InputFrame, LevelDefinition, PhysicsTuning, ReplaySegment, SimState } from "./types.ts";
import { createInitialState, EMPTY_INPUT, stepSimulation } from "./physics.ts";

export function expandReplay(segments: ReplaySegment[]): InputFrame[] {
  const frames: InputFrame[] = [];
  for (const seg of segments) {
    const count = Math.max(0, Math.floor(seg.ticks));
    for (let i = 0; i < count; i++) {
      frames.push({
        left: Boolean(seg.left),
        right: Boolean(seg.right),
        jump: Boolean(seg.jump),
        phaseToggle: Boolean(seg.phaseToggle),
      });
    }
  }
  return frames;
}

export interface ReplayRunSummary {
  cleared: boolean;
  ticksUsed: number;
  totalReplayFrames: number;
  deaths: number;
  shardsCollected: number;
  totalShards: number;
  phaseToggles: number;
  finalState: SimState;
}

export function runDeterministicReplay(
  level: LevelDefinition,
  tuning: PhysicsTuning,
  segments: ReplaySegment[] = level.goldenReplay
): ReplayRunSummary {
  const frames = expandReplay(segments);
  const state = createInitialState(level, tuning);

  for (let i = 0; i < frames.length; i++) {
    stepSimulation(state, frames[i], tuning);
    if (state.status === "cleared") {
      return {
        cleared: true,
        ticksUsed: state.tick,
        totalReplayFrames: frames.length,
        deaths: state.deaths,
        shardsCollected: state.shardsCollected,
        totalShards: state.shards.length,
        phaseToggles: state.phaseToggles,
        finalState: state,
      };
    }
  }

  // Final settle frame if needed
  stepSimulation(state, EMPTY_INPUT, tuning);
  return {
    cleared: state.status === "cleared",
    ticksUsed: state.tick,
    totalReplayFrames: frames.length,
    deaths: state.deaths,
    shardsCollected: state.shardsCollected,
    totalShards: state.shards.length,
    phaseToggles: state.phaseToggles,
    finalState: state,
  };
}
