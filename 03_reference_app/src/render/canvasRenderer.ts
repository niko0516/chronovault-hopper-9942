import { createMulberry32 } from "../engine/prng.ts";
import { formatTicks } from "../engine/physics.ts";
import type { PhysicsTuning, SimState } from "../engine/types.ts";

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinkleOffset: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface TrailGhost {
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
  color: string;
}

export class CanvasRenderer {
  private readonly stars: Star[] = [];
  private readonly particles: Particle[] = [];
  private readonly trails: TrailGhost[] = [];
  private readonly prng: () => number;
  private pulseFlash = 0;
  private squashX = 1;
  private squashY = 1;

  constructor(private readonly tuning: PhysicsTuning) {
    this.prng = createMulberry32(tuning.seed);
    const W = tuning.grid.canvasWidth;
    const H = tuning.grid.canvasHeight;
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        x: this.prng() * W,
        y: this.prng() * H,
        r: 0.9 + this.prng() * 1.9,
        alpha: 0.22 + this.prng() * 0.55,
        twinkleOffset: this.prng() * Math.PI * 2,
      });
    }
  }

  public resetEffects(): void {
    this.particles.length = 0;
    this.trails.length = 0;
    this.pulseFlash = 0;
    this.squashX = 1;
    this.squashY = 1;
  }

  public onStep(state: SimState): void {
    const p = state.player;
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2;
    const phaseColor = state.phase === "solar" ? this.tuning.phase.solarColor : this.tuning.phase.lunarColor;

    // Smooth squash/stretch recovery
    this.squashX += (1 - this.squashX) * 0.24;
    this.squashY += (1 - this.squashY) * 0.24;
    if (this.pulseFlash > 0) this.pulseFlash = Math.max(0, this.pulseFlash - 0.08);

    // Emit event-driven particles
    for (const ev of state.lastEvents) {
      if (ev === "jump" || ev === "wall_jump") {
        this.squashX = 0.78;
        this.squashY = 1.26;
        this.spawnBurst(cx, p.y + p.h, 8, ev === "wall_jump" ? "#C4B5FD" : phaseColor, 1.8);
      } else if (ev === "land") {
        this.squashX = 1.24;
        this.squashY = 0.78;
        this.spawnBurst(cx, p.y + p.h, 6, "#94A3B8", 1.2);
      } else if (ev === "phase_solar" || ev === "phase_lunar") {
        this.pulseFlash = 1;
        this.spawnBurst(cx, cy, 14, phaseColor, 2.5);
      } else if (ev === "shard") {
        this.spawnBurst(cx, cy, 12, "#38BDF8", 2.3);
      } else if (ev === "death_hazard" || ev === "death_crush" || ev === "death_fall") {
        this.spawnBurst(cx, cy, 18, "#FB7185", 2.8);
      } else if (ev === "clear") {
        this.spawnBurst(cx, cy, 24, "#34D399", 3.0);
      }
    }

    // Wall-slide friction sparks
    if (p.wallSliding && state.tick % 3 === 0) {
      const wx = p.wallDir < 0 ? p.x : p.x + p.w;
      this.particles.push({
        x: wx,
        y: p.y + 8 + this.prng() * 14,
        vx: -p.wallDir * (0.6 + this.prng() * 1.1),
        vy: -0.6 - this.prng() * 1.2,
        life: 16,
        maxLife: 16,
        size: 2.5,
        color: "#E2E8F0",
      });
    }

    // Motion afterimage trail when moving briskly
    if (state.tick % 2 === 0 && (Math.abs(p.vx) > 150 || Math.abs(p.vy) > 220)) {
      this.trails.push({
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        alpha: 0.34,
        color: phaseColor,
      });
      if (this.trails.length > 7) this.trails.shift();
    }

    for (let i = this.trails.length - 1; i >= 0; i--) {
      this.trails[i].alpha -= 0.055;
      if (this.trails[i].alpha <= 0) this.trails.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.06;
      pt.life -= 1;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const ang = this.prng() * Math.PI * 2;
      const spd = (0.35 + this.prng() * 0.9) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 18 + Math.floor(this.prng() * 14),
        maxLife: 32,
        size: 2 + this.prng() * 2.5,
        color,
      });
    }
    if (this.particles.length > 140) {
      this.particles.splice(0, this.particles.length - 140);
    }
  }

  private drawGear(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    teeth: number,
    angle: number,
    strokeColor: string
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2;
      const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
      const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
      const a3 = ((i + 0.85) / teeth) * Math.PI * 2;
      const rIn = radius * 0.86;
      const rOut = radius;
      if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      else ctx.lineTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
      ctx.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
      ctx.lineTo(Math.cos(a2) * rOut, Math.sin(a2) * rOut);
      ctx.lineTo(Math.cos(a3) * rIn, Math.sin(a3) * rIn);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  public render(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    replayActive: boolean,
    replayProgress = 0
  ): void {
    const W = this.tuning.grid.canvasWidth;
    const H = this.tuning.grid.canvasHeight;
    const ts = state.tileSize;
    const isSolar = state.phase === "solar";
    const tSec = state.tick / this.tuning.simulation.fixedHz;

    // 1. Deep Atmospheric Dual-Phase Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (isSolar) {
      bgGrad.addColorStop(0, "#120D08");
      bgGrad.addColorStop(0.55, "#0D111C");
      bgGrad.addColorStop(1, "#070B14");
    } else {
      bgGrad.addColorStop(0, "#061522");
      bgGrad.addColorStop(0.55, "#0A1221");
      bgGrad.addColorStop(1, "#050A14");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle parallax ambient radial aura
    const aura = ctx.createRadialGradient(
      W * 0.52 - state.player.x * 0.05,
      H * 0.45,
      20,
      W * 0.52,
      H * 0.45,
      360
    );
    aura.addColorStop(0, isSolar ? "rgba(245, 158, 11, 0.11)" : "rgba(6, 182, 212, 0.12)");
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, W, H);

    // 2. Parallax Starfield & Chrono Gears
    for (const st of this.stars) {
      const tw = 0.55 + 0.45 * Math.sin(tSec * 2.1 + st.twinkleOffset);
      ctx.fillStyle = `rgba(226, 232, 240, ${(st.alpha * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const gearStroke = isSolar ? "rgba(245, 158, 11, 0.13)" : "rgba(6, 182, 212, 0.14)";
    this.drawGear(ctx, W * 0.5, H * 0.48, 155, 16, tSec * 0.14, gearStroke);
    this.drawGear(ctx, W * 0.5 + 160, H * 0.48 - 95, 78, 10, -tSec * 0.28, gearStroke);
    this.drawGear(ctx, W * 0.2, H * 0.32, 64, 10, -tSec * 0.22, gearStroke);

    // Subtle architectural grid guide
    ctx.strokeStyle = "rgba(148, 163, 184, 0.045)";
    ctx.lineWidth = 1;
    for (let x = ts; x < W; x += ts) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = ts; y < H; y += ts) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // 3. Render Level Tiles
    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c < state.cols; c++) {
        const ch = state.grid[r][c];
        if (ch === "." || ch === "P" || ch === "C") continue;
        const x = c * ts;
        const y = r * ts;

        if (ch === "#") {
          ctx.fillStyle = "#1E293B";
          ctx.fillRect(x, y, ts, ts);
          ctx.fillStyle = "#273549";
          ctx.fillRect(x + 2, y + 2, ts - 4, 6);
          ctx.strokeStyle = "#475569";
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x + 0.6, y + 0.6, ts - 1.2, ts - 1.2);
          // Carved inner architectural bevel
          ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
          ctx.strokeRect(x + 6, y + 6, ts - 12, ts - 12);
        } else if (ch === "S" || ch === "L") {
          const isBlockSolar = ch === "S";
          const solidNow = (isBlockSolar && isSolar) || (!isBlockSolar && !isSolar);
          const strokeHex = isBlockSolar ? "#F59E0B" : "#06B6D4";
          const fillSolid = isBlockSolar ? "rgba(245, 158, 11, 0.34)" : "rgba(6, 182, 212, 0.34)";
          const fillGhost = isBlockSolar ? "rgba(245, 158, 11, 0.06)" : "rgba(6, 182, 212, 0.06)";

          ctx.save();
          if (solidNow) {
            ctx.fillStyle = fillSolid;
            ctx.fillRect(x + 1, y + 1, ts - 2, ts - 2);
            ctx.strokeStyle = strokeHex;
            ctx.lineWidth = 2.2;
            ctx.strokeRect(x + 1.5, y + 1.5, ts - 3, ts - 3);
            // Bright top energy edge + phase glyph
            ctx.fillStyle = isBlockSolar ? "#FDE68A" : "#A5F3FC";
            ctx.fillRect(x + 4, y + 4, ts - 8, 4);
            ctx.beginPath();
            if (isBlockSolar) {
              ctx.arc(x + ts / 2, y + ts / 2 + 2, 5.5, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.arc(x + ts / 2, y + ts / 2 + 2, 6, 0.3, Math.PI * 1.7);
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          } else {
            ctx.fillStyle = fillGhost;
            ctx.fillRect(x + 2, y + 2, ts - 4, ts - 4);
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = isBlockSolar ? "rgba(245, 158, 11, 0.48)" : "rgba(6, 182, 212, 0.52)";
            ctx.lineWidth = 1.6;
            ctx.strokeRect(x + 2, y + 2, ts - 4, ts - 4);
          }
          ctx.restore();
        } else if (ch === "^") {
          // Metallic Twin-Blade Spikes
          ctx.fillStyle = "#F43F5E";
          ctx.strokeStyle = "#FDA4AF";
          ctx.lineWidth = 1.2;
          for (let k = 0; k < 2; k++) {
            const bx = x + 4 + k * 16;
            ctx.beginPath();
            ctx.moveTo(bx, y + ts);
            ctx.lineTo(bx + 8, y + ts - 20);
            ctx.lineTo(bx + 16, y + ts);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        } else if (ch === "A" || ch === "B") {
          const isLaserSolar = ch === "A";
          const active = (isLaserSolar && isSolar) || (!isLaserSolar && !isSolar);
          const col = isLaserSolar ? "#F59E0B" : "#06B6D4";
          const core = isLaserSolar ? "#FEF3C7" : "#CFFAFE";
          ctx.save();
          if (active) {
            const pulse = 0.78 + 0.22 * Math.sin(tSec * 18 + r);
            ctx.fillStyle = isLaserSolar
              ? `rgba(245, 158, 11, ${(0.28 * pulse).toFixed(3)})`
              : `rgba(6, 182, 212, ${(0.28 * pulse).toFixed(3)})`;
            ctx.fillRect(x + 11, y, ts - 22, ts);
            ctx.fillStyle = col;
            ctx.fillRect(x + 16, y, 8, ts);
            ctx.fillStyle = core;
            ctx.fillRect(x + 18.5, y, 3, ts);
          } else {
            ctx.setLineDash([4, 6]);
            ctx.strokeStyle = isLaserSolar ? "rgba(245, 158, 11, 0.36)" : "rgba(6, 182, 212, 0.36)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + ts / 2, y);
            ctx.lineTo(x + ts / 2, y + ts);
            ctx.stroke();
          }
          // Emitter caps
          ctx.setLineDash([]);
          ctx.fillStyle = "#334155";
          ctx.fillRect(x + 13, y, 14, 4);
          ctx.fillRect(x + 13, y + ts - 4, 14, 4);
          ctx.restore();
        } else if (ch === "G") {
          // Animated Emerald Star-Gate Goal
          const gx = x + ts / 2;
          const gy = y + ts / 2;
          ctx.save();
          ctx.translate(gx, gy);
          ctx.fillStyle = "rgba(16, 185, 129, 0.22)";
          ctx.beginPath();
          ctx.arc(0, 0, 18 + Math.sin(tSec * 5) * 2, 0, Math.PI * 2);
          ctx.fill();

          ctx.rotate(tSec * 1.4);
          ctx.strokeStyle = "#34D399";
          ctx.lineWidth = 2.6;
          ctx.setLineDash([8, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.stroke();

          ctx.rotate(-tSec * 2.6);
          ctx.setLineDash([]);
          ctx.strokeStyle = "#A7F3D0";
          ctx.lineWidth = 1.8;
          ctx.strokeRect(-7, -7, 14, 14);
          ctx.restore();
        }
      }
    }

    // 4. Collectible Chrono Shards
    for (const s of state.shards) {
      if (s.collected) continue;
      const bob = Math.sin(tSec * 4.5 + s.id * 1.7) * 3.5;
      ctx.save();
      ctx.translate(s.x, s.y + bob);
      ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#38BDF8";
      ctx.strokeStyle = "#E0F2FE";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 11);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 5. Afterimage Trails
    for (const tr of this.trails) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, tr.alpha);
      ctx.fillStyle = tr.color;
      ctx.fillRect(tr.x + 2, tr.y + 2, tr.w - 4, tr.h - 4);
      ctx.restore();
    }

    // 6. Player Sprite (Squash/Stretch + Phase Core + Directional Visor)
    const p = state.player;
    const drawW = p.w * this.squashX;
    const drawH = p.h * this.squashY;
    const drawX = p.x + (p.w - drawW) / 2;
    const drawY = p.y + (p.h - drawH);
    const pAccent = isSolar ? "#F59E0B" : "#06B6D4";

    ctx.save();
    // Phase aura behind player
    ctx.fillStyle = isSolar ? "rgba(245, 158, 11, 0.25)" : "rgba(6, 182, 212, 0.25)";
    ctx.beginPath();
    ctx.ellipse(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.82, p.h * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = "#F8FAFC";
    ctx.strokeStyle = pAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(drawX, drawY, drawW, drawH, 6);
    ctx.fill();
    ctx.stroke();

    // Visor & expressive eyes facing direction
    const visorX = p.facing > 0 ? drawX + drawW * 0.36 : drawX + drawW * 0.14;
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.roundRect(visorX, drawY + 7, drawW * 0.5, 9, 3);
    ctx.fill();
    ctx.fillStyle = isSolar ? "#FBBF24" : "#22D3EE";
    ctx.fillRect(visorX + 2.5, drawY + 9.5, 4, 4);
    ctx.fillRect(visorX + drawW * 0.5 - 6.5, drawY + 9.5, 4, 4);

    // Core belt stripe
    ctx.fillStyle = pAccent;
    ctx.fillRect(drawX + 4, drawY + drawH - 11, drawW - 8, 4);
    ctx.restore();

    // 7. Particles
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }

    // 8. Phase-flip Subtle Vignette Pulse
    if (this.pulseFlash > 0) {
      ctx.save();
      ctx.strokeStyle = isSolar
        ? `rgba(245, 158, 11, ${(this.pulseFlash * 0.45).toFixed(3)})`
        : `rgba(6, 182, 212, ${(this.pulseFlash * 0.45).toFixed(3)})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      ctx.restore();
    }

    // 9. Replay Active Banner
    if (replayActive && state.status === "playing") {
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(W - 248, 12, 234, 34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#7DD3FC";
      ctx.font = "700 12px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`DETERMINISTIC REPLAY ${Math.round(replayProgress * 100)}%`, W - 234, 33);
      ctx.restore();
    }

    // 10. Pause / Level Cleared Overlay
    if (state.status === "paused" || state.status === "cleared") {
      ctx.save();
      ctx.fillStyle = "rgba(5, 9, 18, 0.74)";
      ctx.fillRect(0, 0, W, H);

      const boxW = 468;
      const boxH = 220;
      const bx = (W - boxW) / 2;
      const by = (H - boxH) / 2 - 6;
      ctx.fillStyle = "#0F172A";
      ctx.strokeStyle = state.status === "cleared" ? "#34D399" : "#F59E0B";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 14);
      ctx.fill();
      ctx.stroke();

      const isFinalStage = state.levelId >= 3;
      ctx.textAlign = "center";
      ctx.fillStyle = state.status === "cleared" ? "#6EE7B7" : "#FDE68A";
      ctx.font = "700 25px system-ui, -apple-system, sans-serif";
      const heading =
        state.status === "cleared"
          ? isFinalStage
            ? "ALL 3 VAULTS CLEARED"
            : `LEVEL ${state.levelId} CLEARED`
          : "SIMULATION PAUSED";
      ctx.fillText(heading, W / 2, by + 50);

      ctx.fillStyle = "#E2E8F0";
      ctx.font = "600 14px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(
        `TIME ${formatTicks(state.tick)}  |  SHARDS ${state.shardsCollected}/${state.shards.length}  |  DEATHS ${state.deaths}`,
        W / 2,
        by + 90
      );

      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 13px system-ui, -apple-system, sans-serif";
      const subtitle =
        state.status === "cleared"
          ? isFinalStage
            ? "Chrono Citadel conquered! Use buttons below, N (L1), or R (Replay)."
            : "Use buttons below, press N for Next Level, or R to replay."
          : "Press P or Pause button to resume";
      ctx.fillText(subtitle, W / 2, by + 124);
      ctx.restore();
    }
  }
}
