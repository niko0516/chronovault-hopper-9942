import tuningRaw from "../../../02_inputs/physics_tuning.json";
import levelsRaw from "../../../02_inputs/levels_9942.json";
import type { LevelsPack, PhysicsTuning } from "./types.ts";

export const PHYSICS_TUNING: PhysicsTuning = tuningRaw as PhysicsTuning;
export const LEVELS_PACK: LevelsPack = levelsRaw as LevelsPack;
