// Procedural industrial darksynth + corrupted 8-bit SFX, all synthesized with WebAudio.

const RIFF: number[][] = [
  [0, 0, 0, -1, 0, 0, 3, -1, 0, 0, 0, -1, 5, 3, 1, -1],
  [0, 0, 0, -1, 0, 0, 3, -1, 0, 0, 0, -1, 6, 5, 3, -1],
  [0, 0, 0, -1, 0, 0, 1, -1, 0, 0, 0, -1, 1, 3, 1, 0],
  [0, 0, 0, -1, 0, 0, 3, -1, 8, 8, 6, 6, 5, 5, 3, 1],
];
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17];

function curve(k: number) {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return c;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private dist!: WaveShaperNode;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private bpm = 140;
  private last: Record<string, number> = {};
  intensity = 0.2;
  muted = false;
  musicOn = false;

  init() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    comp.connect(this.master).connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.5;
    this.musicGain.connect(comp);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(comp);
    this.dist = ctx.createWaveShaper();
    this.dist.curve = curve(40);
    this.dist.oversample = "2x";
    const dg = ctx.createGain();
    dg.gain.value = 0.55;
    this.dist.connect(dg).connect(this.musicGain);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  private ok(key: string, ms: number) {
    const now = performance.now();
    if (now - (this.last[key] || 0) < ms) return false;
    this.last[key] = now;
    return true;
  }

  // ---------- primitives ----------
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, dest: AudioNode, when = 0, steps = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (steps > 0) {
      // stepped, "bit-crushed" pitch slide
      for (let i = 1; i <= steps; i++) o.frequency.setValueAtTime(f0 + ((f1 - f0) * i) / steps, t + (dur * i) / steps);
    } else {
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, ft: BiquadFilterType, f0: number, f1: number, q: number, dest: AudioNode, when = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = ft;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  // ---------- SFX ----------
  shoot(kind: string) {
    if (!this.ctx || !this.ok("shoot" + kind, 55)) return;
    const d = this.sfxGain;
    if (kind === "pulse") this.tone("square", 900, 180, 0.07, 0.12, d, 0, 4);
    else if (kind === "scatter") {
      this.noise(0.18, 0.5, "bandpass", 3000, 300, 0.7, d);
      this.tone("sawtooth", 160, 40, 0.16, 0.35, d);
    } else if (kind === "rail") {
      this.tone("sawtooth", 2400, 90, 0.4, 0.22, d);
      this.noise(0.3, 0.3, "highpass", 6000, 800, 0.5, d);
      this.tone("sine", 70, 28, 0.35, 0.5, d);
    } else if (kind === "arc") {
      for (let i = 0; i < 5; i++) this.tone("square", 400 + Math.random() * 2500, 200, 0.03, 0.08, d, i * 0.025);
      this.noise(0.15, 0.25, "bandpass", 5000, 1500, 2, d);
    }
  }
  hit(heavy = false) {
    if (!this.ctx || !this.ok("hit", 40)) return;
    this.noise(0.07, heavy ? 0.5 : 0.3, "bandpass", 1800, 500, 1.2, this.sfxGain);
    this.tone("square", 220, 70, 0.05, 0.1, this.sfxGain, 0, 3);
  }
  ricochet() {
    if (!this.ctx || !this.ok("ric", 60)) return;
    this.tone("triangle", 3200, 1200, 0.09, 0.15, this.sfxGain, 0, 5);
    this.noise(0.05, 0.15, "highpass", 5000, 3000, 1, this.sfxGain);
  }
  crunch(big = false) {
    if (!this.ctx || !this.ok("crunch", 35)) return;
    const d = this.sfxGain;
    // bone crack: filtered noise clicks + low thump
    for (let i = 0; i < 3; i++) this.noise(0.03, 0.55, "bandpass", 1200 + Math.random() * 2500, 400, 3, d, i * 0.022);
    this.tone("sine", big ? 110 : 150, 38, big ? 0.35 : 0.16, big ? 0.9 : 0.5, d);
    this.noise(0.14, 0.25, "lowpass", 900, 120, 0.7, d, 0.03);
  }
  subDrop() {
    if (!this.ctx || !this.ok("sub", 250)) return;
    this.tone("sine", 90, 26, 0.9, 1.0, this.sfxGain);
    this.tone("sine", 55, 24, 1.1, 0.7, this.sfxGain);
    this.noise(0.35, 0.4, "lowpass", 600, 60, 0.7, this.sfxGain);
  }
  scream(kind: "stut" | "bers" | "crawl" | "boss") {
    if (!this.ctx || !this.ok("scream" + kind, kind === "boss" ? 500 : 450)) return;
    const ctx = this.ctx;
    const d = this.sfxGain;
    const base = kind === "boss" ? 55 : kind === "bers" ? 95 : kind === "crawl" ? 260 : 170;
    const dur = kind === "boss" ? 1.3 : 0.45;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const m = ctx.createOscillator();
    const mg = ctx.createGain();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = "sawtooth";
    m.type = "square";
    m.frequency.value = base * (kind === "crawl" ? 7.3 : 2.7);
    mg.gain.value = base * 3;
    m.connect(mg).connect(o.frequency);
    // glitched voice-synth: stepped random pitch
    const n = Math.floor(dur / 0.045);
    for (let i = 0; i < n; i++) o.frequency.setValueAtTime(base * (1 + Math.random() * 1.3) * (1 + i / n), t + i * 0.045);
    f.type = "bandpass";
    f.Q.value = 5;
    f.frequency.setValueAtTime(700, t);
    f.frequency.linearRampToValueAtTime(2200, t + dur * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === "boss" ? 0.55 : 0.28, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(d);
    o.start(t);
    m.start(t);
    o.stop(t + dur + 0.05);
    m.stop(t + dur + 0.05);
    if (kind === "boss") this.tone("sine", 60, 20, 1.2, 0.9, d);
  }
  screech() {
    if (!this.ctx || !this.ok("screech", 400)) return;
    const d = this.sfxGain;
    this.tone("sawtooth", 1200, 3400, 0.35, 0.16, d);
    this.tone("square", 1250, 3300, 0.35, 0.1, d);
    this.noise(0.35, 0.15, "bandpass", 2000, 6000, 8, d);
  }
  glitch() {
    if (!this.ctx || !this.ok("glitch", 70)) return;
    for (let i = 0; i < 4; i++) this.tone("square", 200 + Math.random() * 3000, 100 + Math.random() * 2000, 0.025, 0.08, this.sfxGain, i * 0.02);
  }
  blink() {
    if (!this.ctx || !this.ok("blink", 90)) return;
    this.tone("square", 1800, 300, 0.06, 0.08, this.sfxGain, 0, 3);
    this.noise(0.05, 0.12, "highpass", 4000, 2000, 1, this.sfxGain);
  }
  shatter() {
    if (!this.ctx || !this.ok("shatter", 120)) return;
    for (let i = 0; i < 6; i++) this.tone("triangle", 2000 + Math.random() * 4000, 800, 0.08, 0.15, this.sfxGain, i * 0.015);
    this.noise(0.25, 0.4, "highpass", 3000, 800, 0.8, this.sfxGain);
  }
  emp() {
    if (!this.ctx) return;
    const d = this.sfxGain;
    this.noise(0.6, 0.7, "bandpass", 200, 6000, 1.5, d);
    this.tone("sine", 160, 30, 0.7, 1.0, d);
    this.tone("sawtooth", 80, 600, 0.25, 0.25, d);
  }
  crawlerPop() {
    if (!this.ctx || !this.ok("pop", 60)) return;
    this.noise(0.3, 0.55, "lowpass", 3000, 150, 0.8, this.sfxGain);
    for (let i = 0; i < 6; i++) this.tone("square", 300 + Math.random() * 2500, 150, 0.04, 0.1, this.sfxGain, i * 0.03);
    this.tone("sine", 120, 35, 0.3, 0.7, this.sfxGain);
  }
  dash() {
    if (!this.ctx) return;
    this.noise(0.28, 0.5, "bandpass", 400, 5000, 2, this.sfxGain);
    this.tone("sawtooth", 100, 900, 0.14, 0.2, this.sfxGain);
  }
  hurt() {
    if (!this.ctx || !this.ok("hurt", 150)) return;
    this.tone("sawtooth", 400, 60, 0.35, 0.4, this.sfxGain, 0, 8);
    this.noise(0.25, 0.5, "lowpass", 2000, 100, 1, this.sfxGain);
    this.tone("sine", 80, 30, 0.4, 0.8, this.sfxGain);
  }
  pickup() {
    if (!this.ctx) return;
    this.tone("square", 600, 600, 0.06, 0.1, this.sfxGain);
    this.tone("square", 900, 900, 0.08, 0.1, this.sfxGain, 0.06);
  }
  command() {
    if (!this.ctx) return;
    this.tone("sawtooth", 50, 400, 0.8, 0.4, this.sfxGain, 0, 12);
    this.noise(0.8, 0.3, "bandpass", 300, 5000, 4, this.sfxGain);
  }
  chime() {
    if (!this.ctx) return;
    [0, 4, 7, 12].forEach((n, i) => this.tone("square", 440 * Math.pow(2, n / 12), 440 * Math.pow(2, n / 12), 0.12, 0.1, this.sfxGain, i * 0.07));
  }
  waveStart() {
    if (!this.ctx) return;
    this.tone("sawtooth", 40, 160, 1.0, 0.5, this.sfxGain, 0, 14);
    this.noise(1.0, 0.25, "bandpass", 200, 3000, 3, this.sfxGain);
    this.tone("sine", 60, 24, 1.2, 0.9, this.sfxGain, 0.8);
  }
  gameOver() {
    if (!this.ctx) return;
    this.tone("sawtooth", 300, 20, 2.0, 0.5, this.sfxGain, 0, 30);
    this.noise(2, 0.4, "lowpass", 3000, 40, 1, this.sfxGain);
    this.tone("sine", 70, 20, 2.0, 1.0, this.sfxGain);
  }

  // ---------- Music ----------
  startMusic() {
    if (!this.ctx || this.timer !== null) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.pump(), 25);
  }
  stopMusic() {
    this.musicOn = false;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
  private pump() {
    const ctx = this.ctx!;
    const spb = 60 / this.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.15) {
      this.sched(this.step, this.nextTime - ctx.currentTime);
      this.nextTime += spb;
      this.step++;
    }
  }
  private sched(step: number, when: number) {
    const I = this.intensity;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const n = RIFF[bar][s];
    const spb = 60 / this.bpm / 4;
    // kick
    const kick = I > 0.35 ? s % 4 === 0 : s === 0 || s === 8;
    const dbl = I > 0.7 && (s === 10 || s === 14 || (bar === 3 && s === 15));
    if (kick || dbl) {
      this.tone("sine", 160, 38, 0.2, 0.9, this.musicGain, when);
      this.noise(0.02, 0.4, "highpass", 3000, 2000, 1, this.musicGain, when);
    }
    // snare
    if (s === 4 || s === 12) {
      this.noise(0.18, 0.5, "bandpass", 2500, 900, 0.9, this.musicGain, when);
      this.tone("triangle", 260, 120, 0.1, 0.35, this.musicGain, when);
    }
    // hats
    if (I > 0.25 && (s % 2 === 0 || (I > 0.65 && s % 2 === 1))) this.noise(0.03, s % 4 === 2 ? 0.2 : 0.1, "highpass", 8000, 7000, 1, this.musicGain, when);
    // djent guitar chug (distorted saw)
    if (n >= 0) {
      const f = 82.41 * Math.pow(2, n / 12);
      const ctx = this.ctx!;
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = "sawtooth";
      o2.type = "sawtooth";
      o.frequency.value = f;
      o2.frequency.value = f * 1.006;
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(2400, t);
      flt.frequency.exponentialRampToValueAtTime(300, t + spb * 0.9);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.005);
      g.gain.setValueAtTime(0.5, t + spb * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + spb * 0.95);
      o.connect(flt);
      o2.connect(flt);
      flt.connect(g).connect(this.dist);
      o.start(t);
      o2.start(t);
      o.stop(t + spb);
      o2.stop(t + spb);
    }
    // sub bass
    if (s % 8 === 0) this.tone("sine", 41.2 * Math.pow(2, (RIFF[bar][s] < 0 ? 0 : RIFF[bar][s]) / 12), 41.2, spb * 7, 0.8, this.musicGain, when);
    // 8-bit corrupted lead
    if (I > 0.45 && s % 2 === 0) {
      const idx = (step * 3 + bar * 2) % SCALE.length;
      const f = 659.25 * Math.pow(2, SCALE[idx] / 12) * (bar === 3 && s > 8 ? 2 : 1);
      if (Math.random() < 0.1) {
        for (let i = 0; i < 4; i++) this.tone("square", f * (0.5 + Math.random() * 2), f, spb / 4, 0.06, this.musicGain, when + (i * spb) / 4);
      } else {
        this.tone("square", f, f, spb * 0.8, 0.045, this.musicGain, when);
      }
    }
    // static glitch hit
    if (I > 0.5 && s === 15 && Math.random() < 0.35) this.noise(0.08, 0.3, "bandpass", 4000, 800, 4, this.musicGain, when);
    // riser every 4 bars
    if (step % 64 === 56 && I > 0.4) this.tone("sawtooth", 100, 1600, spb * 8, 0.1, this.musicGain, when);
  }
}
