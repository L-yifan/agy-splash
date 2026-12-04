import type { ResolvedSplashConfig } from '../shared/types';

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export class SplashAudioPlayer {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private customAudio: HTMLAudioElement | null = null;
  private fadeTimer: number | null = null;
  private active = false;

  public start(config: ResolvedSplashConfig, durationMs: number): void {
    this.stop();

    if (config.audioMode === 'mute') {
      return;
    }

    this.active = true;

    if (config.audioMode === 'custom' && config.customAudioDataUri) {
      this.playCustomAudio(config.customAudioDataUri, durationMs);
      return;
    }

    if (config.audioMode === 'chime') {
      this.playSynthesizedChime(durationMs);
    }
  }

  public fadeOut(fadeMs = 220): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    const sec = Math.max(0.05, fadeMs / 1000);

    if (this.audioCtx && this.masterGain) {
      try {
        const now = this.audioCtx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(
          Math.max(0.0001, this.masterGain.gain.value),
          now
        );
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + sec);
        const ctxToClose = this.audioCtx;
        this.audioCtx = null;
        this.masterGain = null;
        window.setTimeout(() => {
          ctxToClose.close().catch(() => {});
        }, fadeMs + 60);
      } catch {
        this.stop();
      }
    }

    if (this.customAudio) {
      const audio = this.customAudio;
      this.customAudio = null;
      const startVol = audio.volume;
      const steps = 10;
      const stepMs = Math.max(15, fadeMs / steps);
      let currentStep = 0;
      const timer = window.setInterval(() => {
        currentStep += 1;
        const ratio = Math.max(0, 1 - currentStep / steps);
        try {
          audio.volume = startVol * ratio;
        } catch {
          // ignore
        }
        if (currentStep >= steps) {
          window.clearInterval(timer);
          try {
            audio.pause();
            audio.src = '';
          } catch {
            // ignore
          }
        }
      }, stepMs);
    }
  }

  public stop(): void {
    this.active = false;

    if (this.fadeTimer !== null) {
      window.clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      this.masterGain = null;
      ctx.close().catch(() => {});
    }

    if (this.customAudio) {
      const audio = this.customAudio;
      this.customAudio = null;
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.src = '';
      } catch {
        // ignore
      }
    }
  }

  private playCustomAudio(dataUri: string, durationMs: number): void {
    try {
      const audio = new Audio(dataUri);
      audio.volume = 0.85;
      audio.preload = 'auto';
      this.customAudio = audio;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay may be blocked in preview iframe until user gesture
        });
      }

      const fadeStartMs = Math.max(200, durationMs - 360);
      this.fadeTimer = window.setTimeout(() => {
        this.fadeOut(320);
      }, fadeStartMs);
    } catch {
      // Gracefully ignore playback issues
    }
  }

  private playSynthesizedChime(durationMs: number): void {
    try {
      const AudioCtor =
        window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!AudioCtor) {
        return;
      }

      const ctx = new AudioCtor();
      this.audioCtx = ctx;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 0.12);
      master.connect(ctx.destination);
      this.masterGain = master;

      const t0 = ctx.currentTime + 0.04;
      const totalSec = durationMs / 1000;
      const sparkleSec = totalSec * 0.53;
      const rippleSec = totalSec * 0.78;

      // Stage 1: Warm atmospheric crystalline pad (C5, G5, D6)
      const padFreqs = [523.25, 783.99, 1174.66];
      padFreqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        // Very subtle ethereal pitch lift
        osc.frequency.exponentialRampToValueAtTime(freq * 1.003, t0 + sparkleSec);

        const peak = idx === 0 ? 0.11 : idx === 1 ? 0.065 : 0.035;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.45);
        gain.gain.exponentialRampToValueAtTime(peak * 0.45, t0 + sparkleSec);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + totalSec * 0.92);

        osc.connect(gain);
        gain.connect(master);
        osc.start(t0);
        osc.stop(t0 + totalSec * 0.95);
      });

      // Stage 2: Gemini Sparkle crystalline arpeggio (E6 -> G6 -> B6 -> D7)
      const sparkleNotes = [1318.51, 1567.98, 1975.53, 2349.32];
      sparkleNotes.forEach((freq, idx) => {
        const noteStart = t0 + sparkleSec + idx * 0.075;
        const noteDur = Math.min(1.25, totalSec * 0.36);

        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, noteStart);

        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(freq * 2, noteStart);

        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.18, noteStart);

        const peak = 0.085 - idx * 0.01;
        gain.gain.setValueAtTime(0.0001, noteStart);
        gain.gain.linearRampToValueAtTime(peak, noteStart + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + noteDur);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(master);

        osc.start(noteStart);
        overtone.start(noteStart);
        osc.stop(noteStart + noteDur + 0.04);
        overtone.stop(noteStart + noteDur + 0.04);
      });

      // Stage 3: Soft resonant bloom chord on concentric ripple reveal
      const resolveFreqs = [523.25, 659.25, 1046.5];
      resolveFreqs.forEach((freq, idx) => {
        const start = t0 + rippleSec;
        const dur = Math.max(0.45, totalSec - rippleSec + 0.12);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        const peak = idx === 0 ? 0.07 : 0.045;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(gain);
        gain.connect(master);
        osc.start(start);
        osc.stop(start + dur + 0.04);
      });

      this.fadeTimer = window.setTimeout(() => {
        this.stop();
      }, durationMs + 450);
    } catch {
      // Web Audio blocked or unavailable
    }
  }
}
