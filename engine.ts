import { AudioEngine } from "./audio";

// ───────────────────────── Types & config ─────────────────────────
export type EKind = "stut" | "bers" | "crawl" | "boss";
export type WeaponId = "pulse" | "scatter" | "rail" | "arc";

export interface Upgrade {
  id: string;
  name: string;
  desc: string;
  tag: "WEAPON" | "CHIPSET" | "REPAIR";
  icon: string;
}
export interface EndResult {
  won: boolean;
  score: number;
  kills: number;
  time: number;
  wave: number;
}
export interface Callbacks {
  onUpgrade: (choices: Upgrade[], wave: number, summary: string[]) => void;
  onEnd: (r: EndResult) => void;
}

interface Enemy {
  id: number;
  kind: EKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  base: number;
  state: string;
  t: number;
  t2: number;
  flash: number;
  kx: number;
  ky: number;
  flank: number | null;
  atk: number;
  surge: number;
  surgeT: number;
  jitT: number;
  jx: number;
  jy: number;
  fx: number;
  fy: number;
  shield: boolean;
  spawnT: number;
  bdx: number;
  bdy: number;
  boost: number;
  boostT: number;
  psign: number;
  dmg: number;
  dead: boolean;
  ghostT: number;
  seed: number;
}
interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  life: number;
  pierce: number;
  hit: number[];
  crit: boolean;
  kind: "pulse" | "scatter";
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: 0 | 1 | 2; // 0 chunk, 1 spark, 2 glow
}
interface Beam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
  max: number;
  kind: "rail" | "arc";
}
interface Ring {
  x: number;
  y: number;
  r: number;
  t: number;
  dur: number;
  color: string;
  w: number;
}
interface Ghost {
  x: number;
  y: number;
  r: number;
  t: number;
  max: number;
  color: string;
  a: number;
}
interface Pickup {
  x: number;
  y: number;
  t: number;
}
interface Popup {
  x: number;
  y: number;
  text: string;
  t: number;
  color: string;
}
interface Weapon {
  id: WeaponId;
  lvl: number;
  cd: number;
}

const ARENA = 1700;
const HALF = ARENA / 2;
const MAX_ALIVE = 55;

const WAVES = [
  { n: 24, dur: 40, mix: [0.7, 0.3, 0], title: "FERAL SWARM", boss: false },
  { n: 36, dur: 48, mix: [0.5, 0.3, 0.2], title: "ARMORED BREACH", boss: false },
  { n: 46, dur: 52, mix: [0.4, 0.3, 0.3], title: "STATIC STORM", boss: false },
  { n: 58, dur: 55, mix: [0.4, 0.3, 0.3], title: "CORE FAILURE", boss: false },
  { n: 44, dur: 55, mix: [0.4, 0.3, 0.3], title: "OVERMIND ONLINE", boss: true },
];
export const TOTAL_WAVES = WAVES.length;

export const WEAPONS: Record<WeaponId, { name: string; icon: string; desc: string }> = {
  pulse: { name: "PLASMA PULSE", icon: "⌁", desc: "Rapid plasma bolts. L3 twin-shot, L5 triple-shot." },
  scatter: { name: "SHARD BURST", icon: "✸", desc: "Close-range flechette burst. Shreds crowds." },
  rail: { name: "HYPER LANCE", icon: "╋", desc: "Hypersonic beam. Pierces every target in line." },
  arc: { name: "NEURAL CASCADE", icon: "ϟ", desc: "Chain lightning jumping between threats." },
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// glow sprite cache
const glowCache: Record<string, HTMLCanvasElement> = {};
function glowSprite(color: string) {
  let c = glowCache[color];
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color);
    gr.addColorStop(0.35, color + "66");
    gr.addColorStop(1, color + "00");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    glowCache[color] = c;
  }
  return c;
}

