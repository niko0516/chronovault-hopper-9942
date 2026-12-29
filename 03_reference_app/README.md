# ChronoVault Hopper — Reference App (`03_reference_app`)

Offline-runnable **TypeScript 5 + Vite 5 + Canvas2D + WebAudio** dual-phase precision platformer for ClawHunt Order `#9942`.

## Quick Start (Clean Offline Environment)
```bash
npm ci
npx tsc --noEmit
npm run build
npm test
npm run preview
```

## Architecture
- `src/engine/types.ts` — Strongly typed simulation, level, replay, and physics contracts.
- `src/engine/physics.ts` — Pure DOM-free fixed-timestep (`60Hz`, `dt=1/60s`) AABB swept collision engine implementing Coyote Time (`6 ticks / 100ms`), Jump Buffer (`7 ticks / ~120ms`), Variable Jump Height (`0.50` cut), Wall Slide (`<= 135 px/s`), Wall Jump (`±290 px/s`), Solar/Lunar Phase Toggling, Phase Laser Hazards, and Phase Crush Safety Respawn.
- `src/engine/replay.ts` — Deterministic segment expander and headless replay runner shared identically between Node unit tests and browser `Replay Demo` playback.
- `src/engine/prng.ts` — Seeded Mulberry32 PRNG (`seed=9942`) for reproducible starfield/particle visuals.
- `src/audio/synth.ts` — Zero-asset WebAudio procedural sound synthesizer with graceful headless fallback.
- `src/render/canvasRenderer.ts` — High-contrast dual-phase Canvas2D renderer (`#F59E0B` Solar Amber vs `#06B6D4` Lunar Cyan), parallax gears, squash/stretch animation, afterimages, and clear/pause overlays.
- `src/main.ts` — Accumulator game loop, keyboard & mobile pointer touch controls, HUD binding, and inspection snapshot hook.
