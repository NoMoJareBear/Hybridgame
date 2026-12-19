import { useState } from "react";
import playerGd from "../../godot/player.gd?raw";
import joystickGd from "../../godot/virtual_joystick.gd?raw";
import bulletGd from "../../godot/nexus_bullet.gd?raw";
import zombieGd from "../../godot/syn_zombie.gd?raw";
import mindGd from "../../godot/network_mind.gd?raw";

const FILES = [
  { id: "player.gd", label: "player.gd", note: "Movement · auto-target · fire · Overclock Dash / EMP", src: playerGd },
  { id: "virtual_joystick.gd", label: "virtual_joystick.gd", note: "Floating single-thumb joystick", src: joystickGd },
  { id: "nexus_bullet.gd", label: "nexus_bullet.gd", note: "Piercing projectile", src: bulletGd },
  { id: "syn_zombie.gd", label: "syn_zombie.gd", note: "Hunt · twitch · speed-burst AI for Stutterer / Berserker / Crawler", src: zombieGd },
  { id: "network_mind.gd", label: "network_mind.gd", note: "Mini-boss: flank orders + supersonic charge", src: mindGd },
];

const TABS = [{ id: "engine", label: "ENGINE" }, { id: "loop", label: "CORE LOOP" }, ...FILES.map((f) => ({ id: f.id, label: f.label }))];

function Code({ src }: { src: string }) {
  const lines = src.split("\n");
  return (
    <pre className="text-[11px] sm:text-xs leading-relaxed overflow-x-auto bg-black/60 border border-cyan-900/60 p-3 rounded">
      {lines.map((l, i) => {
        const trimmed = l.trimStart();
        let cls = "text-cyan-100/90";
        if (trimmed.startsWith("#")) cls = "text-emerald-400/70";
        else if (/^(func|class_name|extends|signal|enum|@export|@onready|var|const)\b/.test(trimmed)) cls = "text-fuchsia-300";
        return (
          <div key={i} className={cls}>
            <span className="select-none text-slate-600 inline-block w-8 text-right mr-3">{i + 1}</span>
            {l || " "}
          </div>
        );
      })}
    </pre>
  );
}

function H({ children }: { children: React.ReactNode }) {
  return <h3 className="text-cyan-300 font-bold tracking-widest text-sm mt-6 mb-2">// {children}</h3>;
}

