export type Phase = "solar" | "lunar";

export type GameStatus = "playing" | "paused" | "cleared";

export type SimEventType =
  | "jump"
  | "wall_jump"
  | "land"
  | "phase_solar"
  | "phase_lunar"
  | "shard"
  | "death_hazard"
  | "death_crush"
  | "death_fall"
  | "clear";

export interface InputFrame {
  left: boolean;
  right: boolean;
  jump: boolean;
  phaseToggle: boolean;
}

export interface ReplaySegment {
  ticks: number;
  left?: boolean;
  right?: boolean;
  jump?: boolean;
  phaseToggle?: boolean;
}

export interface PhysicsTuning {
  orderId: number;
  seed: number;
  grid: {
    tileSize: number;
    cols: number;
    rows: number;
    canvasWidth: number;
    canvasHeight: number;
  };
  player: {
    width: number;
    height: number;
  };
  simulation: {
    fixedHz: number;
    dt: number;
    maxFrameDeltaSec: number;
  };
  movement: {
    maxRunSpeed: number;
    groundAccel: number;
    groundDecel: number;
    airAccel: number;
    airDecel: number;
  };
  jumping: {
    gravity: number;
    jumpVelocity: number;
    jumpCutMultiplier: number;
    maxFallSpeed: number;
    coyoteTicks: number;
    coyoteMs: number;
    jumpBufferTicks: number;
    jumpBufferMs: number;
  };
  wall: {
    wallSlideMaxSpeed: number;
    wallJumpVx: number;
    wallJumpVy: number;
    wallJumpLockTicks: number;
  };
  phase: {
    modes: Phase[];
    phaseCooldownTicks: number;
    solarColor: string;
    lunarColor: string;
  };
}

export interface LevelDefinition {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  initialPhase: Phase;
  parTicks: number;
  grid: string[];
  goldenReplay: ReplaySegment[];
}

export interface LevelsPack {
  orderId: number;
  seed: number;
  tileLegend: Record<string, string>;
  levels: LevelDefinition[];
}

export interface ShardEntity {
  id: number;
  col: number;
  row: number;
  x: number;
  y: number;
  collected: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  onGround: boolean;
  wallDir: -1 | 0 | 1;
  wallSliding: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  jumpCutApplied: boolean;
  wallJumpLock: number;
}

export interface SimState {
  levelId: number;
  levelCode: string;
  levelName: string;
  cols: number;
  rows: number;
  tileSize: number;
  grid: string[];
  initialPhase: Phase;
  phase: Phase;
  phaseCooldown: number;
  spawnX: number;
  spawnY: number;
  goalRect: Rect;
  shards: ShardEntity[];
  shardsCollected: number;
  player: PlayerState;
  status: GameStatus;
  tick: number;
  deaths: number;
  lastDeathReason: "none" | "hazard" | "crush" | "fall";
  phaseToggles: number;
  prevInput: InputFrame;
  lastEvents: SimEventType[];
}