// ───────────────────────── Game ─────────────────────────
export class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private snap = document.createElement("canvas");
  private chan = document.createElement("canvas");
  private ground = document.createElement("canvas");
  private noiseC = document.createElement("canvas");
  private vignette = document.createElement("canvas");
  private scan: CanvasPattern | null = null;
  private noisePat: CanvasPattern | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private zoom = 1;
  private raf = 0;
  private lastT = 0;
  private frame = 0;
  private destroyed = false;
  paused = false;

  audio: AudioEngine;
  private cb: Callbacks;

  // state
  private mode: "banner" | "play" | "break" | "winning" | "dead" = "banner";
  private time = 0;
  private wave = 0;
  private waveT = 0;
  private spawned = 0;
  private spawnAcc = 0;
  private bossSpawned = false;
  private bannerT = 0;
  private endT = 0;
  private flankT = 0;
  private slowT = 0;
  private idc = 1;
  private score = 0;
  private kills = 0;
  private combo = 0;
  private comboT = 0;
  private shake = 0;
  private ab = 0;
  private glitchT = 0;
  private flashRed = 0;
  private flashWhite = 0;
  private muzzle = 0;
  private cam = { x: 0, y: 0 };
  private offered: Upgrade[] = [];

  private p = {
    x: 0, y: 0, vx: 0, vy: 0, hp: 100, maxHp: 100, speed: 250, iframes: 0,
    dashT: 0, dashCd: 0, dashCdMax: 4, dx: 1, dy: 0, ax: 1, ay: 0, slow: 0,
    dmgMult: 1, rateMult: 1, crit: 0.05, pierce: 0, empR: 150, empMult: 1, leech: 0, regen: 0, pspeed: 780,
    killsSinceLeech: 0, trailT: 0,
  };
  private weapons: Weapon[] = [{ id: "pulse", lvl: 1, cd: 0 }];
  private chips: Record<string, number> = {};
  private target: Enemy | null = null;

  private enemies: Enemy[] = [];
  private bullets: Bullet[] = [];
  private parts: Particle[] = [];
  private beams: Beam[] = [];
  private rings: Ring[] = [];
  private ghosts: Ghost[] = [];
  private pickups: Pickup[] = [];
  private popups: Popup[] = [];

  // input
  private keys = new Set<string>();
  private joyId: number | null = null;
  private joyO = { x: 0, y: 0 };
  private joyT = { x: 0, y: 0 };
  private joyV = { x: 0, y: 0 };
  private rightJoyId: number | null = null;
  private rightJoyO = { x: 0, y: 0 };
  private rightJoyT = { x: 0, y: 0 };
  private rightJoyV = { x: 0, y: 0 };
  private lastTap = 0;
  private hintT = 9;

  constructor(canvas: HTMLCanvasElement, audio: AudioEngine, cb: Callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.audio = audio;
    this.cb = cb;
    this.buildGround();
    this.buildScan();
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  start() {
    this.audio.init();
    this.audio.startMusic();
    this.startWave();
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.audio.stopMusic();
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onUp);
  }

  // ───────── setup ─────────
  private resize = () => {
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width || window.innerWidth;
    this.h = r.height || window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    for (const c of [this.canvas, this.snap, this.chan]) {
      c.width = Math.floor(this.w * this.dpr);
      c.height = Math.floor(this.h * this.dpr);
    }
    this.zoom = clamp(Math.min(this.w, this.h) / 600, 0.6, 1.3);
    // vignette
    const v = this.vignette;
    v.width = Math.max(2, Math.floor(this.w / 2));
    v.height = Math.max(2, Math.floor(this.h / 2));
    const g = v.getContext("2d")!;
    const gr = g.createRadialGradient(v.width / 2, v.height / 2, Math.min(v.width, v.height) * 0.3, v.width / 2, v.height / 2, Math.hypot(v.width, v.height) * 0.55);
    gr.addColorStop(0, "rgba(0,0,0,0)");
    gr.addColorStop(1, "rgba(0,0,10,0.85)");
    g.clearRect(0, 0, v.width, v.height);
    g.fillStyle = gr;
    g.fillRect(0, 0, v.width, v.height);
  };

  private buildScan() {
    const s = document.createElement("canvas");
    s.width = 1;
    s.height = 3;
    const g = s.getContext("2d")!;
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(0, 2, 1, 1);
    this.scan = this.ctx.createPattern(s, "repeat");
    this.noiseC.width = this.noiseC.height = 96;
    this.refreshNoise();
    this.noisePat = this.ctx.createPattern(this.noiseC, "repeat");
  }
  private refreshNoise() {
    const g = this.noiseC.getContext("2d")!;
    const id = g.createImageData(96, 96);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = Math.random() * 255;
      id.data[i] = v;
      id.data[i + 1] = v * (Math.random() < 0.1 ? 0.2 : 1);
      id.data[i + 2] = v;
      id.data[i + 3] = Math.random() < 0.5 ? 0 : 255;
    }
    g.putImageData(id, 0, 0);
  }

  private buildGround() {
    const S = 1024;
    const k = S / ARENA;
    this.ground.width = this.ground.height = S;
    const g = this.ground.getContext("2d")!;
    g.fillStyle = "#07090f";
    g.fillRect(0, 0, S, S);
    // industrial plates
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * S, y = Math.random() * S;
      g.fillStyle = `rgba(${20 + Math.random() * 20},${24 + Math.random() * 20},${34 + Math.random() * 25},0.35)`;
      g.fillRect(x, y, 30 + Math.random() * 120, 30 + Math.random() * 120);
    }
    // grid
    g.strokeStyle = "rgba(20,70,110,0.45)";
    g.lineWidth = 1;
    const step = 85 * k;
    for (let i = 0; i <= S; i += step) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, S);
      g.moveTo(0, i);
      g.lineTo(S, i);
      g.stroke();
    }
    // hazard stripes along border
    g.save();
    g.beginPath();
    g.rect(0, 0, S, S);
    g.rect(24, 24, S - 48, S - 48);
    g.clip("evenodd");
    g.fillStyle = "#0b0d12";
    g.fillRect(0, 0, S, S);
    g.strokeStyle = "rgba(255,200,0,0.12)";
    g.lineWidth = 8;
    for (let i = -S; i < S * 2; i += 26) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + S, S);
      g.stroke();
    }
    g.restore();
    // vents / rivets
    for (let i = 0; i < 140; i++) {
      g.fillStyle = Math.random() < 0.3 ? "rgba(0,229,255,0.35)" : "rgba(80,100,130,0.35)";
      g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
    }
    // center emblem
    g.strokeStyle = "rgba(0,229,255,0.18)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(S / 2, S / 2, 130, 0, Math.PI * 2);
    g.arc(S / 2, S / 2, 90, 0, Math.PI * 2);
    g.stroke();
  }

  private splat(x: number, y: number, color: string, size: number) {
    const k = 1024 / ARENA;
    const g = this.ground.getContext("2d")!;
    g.fillStyle = color;
    g.globalAlpha = 0.55;
    const n = 4 + Math.floor(size / 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const d = Math.random() * size * 1.3;
      g.beginPath();
      g.arc((x + HALF + Math.cos(a) * d) * k, (y + HALF + Math.sin(a) * d) * k, (1 + Math.random() * size * 0.25) * k * 2, 0, 6.28);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  // ───────── input ─────────
  private onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    this.keys.add(k);
    if (k === " " || k === "shift" || k === "e") this.tryDash();
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private pos(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private dashBtn() {
    return { x: this.w - 84, y: this.h - 104, r: 46 };
  }
  private onDown = (e: PointerEvent) => {
    e.preventDefault();
    const { x, y } = this.pos(e);
    this.hintT = 0;
    const b = this.dashBtn();
    if (e.button === 2 || Math.hypot(x - b.x, y - b.y) < b.r + 22) {
      this.tryDash();
      return;
    }
    if (x < this.w * 0.5 && this.joyId === null) {
      this.joyId = e.pointerId;
      this.joyO = { x, y };
      this.joyT = { x, y };
      this.joyV = { x: 0, y: 0 };
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    } else if (x > this.w * 0.5 && this.rightJoyId === null && Math.hypot(x - b.x, y - b.y) > b.r + 22) {
      this.rightJoyId = e.pointerId;
      this.rightJoyO = { x, y };
      this.rightJoyT = { x, y };
      this.rightJoyV = { x: 0, y: 0 };
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    } else {
      const now = performance.now();
      if (now - this.lastTap < 320) {
        this.tryDash();
        this.lastTap = 0;
      } else this.lastTap = now;
    }
  };
  private onMove = (e: PointerEvent) => {
    const { x, y } = this.pos(e);
    const R = 62;
    if (e.pointerId === this.joyId) {
      let dx = x - this.joyO.x, dy = y - this.joyO.y;
      const m = Math.hypot(dx, dy);
      if (m > R) { dx = (dx / m) * R; dy = (dy / m) * R; }
      this.joyT = { x: this.joyO.x + dx, y: this.joyO.y + dy };
      this.joyV = { x: dx / R, y: dy / R };
      if (Math.hypot(this.joyV.x, this.joyV.y) < 0.1) this.joyV = { x: 0, y: 0 };
    } else if (e.pointerId === this.rightJoyId) {
      let dx = x - this.rightJoyO.x;
      dx = Math.max(-R, Math.min(R, dx));
      this.rightJoyT = { x: this.rightJoyO.x + dx, y: this.rightJoyO.y };
      this.rightJoyV = { x: dx / R, y: 0 };
      if (Math.abs(this.rightJoyV.x) < 0.1) this.rightJoyV = { x: 0, y: 0 };
    }
  };
  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.joyId) {
      this.joyId = null;
      this.joyV = { x: 0, y: 0 };
    }
    if (e.pointerId === this.rightJoyId) {
      this.rightJoyId = null;
      this.rightJoyV = { x: 0, y: 0 };
    }
  };
  private moveInput() {
    let x = this.joyV.x + this.rightJoyV.x, y = this.joyV.y;
    const k = this.keys;
    if (k.has("a") || k.has("arrowleft")) x -= 1;
    if (k.has("d") || k.has("arrowright")) x += 1;
    if (k.has("w") || k.has("arrowup")) y -= 1;
    if (k.has("s") || k.has("arrowdown")) y += 1;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return { x, y };
  }

  // ───────── loop ─────────
  private loop = (now: number) => {
    if (this.destroyed) return;
    let dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    if (!this.paused && this.mode !== "break") {
      if (this.slowT > 0) {
        this.slowT -= dt;
        dt *= 0.3;
      }
      this.update(dt);
    }
    this.render(dt);
    this.raf = requestAnimationFrame(this.loop);
  };

  // ───────── waves ─────────
  private startWave() {
    this.wave++;
    this.mode = "banner";
    this.bannerT = 2.4;
    this.waveT = 0;
    this.spawned = 0;
    this.spawnAcc = 0;
    this.bossSpawned = false;
    this.audio.waveStart();
    this.audio.intensity = WAVES[this.wave - 1].boss ? 1 : 0.25 + (this.wave - 1) * 0.18;
    this.glitchT = 0.6;
  }

  private waveClear() {
    if (this.wave >= WAVES.length) return;
    this.mode = "break";
    this.audio.intensity = 0.3;
    this.audio.chime();
    this.p.hp = Math.min(this.p.maxHp, this.p.hp + this.p.maxHp * 0.25);
    this.offered = this.offer();
    this.cb.onUpgrade(this.offered, this.wave, this.summary());
  }

  private summary() {
    const s = this.weapons.map((w) => `${WEAPONS[w.id].name} L${w.lvl}`);
    return s;
  }

  private offer(): Upgrade[] {
    const weaponCards: Upgrade[] = [];
    (Object.keys(WEAPONS) as WeaponId[]).forEach((id) => {
      const w = this.weapons.find((x) => x.id === id);
      const d = WEAPONS[id];
      if (!w) weaponCards.push({ id: "w:" + id, name: d.name, desc: "NEW WEAPON. " + d.desc, tag: "WEAPON", icon: d.icon });
      else if (w.lvl < 5) weaponCards.push({ id: "w:" + id, name: `${d.name} → L${w.lvl + 1}`, desc: "Upgrade: more damage, faster cycle, extra projectiles.", tag: "WEAPON", icon: d.icon });
    });
    const c = this.chips;
    const chips: Upgrade[] = [
      { id: "dmg", name: "OVERVOLT CORE", desc: "+18% damage on all weapons.", tag: "CHIPSET", icon: "⚡" },
      { id: "rate", name: "CLOCK BOOST", desc: "+15% fire rate on all weapons.", tag: "CHIPSET", icon: "⏱" },
      { id: "speed", name: "SERVO TUNING", desc: "+10% movement speed.", tag: "CHIPSET", icon: "»" },
      { id: "hp", name: "TITANIUM PLATING", desc: "+30 max integrity and repair 30.", tag: "CHIPSET", icon: "⬡" },
      { id: "emp", name: "WIDE-BAND EMP", desc: "+30% EMP radius & damage.", tag: "CHIPSET", icon: "◎" },
      { id: "crit", name: "PREDICTIVE TARGETING", desc: "+10% crit chance (x2.5 damage).", tag: "CHIPSET", icon: "✛" },
      { id: "regen", name: "SELF-REPAIR LOOP", desc: "Regenerate +1.2 integrity per second.", tag: "CHIPSET", icon: "+" },
      { id: "leech", name: "SIPHON PROTOCOL", desc: "Heal 1 integrity every 4 kills.", tag: "CHIPSET", icon: "♥" },
    ];
    if ((c.dash || 0) < 4) chips.push({ id: "dash", name: "CAPACITOR BANK", desc: "Overclock Dash cooldown -20%.", tag: "CHIPSET", icon: "⇥" });
    if ((c.pierce || 0) < 3) chips.push({ id: "pierce", name: "AP ROUNDS", desc: "Bullets pierce +1 target.", tag: "CHIPSET", icon: "➤" });
    const pool: Upgrade[] = [];
    if (this.p.hp < this.p.maxHp * 0.7) pool.push({ id: "repair", name: "EMERGENCY NANOBOTS", desc: "Fully restore integrity.", tag: "REPAIR", icon: "✚" });
    const picks: Upgrade[] = [];
    const take = (arr: Upgrade[]) => {
      const i = Math.floor(Math.random() * arr.length);
      return arr.splice(i, 1)[0];
    };
    if (weaponCards.length && Math.random() < 0.85) picks.push(take(weaponCards));
    if (pool.length) picks.push(pool[0]);
    const rest = [...chips, ...weaponCards];
    while (picks.length < 3 && rest.length) {
      const c2 = take(rest);
      if (!picks.some((p) => p.id === c2.id)) picks.push(c2);
    }
    return picks.sort(() => Math.random() - 0.5);
  }

  pickUpgrade(id: string) {
    if (this.mode !== "break") return;
    const p = this.p;
    if (id.startsWith("w:")) {
      const wid = id.slice(2) as WeaponId;
      const w = this.weapons.find((x) => x.id === wid);
      if (w) w.lvl++;
      else this.weapons.push({ id: wid, lvl: 1, cd: 0 });
    } else {
      this.chips[id] = (this.chips[id] || 0) + 1;
      switch (id) {
        case "dmg": p.dmgMult *= 1.18; break;
        case "rate": p.rateMult *= 1.15; break;
        case "speed": p.speed *= 1.1; break;
        case "hp": p.maxHp += 30; p.hp = Math.min(p.maxHp, p.hp + 30); break;
        case "emp": p.empMult *= 1.3; p.empR *= 1.3; break;
        case "crit": p.crit += 0.1; break;
        case "regen": p.regen += 1.2; break;
        case "leech": p.leech += 1; break;
        case "dash": p.dashCdMax *= 0.8; break;
        case "pierce": p.pierce += 1; break;
        case "repair": p.hp = p.maxHp; break;
      }
    }
    this.audio.pickup();
    this.startWave();
  }

  // ───────── enemies ─────────
  private spawnEnemy(kind: EKind) {
    const p = this.p;
    const sc = 1 + 0.1 * (this.wave - 1);
    const def = {
      stut: { r: 12, hp: 22 * sc, base: 118, dmg: 7 },
      bers: { r: 20, hp: 150 * sc, base: 95, dmg: 9 },
      crawl: { r: 11, hp: 30 * sc, base: 185, dmg: 6 },
      boss: { r: 40, hp: 2800, base: 150, dmg: 30 },
    }[kind];
    let bx = 0, by = 0, bd = -1;
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.283;
      const d = rnd(460, 620);
      const x = clamp(p.x + Math.cos(a) * d, -HALF + 40, HALF - 40);
      const y = clamp(p.y + Math.sin(a) * d, -HALF + 40, HALF - 40);
      const dd = Math.hypot(x - p.x, y - p.y);
      if (dd > bd) {
        bd = dd;
        bx = x;
        by = y;
      }
    }
    const e: Enemy = {
      id: this.idc++, kind, x: bx, y: by, r: def.r, hp: def.hp, maxHp: def.hp, base: def.base,
      state: kind === "bers" ? "shield" : kind === "boss" ? "cmd" : "hunt",
      t: kind === "bers" ? 4 : kind === "boss" ? 3.5 : 0, t2: rnd(0.6, 1.4), flash: 0, kx: 0, ky: 0,
      flank: this.flankT > 0 ? Math.random() * 6.283 : null, atk: 0, surge: 1, surgeT: 0, jitT: 0, jx: 0, jy: 0,
      fx: 1, fy: 0, shield: kind === "bers", spawnT: kind === "boss" ? 1.4 : 0.5, bdx: 0, bdy: 0, boost: 1, boostT: 0,
      psign: 1, dmg: def.dmg, dead: false, ghostT: 0, seed: Math.random() * 100,
    };
    this.enemies.push(e);
    this.burst(bx, by, kind === "boss" ? 40 : 8, "#00e5ff", 160, 1);
    if (kind === "boss") {
      this.audio.scream("boss");
      this.shake = 20;
      this.glitchT = 1;
      this.ab = 8;
    } else this.audio.glitch();
    return e;
  }

  private pickKind(): EKind {
    const m = WAVES[this.wave - 1].mix;
    const r = Math.random();
    if (r < m[0]) return "stut";
    if (r < m[0] + m[1]) return "crawl";
    return "bers";
  }

  private hurtPlayer(d: number, fromX: number, fromY: number) {
    const p = this.p;
    if (p.iframes > 0 || this.mode === "dead" || this.mode === "winning") return;
    p.hp -= d;
    p.iframes = 0.7;
    this.shake = Math.max(this.shake, 14);
    this.ab = Math.max(this.ab, 7);
    this.flashRed = 0.5;
    this.glitchT = 0.3;
    this.audio.hurt();
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    p.vx += Math.cos(a) * 350;
    p.vy += Math.sin(a) * 350;
    this.burst(p.x, p.y, 14, "#00e5ff", 260, 1);
    if (p.hp <= 0) {
      p.hp = 0;
      this.mode = "dead";
      this.endT = 1.8;
      this.audio.gameOver();
      this.audio.intensity = 0;
      this.burst(p.x, p.y, 60, "#00e5ff", 400, 1);
      this.burst(p.x, p.y, 30, "#ffffff", 300, 0);
      this.rings.push({ x: p.x, y: p.y, r: 0, t: 0, dur: 0.8, color: "#00e5ff", w: 4 });
      this.slowT = 1.2;
    }
  }

  private hurtEnemy(e: Enemy, dmg: number, fx: number, fy: number, crit: boolean) {
    if (e.dead) return false;
    let d = dmg;
    if (e.shield) {
      const ix = fx - e.x, iy = fy - e.y;
      const m = Math.hypot(ix, iy) || 1;
      if ((ix / m) * e.fx + (iy / m) * e.fy > 0.2) {
        d *= 0.12;
        this.audio.ricochet();
        this.burst(e.x + (ix / m) * 26, e.y + (iy / m) * 26, 3, "#7df9ff", 220, 1);
      }
    } else if (e.state === "stun" || e.state === "recover") d *= 1.4;
    e.hp -= d;
    e.flash = 0.07;
    this.audio.hit(crit);
    this.burst(e.x, e.y, crit ? 6 : 3, e.kind === "crawl" ? "#b6ff00" : "#ff2a6d", 150, 0);
    if (crit) {
      this.popups.push({ x: e.x, y: e.y - e.r, text: String(Math.round(d)), t: 0.6, color: "#ff5cf0" });
      this.audio.subDrop();
      this.glitchT = Math.max(this.glitchT, 0.08);
      this.ab = Math.max(this.ab, 2.5);
    }
    if (e.hp <= 0) this.kill(e);
    return true;
  }

  private kill(e: Enemy) {
    if (e.dead) return;
    e.dead = true;
    this.kills++;
    this.combo++;
    this.comboT = 2.6;
    const val = { stut: 10, crawl: 15, bers: 60, boss: 1000 }[e.kind];
    this.score += Math.round(val * (1 + Math.min(this.combo, 50) * 0.03));
    const col = e.kind === "crawl" ? "#b6ff00" : "#ff2a6d";
    const big = e.kind === "bers" || e.kind === "boss";
    this.burst(e.x, e.y, big ? 40 : 14, col, big ? 320 : 240, 0);
    this.burst(e.x, e.y, big ? 24 : 8, "#ffe14d", 280, 1);
    this.splat(e.x, e.y, col, e.r);
    this.audio.crunch(big);
    if (big) {
      this.audio.subDrop();
      this.shake = Math.max(this.shake, 12);
      this.glitchT = 0.3;
      this.ab = Math.max(this.ab, 5);
    }
    if (this.p.leech > 0) {
      this.p.killsSinceLeech++;
      if (this.p.killsSinceLeech >= 4) {
        this.p.killsSinceLeech = 0;
        this.p.hp = Math.min(this.p.maxHp, this.p.hp + this.p.leech);
      }
    }
    if (e.kind === "crawl") {
      // corrupted static EMP
      const R = 95;
      this.rings.push({ x: e.x, y: e.y, r: 0, t: 0, dur: 0.45, color: "#b6ff00", w: 3 });
      this.burst(e.x, e.y, 22, "#d6ff5c", 300, 1);
      this.audio.crawlerPop();
      this.glitchT = Math.max(this.glitchT, 0.15);
      if (Math.hypot(this.p.x - e.x, this.p.y - e.y) < R) {
        this.hurtPlayer(12, e.x, e.y);
        this.p.slow = 2;
      }
      for (const o of this.enemies) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.y - e.y) < R) this.hurtEnemy(o, 25, e.x, e.y, false);
    }
    if (e.kind === "boss") {
      this.mode = "winning";
      this.endT = 2.6;
      this.slowT = 2;
      this.p.iframes = 10;
      this.flankT = 0;
      this.rings.push({ x: e.x, y: e.y, r: 0, t: 0, dur: 1.2, color: "#00e5ff", w: 6 });
      this.rings.push({ x: e.x, y: e.y, r: 0, t: 0, dur: 1.6, color: "#ff2a6d", w: 4 });
      this.burst(e.x, e.y, 80, "#00e5ff", 500, 1);
      this.audio.scream("boss");
      for (const o of this.enemies) if (!o.dead && o !== e) this.kill(o);
    } else if (Math.random() < (e.kind === "bers" ? 0.45 : 0.045)) this.pickups.push({ x: e.x, y: e.y, t: 0 });
  }

  private burst(x: number, y: number, n: number, color: string, speed: number, kind: 0 | 1 | 2) {
    if (this.parts.length > 650) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const s = Math.random() * speed;
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd(0.25, 0.7), max: 0.7,
        size: kind === 0 ? rnd(1.5, 4.5) : rnd(1, 2.5), color, kind,
      });
    }
  }

  // ───────── player actions ─────────
  private tryDash() {
    const p = this.p;
    if (this.mode === "dead" || this.mode === "break" || this.paused) return;
    if (p.dashCd > 0 || p.dashT > 0) return;
    const m = this.moveInput();
    if (Math.hypot(m.x, m.y) > 0.2) {
      const l = Math.hypot(m.x, m.y);
      p.dx = m.x / l;
      p.dy = m.y / l;
    } else {
      p.dx = p.ax;
      p.dy = p.ay;
    }
    p.dashT = 0.2;
    p.iframes = Math.max(p.iframes, 0.34);
    p.dashCd = p.dashCdMax;
    // EMP burst
    const R = p.empR;
    this.rings.push({ x: p.x, y: p.y, r: 0, t: 0, dur: 0.4, color: "#00e5ff", w: 5 });
    this.rings.push({ x: p.x, y: p.y, r: 0, t: 0, dur: 0.55, color: "#ffffff", w: 2 });
    this.audio.emp();
    this.audio.dash();
    this.shake = Math.max(this.shake, 10);
    this.ab = 7;
    this.glitchT = 0.35;
    this.flashWhite = 0.25;
    this.burst(p.x, p.y, 30, "#00e5ff", 420, 1);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < R + e.r) {
        const kb = e.kind === "boss" ? 120 : e.kind === "bers" ? 450 : 750;
        e.kx += (dx / d) * kb;
        e.ky += (dy / d) * kb;
        if (e.state === "cmd" || e.state === "tele") { /* boss keeps charging */ }
        this.hurtEnemy(e, 40 * p.dmgMult * p.empMult, p.x, p.y, true);
      }
    }
  }

  private pickTarget() {
    const p = this.p;
    let best: Enemy | null = null;
    let bd = 600 * 600;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0.25) continue;
      let d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (e.kind === "crawl") d *= 0.6;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    this.target = best;
  }

  private roll(base: number): [number, boolean] {
    const crit = Math.random() < this.p.crit;
    return [base * this.p.dmgMult * (crit ? 2.5 : 1), crit];
  }

  private fire(w: Weapon) {
    const p = this.p;
    const t = this.target!;
    const l = w.lvl;
    const ang = Math.atan2(t.y - p.y, t.x - p.x);
    const rate = p.rateMult;
    const mx = p.x + Math.cos(ang) * 22, my = p.y + Math.sin(ang) * 22;
    this.muzzle = 0.06;
    if (w.id === "pulse") {
      w.cd = Math.max(0.07, 0.15 - 0.01 * (l - 1)) / rate;
      const shots = 1 + (l >= 3 ? 1 : 0) + (l >= 5 ? 1 : 0);
      for (let i = 0; i < shots; i++) {
        const a = ang + (i - (shots - 1) / 2) * 0.09 + rnd(-0.02, 0.02);
        const [dmg, crit] = this.roll(10 + 2.5 * (l - 1));
        this.bullets.push({ x: mx, y: my, vx: Math.cos(a) * p.pspeed, vy: Math.sin(a) * p.pspeed, dmg, life: 0.9, pierce: p.pierce, hit: [], crit, kind: "pulse" });
      }
      this.audio.shoot("pulse");
    } else if (w.id === "scatter") {
      w.cd = Math.max(0.4, 0.85 - 0.07 * (l - 1)) / rate;
      const n = 5 + l;
      for (let i = 0; i < n; i++) {
        const a = ang + (i - (n - 1) / 2) * 0.1 + rnd(-0.03, 0.03);
        const s = p.pspeed * rnd(0.8, 1.05);
        const [dmg, crit] = this.roll(9 + 2 * (l - 1));
        this.bullets.push({ x: mx, y: my, vx: Math.cos(a) * s, vy: Math.sin(a) * s, dmg, life: 0.32, pierce: p.pierce, hit: [], crit, kind: "scatter" });
      }
      this.burst(mx, my, 6, "#ffae00", 260, 1);
      this.shake = Math.max(this.shake, 3);
      this.audio.shoot("scatter");
    } else if (w.id === "rail") {
      w.cd = Math.max(0.7, 1.5 - 0.15 * (l - 1)) / rate;
      const dx = Math.cos(ang), dy = Math.sin(ang), len = 760;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const ex = e.x - p.x, ey = e.y - p.y;
        const pr = ex * dx + ey * dy;
        if (pr < 0 || pr > len) continue;
        if (Math.abs(ex * dy - ey * dx) < e.r + 8) {
          const [dmg, crit] = this.roll(55 + 20 * (l - 1));
          this.hurtEnemy(e, dmg, p.x, p.y, crit);
        }
      }
      this.beams.push({ x1: mx, y1: my, x2: p.x + dx * len, y2: p.y + dy * len, t: 0.22, max: 0.22, kind: "rail" });
      this.shake = Math.max(this.shake, 6);
      this.audio.shoot("rail");
    } else if (w.id === "arc") {
      w.cd = Math.max(0.45, 1.0 - 0.08 * (l - 1)) / rate;
      const hits: Enemy[] = [];
      let cx = p.x, cy = p.y;
      let cur: Enemy | null = t;
      let chain = 0;
      const maxChain = 3 + l;
      while (cur && chain < maxChain) {
        hits.push(cur);
        const [dmg, crit] = this.roll(16 + 5 * (l - 1));
        this.beams.push({ x1: cx, y1: cy, x2: cur.x, y2: cur.y, t: 0.18, max: 0.18, kind: "arc" });
        this.hurtEnemy(cur, dmg, cx, cy, crit);
        cx = cur.x;
        cy = cur.y;
        let nb: Enemy | null = null;
        let nd = 200 * 200;
        for (const o of this.enemies) {
          if (o.dead || hits.includes(o)) continue;
          const d = (o.x - cx) ** 2 + (o.y - cy) ** 2;
          if (d < nd) {
            nd = d;
            nb = o;
          }
        }
        cur = nb;
        chain++;
      }
      this.audio.shoot("arc");
    }
  }

  // ───────── update ─────────
  private update(dt: number) {
    this.frame++;
    const p = this.p;
    if (this.mode !== "dead") this.time += dt;
    this.hintT = Math.max(0, this.hintT - dt);

    // timers
    this.shake = Math.max(0, this.shake - dt * 40);
    this.ab = Math.max(0, this.ab - dt * 22);
    this.glitchT = Math.max(0, this.glitchT - dt);
    this.flashRed = Math.max(0, this.flashRed - dt * 2.2);
    this.flashWhite = Math.max(0, this.flashWhite - dt * 2.5);
    this.muzzle = Math.max(0, this.muzzle - dt);
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
    this.flankT = Math.max(0, this.flankT - dt);
    if (this.flankT === 0) for (const e of this.enemies) if (e.flank !== null && e.kind !== "boss") e.flank = null;

    // player
    if (this.mode !== "dead") {
      p.iframes = Math.max(0, p.iframes - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);
      p.slow = Math.max(0, p.slow - dt);
      if (p.regen > 0) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
      const m = this.moveInput();
      if (p.dashT > 0) {
        p.dashT -= dt;
        p.vx = p.dx * 900;
        p.vy = p.dy * 900;
        p.trailT -= dt;
        if (p.trailT <= 0) {
          p.trailT = 0.02;
          this.ghosts.push({ x: p.x, y: p.y, r: 14, t: 0.3, max: 0.3, color: "#00e5ff", a: 0.6 });
        }
      } else {
        const sp = p.speed * (p.slow > 0 ? 0.55 : 1);
        const k = 1 - Math.exp(-18 * dt);
        p.vx += (m.x * sp - p.vx) * k;
        p.vy += (m.y * sp - p.vy) * k;
      }
      p.x = clamp(p.x + p.vx * dt, -HALF + 18, HALF - 18);
      p.y = clamp(p.y + p.vy * dt, -HALF + 18, HALF - 18);
      this.pickTarget();
      if (this.target) {
        const l = Math.hypot(this.target.x - p.x, this.target.y - p.y) || 1;
        p.ax = (this.target.x - p.x) / l;
        p.ay = (this.target.y - p.y) / l;
      } else if (Math.hypot(m.x, m.y) > 0.2) {
        p.ax = m.x;
        p.ay = m.y;
      }
      if (this.target && this.mode !== "winning") {
        for (const w of this.weapons) {
          w.cd -= dt;
          if (w.cd <= 0) this.fire(w);
        }
      }
    }

    // waves
    if (this.mode === "banner") {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.mode = "play";
    } else if (this.mode === "play") {
      this.waveT += dt;
      const W = WAVES[this.wave - 1];
      const alive = this.enemies.length;
      if (this.spawned < W.n) {
        this.spawnAcc += dt;
        const interval = alive < 5 ? 0.22 : W.dur / W.n;
        if (this.spawnAcc >= interval && alive < MAX_ALIVE) {
          this.spawnAcc = 0;
          this.spawnEnemy(this.pickKind());
          this.spawned++;
        }
      }
      if (W.boss && !this.bossSpawned && this.waveT > 4) {
        this.bossSpawned = true;
        this.spawnEnemy("boss");
        this.audio.intensity = 1;
      }
      if (this.spawned >= W.n && (!W.boss || this.bossSpawned) && this.enemies.length === 0) this.waveClear();
    } else if (this.mode === "winning" || this.mode === "dead") {
      this.endT -= dt;
      if (this.endT <= 0) {
        const mode = this.mode;
        this.mode = "break";
        this.cb.onEnd({ won: mode === "winning", score: this.score, kills: this.kills, time: this.time, wave: this.wave });
      }
    }

    // enemies
    for (const e of this.enemies) this.updateEnemy(e, dt);
    // separation
    const en = this.enemies;
    for (let i = 0; i < en.length; i++) {
      const a = en[i];
      if (a.dead || a.spawnT > 0) continue;
      for (let j = i + 1; j < en.length; j++) {
        const b = en[j];
        if (b.dead || b.spawnT > 0) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const md = (a.r + b.r) * 0.8;
        const d2 = dx * dx + dy * dy;
        if (d2 < md * md && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = ((md - d) / d) * 0.5;
          const ma = a.kind === "boss" ? 0 : 1, mb = b.kind === "boss" ? 0 : 1;
          a.x -= dx * push * ma;
          a.y -= dy * push * ma;
          b.x += dx * push * mb;
          b.y += dy * push * mb;
        }
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);

    // bullets
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (Math.abs(b.x) > HALF || Math.abs(b.y) > HALF) b.life = 0;
      if (b.life <= 0) continue;
      for (const e of this.enemies) {
        if (e.dead || e.spawnT > 0.3 || b.hit.includes(e.id)) continue;
        const dx = e.x - b.x, dy = e.y - b.y;
        const rr = e.r + 4;
        if (dx * dx + dy * dy < rr * rr) {
          b.hit.push(e.id);
          const wasShield = e.shield;
          this.hurtEnemy(e, b.dmg, b.x - b.vx * 0.02, b.y - b.vy * 0.02, b.crit);
          if (wasShield) {
            b.life = 0;
            break;
          }
          if (b.pierce <= 0) {
            b.life = 0;
            break;
          }
          b.pierce--;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
    this.enemies = this.enemies.filter((e) => !e.dead);

    // pickups
    for (const k of this.pickups) {
      k.t += dt;
      const d = Math.hypot(p.x - k.x, p.y - k.y);
      if (d < 90 && this.mode !== "dead") {
        k.x += ((p.x - k.x) / d) * 300 * dt;
        k.y += ((p.y - k.y) / d) * 300 * dt;
      }
      if (d < 22 && this.mode !== "dead") {
        k.t = 999;
        p.hp = Math.min(p.maxHp, p.hp + 14);
        this.popups.push({ x: p.x, y: p.y - 20, text: "+14", t: 0.8, color: "#5dff9a" });
        this.audio.pickup();
      }
    }
    this.pickups = this.pickups.filter((k) => k.t < 20);

    // fx
    for (const q of this.parts) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= 1 - dt * 3;
      q.vy *= 1 - dt * 3;
      q.life -= dt;
    }
    this.parts = this.parts.filter((q) => q.life > 0);
    for (const b of this.beams) b.t -= dt;
    this.beams = this.beams.filter((b) => b.t > 0);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.dur);
    for (const g of this.ghosts) g.t -= dt;
    this.ghosts = this.ghosts.filter((g) => g.t > 0);
    for (const q of this.popups) {
      q.t -= dt;
      q.y -= 30 * dt;
    }
    this.popups = this.popups.filter((q) => q.t > 0);

    // camera
    const lim = Math.max(0, HALF - this.w / this.zoom / 2 + 60);
    const limY = Math.max(0, HALF - this.h / this.zoom / 2 + 60);
    const tx = clamp(p.x, -lim, lim), ty = clamp(p.y, -limY, limY);
    this.cam.x += (tx - this.cam.x) * (1 - Math.exp(-8 * dt));
    this.cam.y += (ty - this.cam.y) * (1 - Math.exp(-8 * dt));
  }

  private commandPulse(boss: Enemy) {
    this.audio.command();
    this.shake = Math.max(this.shake, 8);
    this.glitchT = 0.5;
    this.ab = Math.max(this.ab, 4);
    this.rings.push({ x: boss.x, y: boss.y, r: 0, t: 0, dur: 0.9, color: "#ff2a6d", w: 4 });
    this.rings.push({ x: boss.x, y: boss.y, r: 0, t: 0, dur: 1.2, color: "#00e5ff", w: 2 });
    this.flankT = 6;
    const horde = this.enemies.filter((e) => e !== boss && !e.dead);
    const off = Math.random() * 6.283;
    horde.forEach((e, i) => {
      e.flank = off + (6.283 * i) / Math.max(1, horde.length);
      e.boost = 1.35;
      e.boostT = 6;
    });
    if (this.enemies.length < MAX_ALIVE - 3) {
      for (let i = 0; i < 3; i++) {
        const s = this.spawnEnemy("stut");
        s.flank = Math.random() * 6.283;
      }
    }
  }

  private updateEnemy(e: Enemy, dt: number) {
    const p = this.p;
    if (e.dead) return;
    e.flash = Math.max(0, e.flash - dt);
    if (e.spawnT > 0) {
      e.spawnT -= dt;
      return;
    }
    const dx = p.x - e.x, dy = p.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist, uy = dy / dist;
    e.atk -= dt;
    e.t -= dt;
    e.boostT -= dt;
    const boost = e.boostT > 0 ? e.boost : 1;

    // steering
    let sx = ux, sy = uy;
    if (e.flank !== null && dist > 180) {
      const gx = p.x + Math.cos(e.flank) * 230 - e.x, gy = p.y + Math.sin(e.flank) * 230 - e.y;
      const gm = Math.hypot(gx, gy) || 1;
      sx = gx / gm;
      sy = gy / gm;
    } else if (e.kind === "bers") {
      // broken predictive algorithm: leads the target, but the sign randomly flips
      const lx = p.x + p.vx * 0.45 * e.psign - e.x, ly = p.y + p.vy * 0.45 * e.psign - e.y;
      const lm = Math.hypot(lx, ly) || 1;
      sx = lx / lm;
      sy = ly / lm;
    }
    // facing (smooth)
    e.fx += (ux - e.fx) * Math.min(1, dt * 10);
    e.fy += (uy - e.fy) * Math.min(1, dt * 10);
    const fm = Math.hypot(e.fx, e.fy) || 1;
    e.fx /= fm;
    e.fy /= fm;
    // surge
    e.surgeT -= dt;
    if (e.surgeT <= 0) {
      const tbl = [0.4, 0.7, 1, 1, 1.4, 1.8, 2.2];
      e.surge = tbl[Math.floor(Math.random() * tbl.length)];
      e.surgeT = rnd(0.3, 1.1);
      e.psign = Math.random() > 0.25 ? 1 : -1;
    }
    // twitch
    e.jitT -= dt;
    if (e.jitT <= 0) {
      e.jitT = rnd(0.05, 0.12);
      const j = rnd(-1, 1) * 0.6 * e.base;
      e.jx = -sy * j;
      e.jy = sx * j;
    }

    let vx = 0, vy = 0;
    let bossWall = false;

    if (e.kind === "stut") {
      if (e.state === "hunt") {
        const sp = e.base * e.surge * boost;
        vx = sx * sp + e.jx;
        vy = sy * sp + e.jy;
        e.t2 -= dt;
        if (e.t2 <= 0 && dist > 120) {
          e.state = "tele";
          e.t = 0.16;
          e.bdx = sx;
          e.bdy = sy;
        }
      } else {
        // telegraph flicker, then blink
        if (e.t <= 0) {
          const ox = e.x, oy = e.y;
          e.x = clamp(e.x + e.bdx * 95, -HALF + 14, HALF - 14);
          e.y = clamp(e.y + e.bdy * 95, -HALF + 14, HALF - 14);
          this.ghosts.push({ x: ox, y: oy, r: 12, t: 0.3, max: 0.3, color: "#ff2a6d", a: 0.7 });
          this.ghosts.push({ x: (ox + e.x) / 2, y: (oy + e.y) / 2, r: 12, t: 0.22, max: 0.22, color: "#00e5ff", a: 0.5 });
          this.burst(ox, oy, 5, "#00e5ff", 140, 1);
          this.audio.blink();
          e.state = "hunt";
          e.t2 = rnd(0.7, 1.5);
        }
      }
    } else if (e.kind === "bers") {
      if (e.state === "shield") {
        vx = sx * e.base * 0.55 * boost;
        vy = sy * e.base * 0.55 * boost;
        if (dist < 150 || e.t <= 0) {
          e.shield = false;
          e.state = "frenzy";
          e.t = 3.2;
          e.dmg = 22;
          this.burst(e.x + e.fx * 26, e.y + e.fy * 26, 24, "#27e6ff", 340, 1);
          this.audio.shatter();
          this.audio.scream("bers");
          this.shake = Math.max(this.shake, 5);
          this.glitchT = 0.15;
        }
      } else if (e.state === "frenzy") {
        const wv = Math.sin(this.time * 30 + e.seed) * 0.5;
        let wx = sx - sy * wv, wy = sy + sx * wv;
        const wm = Math.hypot(wx, wy) || 1;
        wx /= wm;
        wy /= wm;
        vx = wx * e.base * 2.6 * boost;
        vy = wy * e.base * 2.6 * boost;
        if (e.t <= 0) {
          e.state = "stun";
          e.t = 1.1;
          e.dmg = 9;
        }
      } else if (e.state === "stun") {
        if (Math.random() < dt * 20) this.burst(e.x, e.y, 1, "#ffe14d", 160, 1);
        if (e.t <= 0) {
          e.state = "shield";
          e.t = 3.5;
          e.shield = true;
        }
      }
    } else if (e.kind === "crawl") {
      const sp = e.base * clamp(e.surge, 0.7, 1.8) * boost;
      vx = sx * sp + e.jx;
      vy = sy * sp + e.jy;
      if (Math.random() < dt * 4) this.audio.screech();
    } else if (e.kind === "boss") {
      if (e.state === "cmd") {
        const rad = clamp((dist - 360) / 120, -1, 1);
        const sgn = e.t2 > 0 ? 1 : -1;
        let mx = ux * rad + -uy * sgn, my = uy * rad + ux * sgn;
        const mm = Math.hypot(mx, my) || 1;
        mx /= mm;
        my /= mm;
        vx = mx * 150;
        vy = my * 150;
        if (e.t <= 0) {
          e.state = "tele";
          e.t = 0.95;
          e.bdx = ux;
          e.bdy = uy;
          this.audio.screech();
        }
        if (e.ghostT <= 0) {
          e.ghostT = 99;
          this.commandPulse(e);
        }
      } else if (e.state === "tele") {
        if (e.t > 0.38) {
          const nx = e.bdx + (ux - e.bdx) * 0.15, ny = e.bdy + (uy - e.bdy) * 0.15;
          const nm = Math.hypot(nx, ny) || 1;
          e.bdx = nx / nm;
          e.bdy = ny / nm;
        }
        if (Math.random() < dt * 10) this.audio.glitch();
        if (e.t <= 0) {
          e.state = "charge";
          e.t = 0.5;
          e.dmg = 45;
          this.audio.scream("boss");
          this.audio.subDrop();
        }
      } else if (e.state === "charge") {
        vx = e.bdx * 1400;
        vy = e.bdy * 1400;
        e.ghostT -= dt;
        if (e.ghostT <= 0) {
          e.ghostT = 0.03;
          this.ghosts.push({ x: e.x, y: e.y, r: e.r, t: 0.3, max: 0.3, color: "#ff2a6d", a: 0.5 });
        }
        if (e.t <= 0) {
          e.state = "recover";
          e.t = 1.4;
          e.dmg = 30;
        }
        bossWall = true;
      } else if (e.state === "recover") {
        if (Math.random() < dt * 25) this.burst(e.x - 30, e.y, 1, "#9aa7b8", 60, 1);
        if (e.t <= 0) {
          e.state = "cmd";
          e.t = 4.5;
          e.t2 = -e.t2 || 1;
          e.ghostT = 0;
        }
      }
    }

    // integrate
    e.kx *= Math.exp(-8 * dt);
    e.ky *= Math.exp(-8 * dt);
    const nx = e.x + (vx + e.kx) * dt, ny = e.y + (vy + e.ky) * dt;
    const lim = HALF - e.r;
    e.x = clamp(nx, -lim, lim);
    e.y = clamp(ny, -lim, lim);
    if (bossWall && (nx !== e.x || ny !== e.y)) {
      e.state = "recover";
      e.t = 2.1;
      e.dmg = 30;
      this.shake = 26;
      this.ab = 10;
      this.glitchT = 0.5;
      this.audio.subDrop();
      this.audio.crunch(true);
      this.burst(e.x, e.y, 40, "#ffe14d", 400, 1);
      this.rings.push({ x: e.x, y: e.y, r: 0, t: 0, dur: 0.6, color: "#ffe14d", w: 5 });
    }

    // contact attack
    if (e.atk <= 0 && e.state !== "stun" && e.state !== "recover" && e.state !== "tele" && dist < e.r + 13) {
      this.hurtPlayer(e.dmg, e.x, e.y);
      e.atk = 0.7;
    }
  }

  // ───────── render ─────────
  private glow(x: number, y: number, r: number, color: string, a = 1) {
    const ctx = this.ctx;
    ctx.globalAlpha = a;
    ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  private render(_dt: number) {
    const ctx = this.ctx;
    const { w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#020306";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    const sh = this.shake;
    ctx.translate(w / 2 - this.cam.x * this.zoom + rnd(-sh, sh), h / 2 - this.cam.y * this.zoom + rnd(-sh, sh));
    ctx.scale(this.zoom, this.zoom);

    ctx.drawImage(this.ground, -HALF, -HALF, ARENA, ARENA);
    // arena wall neon
    const pulse = 0.6 + Math.sin(this.time * 3) * 0.2;
    ctx.strokeStyle = `rgba(0,229,255,${pulse})`;
    ctx.lineWidth = 4;
    ctx.strokeRect(-HALF, -HALF, ARENA, ARENA);
    ctx.strokeStyle = "rgba(255,42,109,0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-HALF - 6, -HALF - 6, ARENA + 12, ARENA + 12);

    // boss telegraph lines
    for (const e of this.enemies) {
      if (e.kind === "boss" && e.state === "tele") {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(Math.atan2(e.bdy, e.bdx));
        const fl = 0.35 + (Math.floor(this.time * 24) % 2) * 0.3;
        ctx.fillStyle = `rgba(255,30,60,${fl * 0.45})`;
        ctx.fillRect(0, -e.r, 760, e.r * 2);
        ctx.fillStyle = `rgba(255,120,140,${fl})`;
        ctx.fillRect(0, -1.5, 760, 3);
        ctx.restore();
      }
    }

    // pickups
    for (const k of this.pickups) {
      this.glow(k.x, k.y, 28, "#5dff9a", 0.6);
      ctx.fillStyle = "#5dff9a";
      ctx.fillRect(k.x - 2.5, k.y - 8, 5, 16);
      ctx.fillRect(k.x - 8, k.y - 2.5, 16, 5);
    }

    // ghosts / afterimages
    for (const g of this.ghosts) {
      ctx.globalAlpha = (g.t / g.max) * g.a;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, 6.283);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const e of this.enemies) this.drawEnemy(e);
    if (this.mode !== "dead") this.drawPlayer();

    // aim line
    if (this.target && this.mode !== "dead") {
      ctx.strokeStyle = "rgba(0,229,255,0.12)";
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(this.p.x, this.p.y);
      ctx.lineTo(this.target.x, this.target.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const t = this.target;
      ctx.strokeStyle = "rgba(255,42,109,0.8)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(t.x - t.r - 4, t.y - t.r - 4, (t.r + 4) * 2, (t.r + 4) * 2);
    }

    // bullets
    ctx.globalCompositeOperation = "lighter";
    for (const b of this.bullets) {
      const col = b.crit ? "#ff5cf0" : b.kind === "pulse" ? "#4df2ff" : "#ffae00";
      ctx.strokeStyle = col;
      ctx.lineWidth = b.kind === "pulse" ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.035, b.y - b.vy * 0.035);
      ctx.stroke();
      this.glow(b.x, b.y, 10, b.crit ? "#ff5cf0" : b.kind === "pulse" ? "#00e5ff" : "#ff9900", 0.8);
    }
    // beams
    for (const b of this.beams) {
      const a = b.t / b.max;
      if (b.kind === "rail") {
        ctx.strokeStyle = `rgba(0,229,255,${a * 0.6})`;
        ctx.lineWidth = 16 * a;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${a})`;
        ctx.lineWidth = 4 * a;
        ctx.stroke();
      } else {
        ctx.strokeStyle = `rgba(190,120,255,${a})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        const segs = 6;
        for (let i = 1; i < segs; i++) {
          const f = i / segs;
          ctx.lineTo(b.x1 + (b.x2 - b.x1) * f + rnd(-12, 12), b.y1 + (b.y2 - b.y1) * f + rnd(-12, 12));
        }
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${a})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    // rings
    for (const r of this.rings) {
      const f = r.t / r.dur;
      const rad = (r.color === "#b6ff00" ? 95 : this.p.empR + 40) * (1 - Math.pow(1 - f, 3));
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - f;
      ctx.lineWidth = r.w * (1 - f) + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad * (r.dur > 1 ? 3 : 1), 0, 6.283);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // particles
    for (const q of this.parts) {
      const a = clamp(q.life / q.max, 0, 1);
      if (q.kind === 0) continue;
      ctx.globalAlpha = a;
      if (q.kind === 1) {
        ctx.strokeStyle = q.color;
        ctx.lineWidth = q.size;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(q.x - q.vx * 0.04, q.y - q.vy * 0.04);
        ctx.stroke();
      } else this.glow(q.x, q.y, q.size * 4, q.color, a);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    for (const q of this.parts) {
      if (q.kind !== 0) continue;
      ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x, q.y, q.size, q.size);
    }
    ctx.globalAlpha = 1;
    // popups
    ctx.font = "700 14px ui-monospace, monospace";
    ctx.textAlign = "center";
    for (const q of this.popups) {
      ctx.globalAlpha = clamp(q.t * 2, 0, 1);
      ctx.fillStyle = q.color;
      ctx.fillText(q.text, q.x, q.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // ───── post: chromatic aberration ─────
    const baseAb = this.p.hp < this.p.maxHp * 0.3 && this.mode !== "dead" ? 1.5 + Math.sin(this.time * 10) : 0.5;
    const abv = Math.max(this.ab, baseAb);
    if (abv > 0.6) this.chromatic(abv);
    // slice tearing
    if (this.glitchT > 0) this.tear();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.flashRed > 0) {
      ctx.fillStyle = `rgba(255,0,40,${this.flashRed * 0.35})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (this.flashWhite > 0) {
      ctx.fillStyle = `rgba(160,240,255,${this.flashWhite * 0.4})`;
      ctx.fillRect(0, 0, w, h);
    }
    this.drawHud();

    // scanlines + static + vignette
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.scan) {
      ctx.fillStyle = this.scan;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    if (this.noisePat) {
      if (this.frame % 3 === 0) this.refreshNoise();
      ctx.globalAlpha = 0.035 + (this.glitchT > 0 ? 0.12 : 0) + (this.ab > 3 ? 0.05 : 0);
      ctx.translate(Math.floor(rnd(0, 96)), Math.floor(rnd(0, 96)));
      ctx.fillStyle = this.noisePat;
      ctx.globalCompositeOperation = "overlay";
      ctx.fillRect(-96, -96, this.canvas.width + 96, this.canvas.height + 96);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.drawImage(this.vignette, 0, 0, this.canvas.width, this.canvas.height);
  }

  private chromatic(px: number) {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    const s = this.snap.getContext("2d")!;
    const c = this.chan.getContext("2d")!;
    s.globalCompositeOperation = "copy";
    s.drawImage(this.canvas, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const d = px * this.dpr;
    const chans: [string, number, number][] = [
      ["#ff0000", -d, 0],
      ["#00ff00", 0, 0],
      ["#0000ff", d, d * 0.3],
    ];
    ctx.globalCompositeOperation = "lighter";
    for (const [col, ox, oy] of chans) {
      c.globalCompositeOperation = "copy";
      c.drawImage(this.snap, 0, 0);
      c.globalCompositeOperation = "multiply";
      c.fillStyle = col;
      c.fillRect(0, 0, W, H);
      ctx.drawImage(this.chan, ox, oy);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private tear() {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const y = Math.floor(rnd(0, H));
      const hh = Math.floor(rnd(4, 40) * this.dpr);
      const dx = Math.floor(rnd(-40, 40) * this.dpr * Math.min(1, this.glitchT * 3 + 0.2));
      ctx.drawImage(this.canvas, 0, y, W, hh, dx, y, W, hh);
      if (Math.random() < 0.3) {
        ctx.fillStyle = Math.random() < 0.5 ? "rgba(255,0,100,0.25)" : "rgba(0,255,255,0.2)";
        ctx.fillRect(0, y, W, Math.max(1, hh * 0.15));
      }
    }
  }

  // ───────── entity drawing ─────────
  private drawPlayer() {
    const ctx = this.ctx;
    const p = this.p;
    const a = Math.atan2(p.ay, p.ax);
    ctx.globalCompositeOperation = "lighter";
    this.glow(p.x, p.y, 70, "#0088ff", 0.35);
    ctx.globalCompositeOperation = "source-over";
    if (p.iframes > 0 && Math.floor(this.time * 30) % 2 === 0) ctx.globalAlpha = 0.45;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);
    // barrels
    ctx.fillStyle = "#cfd8e6";
    ctx.fillRect(8, -8, 17, 4);
    ctx.fillRect(8, 4, 17, 4);
    ctx.fillStyle = "#00e5ff";
    ctx.fillRect(22, -8, 3, 4);
    ctx.fillRect(22, 4, 3, 4);
    // chassis
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 + Math.PI / 6;
      ctx.lineTo(Math.cos(ang) * 16, Math.sin(ang) * 16);
    }
    ctx.closePath();
    const gr = ctx.createLinearGradient(-14, -14, 14, 14);
    gr.addColorStop(0, "#e9eef7");
    gr.addColorStop(1, "#6b7789");
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#10151f";
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = `rgba(0,229,255,${0.7 + Math.sin(this.time * 8) * 0.3})`;
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(-8, -10);
    ctx.moveTo(-14, 6);
    ctx.lineTo(-8, 10);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
    if (this.muzzle > 0) {
      ctx.globalCompositeOperation = "lighter";
      this.glow(p.x + p.ax * 28, p.y + p.ay * 28, 26, "#ffe9a0", this.muzzle * 14);
      ctx.globalCompositeOperation = "source-over";
    }
    // dash readiness ring
    if (p.slow > 0) {
      ctx.strokeStyle = "#b6ff00";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 22 + Math.sin(this.time * 30) * 2, 0, 6.283);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private drawEnemy(e: Enemy) {
    const ctx = this.ctx;
    const a = Math.atan2(e.fy, e.fx);
    const t = this.time;
    let ox = 0, oy = 0;
    // constant digital twitch
    if (Math.random() < 0.15) {
      ox = rnd(-1.5, 1.5);
      oy = rnd(-1.5, 1.5);
    }
    ctx.save();
    ctx.translate(e.x + ox, e.y + oy);
    if (e.spawnT > 0) ctx.globalAlpha = Math.random() < 0.5 ? 0.15 : 0.7;
    const f = e.flash > 0;

    if (e.kind === "stut") {
      const tele = e.state === "tele";
      const pass: [number, number, string | null][] = tele
        ? [[-5, 0, "#ff2a6d"], [5, 0, "#00e5ff"], [0, 0, null]]
        : [[0, 0, null]];
      ctx.rotate(a);
      for (const [dx, dy, mono] of pass) {
        ctx.save();
        ctx.translate(dx, dy);
        if (mono) ctx.globalAlpha = 0.6;
        const body = mono || (f ? "#fff" : "#34453b");
        const limb = mono || (f ? "#fff" : "#52665a");
        ctx.strokeStyle = limb;
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        const sw = Math.sin(t * 28 + e.seed) * 3;
        ctx.beginPath();
        ctx.moveTo(3, -9);
        ctx.lineTo(17, -6 + sw);
        ctx.moveTo(3, 9);
        ctx.lineTo(17, 6 - sw);
        ctx.stroke();
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(0, 0, 8, 13, 0, 0, 6.283);
        ctx.fill();
        ctx.fillStyle = mono || (f ? "#fff" : "#6f8275");
        ctx.beginPath();
        ctx.arc(4, 0, 6, 0, 6.283);
        ctx.fill();
        if (!mono) {
          ctx.fillStyle = "#00e5ff";
          ctx.fillRect(-7, -1, 9, 1.8);
          ctx.fillStyle = "#ff1e3c";
          ctx.fillRect(7, -3.5, 2.5, 2);
          ctx.fillRect(7, 1.5, 2.5, 2);
        }
        ctx.restore();
      }
    } else if (e.kind === "bers") {
      ctx.rotate(a);
      const frenzy = e.state === "frenzy";
      if (frenzy) {
        ctx.globalCompositeOperation = "lighter";
        this.glow(0, 0, 55, "#ff1e3c", 0.55);
        ctx.globalCompositeOperation = "source-over";
        ctx.translate(rnd(-1.5, 1.5), rnd(-1.5, 1.5));
      }
      const arm = frenzy ? 8 : 0;
      ctx.strokeStyle = f ? "#fff" : "#3a4350";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(2, -16);
      ctx.lineTo(22 + arm, -10 + Math.sin(t * 26 + e.seed) * 4 * (frenzy ? 1 : 0));
      ctx.moveTo(2, 16);
      ctx.lineTo(22 + arm, 10 - Math.sin(t * 26 + e.seed) * 4 * (frenzy ? 1 : 0));
      ctx.stroke();
      ctx.fillStyle = f ? "#fff" : "#4b5666";
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 20, 0, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = f ? "#fff" : "#6b788e";
      ctx.beginPath();
      ctx.arc(1, -18, 8, 0, 6.283);
      ctx.arc(1, 18, 8, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = f ? "#fff" : "#22262e";
      ctx.beginPath();
      ctx.arc(8, 0, 7.5, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = frenzy ? "#ff1e3c" : "#ffb300";
      ctx.fillRect(10, -4, 3, 8);
      ctx.strokeStyle = "#00e5ff";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-8, -10);
      ctx.lineTo(-2, -4);
      ctx.lineTo(-8, 4);
      ctx.lineTo(-2, 10);
      ctx.stroke();
      if (e.shield) {
        ctx.strokeStyle = "rgba(39,230,255,0.95)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 32, -1.05, 1.05);
        ctx.stroke();
        ctx.strokeStyle = "rgba(39,230,255,0.3)";
        ctx.lineWidth = 14;
        ctx.stroke();
        ctx.strokeStyle = "rgba(180,250,255,0.7)";
        ctx.lineWidth = 1;
        for (let i = -3; i <= 3; i++) {
          const aa = i * 0.3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(aa) * 26, Math.sin(aa) * 26);
          ctx.lineTo(Math.cos(aa) * 34, Math.sin(aa) * 34);
          ctx.stroke();
        }
      }
      if (e.hp < e.maxHp) {
        ctx.rotate(-a);
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(-18, -34, 36, 4);
        ctx.fillStyle = "#ff2a6d";
        ctx.fillRect(-18, -34, 36 * (e.hp / e.maxHp), 4);
      }
    } else if (e.kind === "crawl") {
      ctx.rotate(a);
      const sw = Math.sin(t * 34 + e.seed) * 8;
      ctx.strokeStyle = f ? "#fff" : "#5a3d52";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(4, -6);
      ctx.lineTo(17, -9 + sw);
      ctx.moveTo(4, 6);
      ctx.lineTo(17, 9 - sw);
      ctx.stroke();
      // spine wire tail
      ctx.strokeStyle = "#b6ff00";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.quadraticCurveTo(-14, Math.sin(t * 30) * 5, -20, Math.sin(t * 22) * 6);
      ctx.stroke();
      ctx.fillStyle = f ? "#fff" : "#3e2a3a";
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 8, 0, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = f ? "#fff" : "#7a5f70";
      ctx.beginPath();
      ctx.arc(9, 0, 5, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = "#ff1e3c";
      ctx.fillRect(11, -3, 2, 2);
      ctx.fillRect(11, 1, 2, 2);
      // cooling fan
      ctx.save();
      ctx.translate(-3, 0);
      ctx.globalCompositeOperation = "lighter";
      this.glow(0, 0, 18, "#ff9900", 0.6);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#16181d";
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, 6.283);
      ctx.fill();
      ctx.rotate(t * 40);
      ctx.fillStyle = "#ffb000";
      for (let i = 0; i < 4; i++) {
        ctx.rotate(1.5708);
        ctx.fillRect(0.5, -1.5, 6, 3);
      }
      ctx.restore();
    } else {
      this.drawBoss(e, a, f);
    }
    ctx.restore();
  }

  private drawBoss(e: Enemy, a: number, f: boolean) {
    const ctx = this.ctx;
    const t = this.time;
    ctx.globalCompositeOperation = "lighter";
    const hot = e.state === "tele" || e.state === "charge";
    this.glow(0, 0, 120, hot ? "#ff1e3c" : "#00aaff", hot ? 0.5 : 0.28);
    ctx.globalCompositeOperation = "source-over";
    ctx.rotate(a);
    if (e.state === "recover") ctx.translate(rnd(-1, 1), rnd(-1, 1));
    // server racks
    for (let i = -1; i <= 1; i++) {
      const y = i * 20;
      ctx.fillStyle = f ? "#fff" : "#1b1f27";
      ctx.fillRect(-52, y - 9, 26, 18);
      ctx.strokeStyle = "#00e5ff";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-52, y - 9, 26, 18);
      for (let k = 0; k < 4; k++) {
        const on = Math.sin(t * (6 + k * 2.3) + i + e.seed) > 0;
        ctx.fillStyle = on ? ["#00ff9c", "#00e5ff", "#ff2a6d", "#ffe14d"][k] : "#223";
        ctx.fillRect(-49 + k * 6, y - 5, 3.5, 3);
        ctx.fillRect(-49 + k * 6, y + 1, 3.5, 3);
      }
      ctx.strokeStyle = "#00e5ff";
      ctx.beginPath();
      ctx.moveTo(-26, y);
      ctx.quadraticCurveTo(-18, y * 0.5, -8, y * 0.4);
      ctx.stroke();
    }
    // fists / arms
    ctx.strokeStyle = f ? "#fff" : "#343b47";
    ctx.lineWidth = 16;
    ctx.lineCap = "round";
    const lunge = e.state === "charge" ? 10 : Math.sin(t * 4) * 3;
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.lineTo(30 + lunge, -34);
    ctx.moveTo(0, 30);
    ctx.lineTo(30 + lunge, 34);
    ctx.stroke();
    ctx.fillStyle = f ? "#fff" : "#4a5362";
    ctx.beginPath();
    ctx.arc(34 + lunge, -34, 11, 0, 6.283);
    ctx.arc(34 + lunge, 34, 11, 0, 6.283);
    ctx.fill();
    // torso
    ctx.fillStyle = f ? "#fff" : "#2a303b";
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 40, 0, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = hot ? "#ff1e3c" : "#00e5ff";
    ctx.lineWidth = 2;
    ctx.stroke();
    // head
    ctx.fillStyle = f ? "#fff" : "#161a20";
    ctx.beginPath();
    ctx.arc(24, 0, 13, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = "#ff1e3c";
    ctx.fillRect(31, -7, 3, 3);
    ctx.fillRect(31, -1.5, 3, 3);
    ctx.fillRect(31, 4, 3, 3);
    // spine lines
    ctx.strokeStyle = "rgba(0,229,255,0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-24, -22);
    ctx.lineTo(8, -10);
    ctx.lineTo(-10, 0);
    ctx.lineTo(8, 10);
    ctx.lineTo(-24, 22);
    ctx.stroke();
    if (e.state === "cmd") {
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(0,229,255,${0.3 + Math.sin(t * 6) * 0.2})`;
      ctx.beginPath();
      ctx.arc(0, 0, 58 + Math.sin(t * 5) * 4, 0, 6.283);
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    }
  }

  // ───────── HUD ─────────
  private text(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", glitch = false) {
    const ctx = this.ctx;
    ctx.font = `800 ${size}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    if (glitch) {
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,0,80,0.8)";
      ctx.fillText(s, x - 3 + rnd(-1, 1), y);
      ctx.fillStyle = "rgba(0,229,255,0.8)";
      ctx.fillText(s, x + 3 + rnd(-1, 1), y);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  private drawHud() {
    const ctx = this.ctx;
    const { w, h } = this;
    const p = this.p;
    const pad = 14;

    // HP
    const bw = Math.min(220, w * 0.5);
    const frac = p.hp / p.maxHp;
    ctx.fillStyle = "rgba(0,10,20,0.7)";
    ctx.fillRect(pad, pad, bw, 16);
    ctx.fillStyle = frac < 0.3 ? (Math.floor(this.time * 8) % 2 ? "#ff1e3c" : "#a00") : "#00e5ff";
    ctx.fillRect(pad, pad, bw * frac, 16);
    ctx.strokeStyle = "rgba(0,229,255,0.8)";
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 0.5, pad + 0.5, bw, 16);
    this.text(`INTEGRITY ${Math.ceil(p.hp)}/${p.maxHp}`, pad + 6, pad + 12.5, 11, "#001018");

    const W = WAVES[Math.min(this.wave, WAVES.length) - 1];
    const left = this.enemies.length + Math.max(0, W.n - this.spawned);
    this.text(`WAVE ${this.wave}/${WAVES.length}`, pad, pad + 38, 14, "#e8faff");
    this.text(`HOSTILES ${left}`, pad, pad + 54, 11, "#ff5c8a");
    const mm = Math.floor(this.time / 60), ss = Math.floor(this.time % 60);
    this.text(`T+${mm}:${ss.toString().padStart(2, "0")}`, pad, pad + 70, 11, "#7fa0b0");
    // weapon chips
    let wy = pad + 88;
    for (const wp of this.weapons) {
      this.text(`${WEAPONS[wp.id].icon} ${WEAPONS[wp.id].name} L${wp.lvl}`, pad, wy, 10, "#4df2ff");
      wy += 13;
    }

    // score (right)
    this.text(String(this.score).padStart(6, "0"), w - pad, 90, 20, "#ffe14d", "right");
    if (this.combo > 1) this.text(`CHAIN x${this.combo}`, w - pad, 108, 12, "#ff5cf0", "right", this.combo % 5 === 0);

    // boss bar
    const boss = this.enemies.find((e) => e.kind === "boss");
    if (boss) {
      const bwid = Math.min(420, w - 40);
      const bx = w / 2 - bwid / 2;
      const by = h > 500 ? 22 : 50;
      this.text("// NETWORK MIND //", w / 2, by - 4, 12, "#ff2a6d", "center", true);
      ctx.fillStyle = "rgba(20,0,10,0.8)";
      ctx.fillRect(bx, by, bwid, 10);
      ctx.fillStyle = "#ff2a6d";
      ctx.fillRect(bx, by, bwid * Math.max(0, boss.hp / boss.maxHp), 10);
      ctx.strokeStyle = "#ff2a6d";
      ctx.strokeRect(bx + 0.5, by + 0.5, bwid, 10);
    }

    // left joystick
    if (this.joyId !== null) {
      ctx.strokeStyle = "rgba(0,229,255,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.joyO.x, this.joyO.y, 62, 0, 6.283);
      ctx.stroke();
      ctx.fillStyle = "rgba(0,229,255,0.35)";
      ctx.beginPath();
      ctx.arc(this.joyT.x, this.joyT.y, 26, 0, 6.283);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,229,255,0.9)";
      ctx.stroke();
    }
    // right horizontal joystick
    if (this.rightJoyId !== null) {
      ctx.strokeStyle = "rgba(255,42,109,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.rightJoyO.x, this.rightJoyO.y, 62, 0, 6.283);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,42,109,0.35)";
      ctx.beginPath();
      ctx.arc(this.rightJoyT.x, this.rightJoyT.y, 26, 0, 6.283);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,42,109,0.9)";
      ctx.stroke();
    } else if (this.hintT > 0 || this.time < 1) {
      ctx.strokeStyle = `rgba(0,229,255,${0.15 + Math.sin(this.time * 4) * 0.08})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(86, h - 104, 56, 0, 6.283);
      ctx.stroke();
      ctx.setLineDash([]);
      this.text("DRAG TO MOVE", 86, h - 98, 10, "rgba(160,240,255,0.5)", "center");
    }

    // dash button
    const b = this.dashBtn();
    const ready = p.dashCd <= 0;
    ctx.fillStyle = ready ? "rgba(0,229,255,0.16)" : "rgba(10,20,30,0.6)";
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = ready ? "#00e5ff" : "rgba(0,229,255,0.35)";
    ctx.lineWidth = ready ? 3 : 2;
    ctx.stroke();
    if (!ready) {
      ctx.strokeStyle = "#ff2a6d";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r - 6, -Math.PI / 2, -Math.PI / 2 + 6.283 * (1 - p.dashCd / p.dashCdMax));
      ctx.stroke();
    } else {
      ctx.globalCompositeOperation = "lighter";
      this.glow(b.x, b.y, b.r * 1.6, "#00e5ff", 0.25 + Math.sin(this.time * 5) * 0.1);
      ctx.globalCompositeOperation = "source-over";
    }
    this.text("⚡", b.x, b.y + 4, 22, ready ? "#e8faff" : "rgba(200,230,240,0.4)", "center");
    this.text("EMP DASH", b.x, b.y + 22, 9, ready ? "#7df9ff" : "rgba(160,200,210,0.4)", "center");

    // banner
    if (this.mode === "banner") {
      const W2 = WAVES[this.wave - 1];
      const al = clamp(Math.min(this.bannerT, 2.4 - this.bannerT) * 3, 0, 1);
      ctx.globalAlpha = al;
      this.text(`WAVE ${this.wave}`, w / 2, h * 0.3, Math.min(48, w / 9), "#ffffff", "center", true);
      this.text(W2.title, w / 2, h * 0.3 + 26, Math.min(15, w / 24), "#ff5c8a", "center");
      ctx.globalAlpha = 1;
    }
    if (this.paused) {
      ctx.fillStyle = "rgba(0,0,10,0.6)";
      ctx.fillRect(0, 0, w, h);
      this.text("// PAUSED //", w / 2, h / 2, 28, "#00e5ff", "center", true);
    }
    if (this.mode === "winning") this.text("NETWORK COLLAPSE", w / 2, h * 0.35, Math.min(36, w / 10), "#00e5ff", "center", true);
    if (this.mode === "dead") this.text("SIGNAL LOST", w / 2, h * 0.4, Math.min(44, w / 9), "#ff1e3c", "center", true);
  }
}