function Engine() {
  return (
    <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
      <div className="border border-cyan-400/50 bg-cyan-400/5 p-4 rounded">
        <div className="text-xs text-cyan-400 tracking-widest">VERDICT</div>
        <div className="text-xl font-black text-white mt-1">Godot 4.3+ (2D, Compatibility renderer) — GDScript</div>
        <p className="mt-2">
          For a 3–7 minute top-down horde shooter that must ship to Android/iOS fast, Godot wins on iteration speed, build size and cost. Unity is only the better call if you need its
          ad/IAP/analytics stack on day one or plan to push 1,500+ simultaneous entities.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[520px]">
          <thead>
            <tr className="text-left text-cyan-300">
              <th className="p-2 border border-cyan-900">Criteria</th>
              <th className="p-2 border border-cyan-900">Godot 4</th>
              <th className="p-2 border border-cyan-900">Unity (6 / 2022 LTS)</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Empty-project APK", "≈ 25–35 MB (export template) — can be trimmed to ~15 MB", "≈ 45–70 MB (IL2CPP, URP 2D)"],
              ["Editor cold start / iteration", "Seconds. Scene hot-reload, no domain-reload wait", "10–40 s domain reloads on script change"],
              ["2D top-down workflow", "First-class 2D nodes, pixel-perfect, built-in TileMap, Area2D, Shaders", "Good, but 2D lives on top of a 3D-first pipeline"],
              ["Horde scale (100–500 enemies)", "Easy with groups + object pooling; use MultiMeshInstance2D / RenderingServer for 1000+", "Excellent: DOTS/ECS & Jobs scale to 10k+ (more complexity)"],
              ["Mobile deploy", "One-click Android export; iOS via Xcode project export", "Mature pipelines, Cloud Build, device simulator"],
              ["Monetization / SDKs", "Community plugins (AdMob, Play Billing, Firebase) — more manual setup", "Official + vast SDK ecosystem (Unity Ads, IAP, Analytics)"],
              ["Cost / licensing", "MIT, free, no runtime fees, full source", "Free tier w/ revenue caps; Pro seat fees; licensing-policy risk"],
              ["Language", "GDScript (Python-like, very fast to prototype) or C#", "C# (stronger tooling, static typing everywhere)"],
              ["Glitch/CRT post-FX", "Canvas-item shaders (GLSL-like) — chromatic aberration in ~15 lines", "Shader Graph / URP Renderer Features (more setup)"],
            ].map((r) => (
              <tr key={r[0]} className="align-top">
                <td className="p-2 border border-cyan-900/70 text-white font-semibold">{r[0]}</td>
                <td className="p-2 border border-cyan-900/70">{r[1]}</td>
                <td className="p-2 border border-cyan-900/70">{r[2]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H>MOBILE PERFORMANCE CHECKLIST (GODOT)</H>
      <ul className="list-disc ml-5 space-y-1">
        <li><b className="text-white">Renderer:</b> Compatibility (OpenGL ES 3) for the widest Android coverage; Mobile (Vulkan) only if you need heavy shaders.</li>
        <li><b className="text-white">Pool everything:</b> bullets, particles, enemies. Pre-instantiate 150 zombies, toggle <code>process_mode</code> + visibility instead of <code>queue_free()</code>.</li>
        <li><b className="text-white">Physics layers:</b> bullets scan only the Enemy layer; enemies collide with Player + Walls only (not each other — use soft separation steering instead).</li>
        <li><b className="text-white">Horde AI tick:</b> stagger target lookups (every 3rd frame per enemy) and cache <code>get_nodes_in_group</code> in a manager once per frame.</li>
        <li><b className="text-white">Glitch FX:</b> one full-screen <code>ColorRect</code> with a canvas_item shader (RGB split, scanlines, slice tear) driven by a <code>glitch_amount</code> uniform tweened on hits/EMP.</li>
        <li><b className="text-white">Audio:</b> author the darksynth in stems (drums / bass / guitar / lead) and fade layers in per wave through an AudioStreamSynchronized — matches the wave-intensity curve.</li>
        <li><b className="text-white">Input:</b> turn on <i>Emulate Mouse From Touch</i> off, handle <code>InputEventScreenTouch/Drag</code> directly (as in the joystick script), and enable <code>double_tap</code> events for the dash.</li>
        <li><b className="text-white">Targets:</b> 60 fps on a ~2019 mid-range phone with 80 enemies, 200 projectiles, 400 particles; cap DPR/viewport scale to 0.75 on low-end devices.</li>
      </ul>

      <H>PROJECT SETUP</H>
      <pre className="text-xs bg-black/60 border border-cyan-900/60 p-3 rounded overflow-x-auto text-cyan-100/90">{`res://
 ├─ scenes/   main.tscn · nexus7.tscn · syn_zombie.tscn · network_mind.tscn · bullet.tscn · hud.tscn
 ├─ scripts/  player.gd · virtual_joystick.gd · nexus_bullet.gd · syn_zombie.gd · network_mind.gd
 ├─ shaders/  glitch_post.gdshader
 └─ audio/    stems/ · sfx/

Project Settings
  display/window/stretch/mode = canvas_items      display/window/handheld/orientation = landscape (or portrait)
  rendering/renderer/rendering_method.mobile = gl_compatibility
Physics layers: 1 World · 2 Player · 3 Enemy · 4 PlayerBullet
Groups: "player", "enemies"        Input actions: move_left/right/up/down, dash`}</pre>
    </div>
  );
}

function Loop() {
  const Row = ({ a, b }: { a: string; b: string }) => (
    <tr className="align-top">
      <td className="p-2 border border-cyan-900/70 text-white font-semibold whitespace-nowrap">{a}</td>
      <td className="p-2 border border-cyan-900/70">{b}</td>
    </tr>
  );
  return (
    <div className="text-sm text-slate-300 leading-relaxed space-y-3">
      <H>RUN STRUCTURE (≈ 4–6 MIN)</H>
      <pre className="text-xs bg-black/60 border border-cyan-900/60 p-3 rounded overflow-x-auto text-cyan-100/90">{`DEPLOY → WAVE 1 (40s) → CHIPSET DRAFT → WAVE 2 (48s) → DRAFT → WAVE 3 (52s) → DRAFT
       → WAVE 4 (55s) → DRAFT → WAVE 5: NETWORK MIND (55s) → NETWORK COLLAPSE (victory)
Death = run ends (score, kills, time, wave reached).  Every cleared wave also repairs 25% integrity.`}</pre>

      <H>THE 5-SECOND LOOP</H>
      <p>Drag to kite → weapons auto-lock the closest threat (crawlers get priority) → crowds bunch up → fire Overclock Dash (i-frames + EMP shockwave) to blow a hole in the ring → repeat. The only skill inputs are <b className="text-white">positioning</b> and <b className="text-white">dash timing</b>, so one thumb is enough.</p>

      <H>ENEMY ROSTER</H>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[520px]">
          <tbody>
            <Row a="Frame-Stutterer" b="Swarmer. Erratic twitch + speed surges. Flickers (RGB split) for 0.16 s, then blinks 95 px toward you. Fragile — pulse/arc food." />
            <Row a="Tactical Berserker" b="Tank. Cyan kinetic shield blocks ~88% of frontal damage while it walks in with a broken lead-the-target algorithm. Shield shatters at 150 px → 3.2 s frenzy → 1.1 s overheated stun (+50% damage). Flank it, rail it, or EMP-knock it." />
            <Row a="Overclocked Crawler" b="Torso-only, 1.6× speed, spinning exposed fan. Explodes into a corrupted static EMP (12 dmg + 2 s slow to you, 25 dmg to nearby zombies) — pop them at range to chain-kill the horde." />
            <Row a="The Network Mind" b="Wave 5 boss. Command pulse = whole horde gets +35% speed and ring-flank slots around you + 3 reinforcements. Then plants, paints a red charge lane (tracks you, locks in last 0.4 s), supersonic charge for 45 dmg. Wall-slam = long vulnerable stun. Death collapses the whole network." />
          </tbody>
        </table>
      </div>

      <H>WEAPONS (ALL AUTO-FIRE, STACKABLE, MAX L5)</H>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[520px]">
          <tbody>
            <Row a="Pulse Rifle (start)" b="Rapid bolts. L3 twin-shot, L5 triple-shot. Reliable single-target DPS." />
            <Row a="Scatter Arc" b="Short-range flechette cone; +1 pellet per level. Great vs. Stutter swarms." />
            <Row a="Rail Lance" b="Hitscan beam that pierces the entire line. Best vs. shielded Berserkers from the side and vs. the Mind." />
            <Row a="Arc Cascade" b="Chain lightning (+1 jump per level) — crowd control that ignores positioning." />
          </tbody>
        </table>
      </div>

      <H>CHIPSET DRAFT (BETWEEN WAVES — PICK 1 OF 3)</H>
      <ul className="list-disc ml-5 space-y-1">
        <li><b className="text-white">Offense:</b> Overvolt Core (+18% dmg), Clock Boost (+15% rate), Predictive Targeting (+10% crit, crit = ×2.5 + sub-bass drop), AP Rounds (+1 pierce).</li>
        <li><b className="text-white">Survival:</b> Titanium Plating (+30 max HP), Self-Repair Loop (+1.2 HP/s), Siphon Protocol (heal per 4 kills), Emergency Nanobots (full repair — only offered when hurt).</li>
        <li><b className="text-white">Mobility / Utility:</b> Servo Tuning (+10% speed), Capacitor Bank (−20% dash cooldown), Wide-band EMP (+30% radius & damage).</li>
        <li>A weapon card is offered ~85% of the time, so builds diverge: <i>crit-rail sniper</i>, <i>arc-EMP crowd breaker</i>, <i>scatter berserk-hunter</i>.</li>
      </ul>

      <H>DIFFICULTY & FEEL LEVERS</H>
      <ul className="list-disc ml-5 space-y-1">
        <li>Enemy HP scales +10% per wave; spawn rate is quota-based, with an anti-lull trigger (&lt; 5 alive → spawn fast).</li>
        <li>Hit-feedback stack: screen shake, chromatic aberration spike, slice-tear, noise burst, bone-crunch SFX, <i>sub-bass drop on crits and heavy kills</i>.</li>
        <li>Dynamic music: kick/hats/lead layers fade in with wave intensity; boss wave goes full double-kick.</li>
      </ul>
    </div>
  );
}

export default function Dossier({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState("engine");
  const file = FILES.find((f) => f.id === tab);
  const [copied, setCopied] = useState(false);
  return (
    <div className="fixed inset-0 z-50 bg-[#03050a]/95 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-900/70">
        <div>
          <div className="text-cyan-300 font-black tracking-[0.25em] text-sm">TECH DOSSIER</div>
          <div className="text-[10px] text-slate-500 tracking-widest">NEXUS-7 // PRODUCTION NOTES + GODOT 4 STARTER</div>
        </div>
        <button onClick={onClose} className="px-3 py-1.5 border border-fuchsia-500 text-fuchsia-300 text-xs tracking-widest hover:bg-fuchsia-500/20">CLOSE ✕</button>
      </div>
      <div className="flex gap-1 overflow-x-auto px-3 pt-2 border-b border-cyan-900/50">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`whitespace-nowrap px-3 py-2 text-xs tracking-wider border-b-2 ${tab === t.id ? "border-cyan-400 text-cyan-300 bg-cyan-400/10" : "border-transparent text-slate-500 hover:text-slate-300"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-4 max-w-5xl w-full mx-auto">
        {tab === "engine" && <Engine />}
        {tab === "loop" && <Loop />}
        {file && (
          <div>
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="text-xs text-slate-400">{file.note}</div>
              <button
                className="shrink-0 px-3 py-1 border border-cyan-500 text-cyan-300 text-xs hover:bg-cyan-500/20"
                onClick={() => {
                  void navigator.clipboard?.writeText(file.src);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
              >
                {copied ? "COPIED" : "COPY"}
              </button>
            </div>
            <Code src={file.src} />
          </div>
        )}
      </div>
    </div>
  );
}
