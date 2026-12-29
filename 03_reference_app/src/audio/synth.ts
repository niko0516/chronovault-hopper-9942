import type { SimEventType } from "../engine/types.ts";

export class ProceduralSynth {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Graceful fallback in restricted/headless environments
    }
  }

  public playEvents(events: SimEventType[]): void {
    if (this.muted || events.length === 0) return;
    for (const ev of events) {
      switch (ev) {
        case "jump":
          this.tone(240, 490, 0.11, "triangle", 0.09);
          break;
        case "wall_jump":
          this.tone(310, 660, 0.12, "square", 0.06);
          break;
        case "land":
          this.tone(130, 72, 0.06, "sine", 0.05);
          break;
        case "phase_solar":
          this.tone(380, 570, 0.13, "sawtooth", 0.055);
          this.tone(570, 760, 0.11, "triangle", 0.05, 0.04);
          break;
        case "phase_lunar":
          this.tone(620, 340, 0.14, "sine", 0.075);
          this.tone(440, 290, 0.12, "triangle", 0.05, 0.04);
          break;
        case "shard":
          this.tone(660, 990, 0.12, "sine", 0.08);
          this.tone(990, 1320, 0.14, "triangle", 0.06, 0.06);
          break;
        case "death_hazard":
        case "death_crush":
        case "death_fall":
          this.tone(200, 65, 0.22, "sawtooth", 0.09);
          break;
        case "clear":
          this.tone(523.25, 523.25, 0.14, "triangle", 0.08, 0.0);
          this.tone(659.25, 659.25, 0.14, "triangle", 0.08, 0.09);
          this.tone(783.99, 783.99, 0.16, "triangle", 0.08, 0.18);
          this.tone(1046.5, 1046.5, 0.28, "sine", 0.09, 0.27);
          break;
      }
    }
  }
}
