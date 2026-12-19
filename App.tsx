import { useRef, useState } from "react";
import { AudioEngine } from "./game/audio";
import GameView from "./components/GameView";
import Dossier from "./components/Dossier";

export default function App() {
  const audio = useRef<AudioEngine>(new AudioEngine()).current;
  const [screen, setScreen] = useState<"menu" | "game">("menu");
  const [docs, setDocs] = useState(false);

  const deploy = () => {
    audio.init();
    setScreen("game");
  };

  if (screen === "game") return <GameView audio={audio} onExit={() => setScreen("menu")} />;

  return (
    <div className="fixed inset-0 overflow-y-auto bg-[#03050a] text-slate-200 menu-bg">
      <div className="min-h-full flex flex-col items-center justify-center px-5 py-10 relative">
        <div className="text-[10px] sm:text-xs tracking-[0.5em] text-fuchsia-400 mb-3">// YEAR 2444 //</div>
        <h1 className="glitch-text text-6xl sm:text-8xl font-black tracking-tight text-white" data-text="HYBRID">
          HYBRID
        </h1>
        <div className="text-lg sm:text-2xl font-bold tracking-[0.35em] text-cyan-300 mt-2">THE LAST MERGE</div>

        <p className="max-w-md text-center text-sm text-slate-400 mt-6 leading-relaxed">
          The Merge of 2444 was meant to unite the living and the risen. Instead it created unstable hybrids. AI remnants and feral hybrids now clash across the ruins.
          <span className="text-cyan-300"> You are the last stable human-AI hybrid. Hold the arena. Survive. Destroy the Overmind.</span>
        </p>

        <div className="mt-8 flex flex-col gap-3 w-full max-w-xs">
          <button
            onClick={deploy}
            className="py-4 bg-cyan-400 text-black font-black tracking-[0.3em] text-lg hover:bg-cyan-300 active:scale-95 transition shadow-[0_0_30px_rgba(34,211,238,0.5)]"
          >
            SURVIVE
          </button>
          <button
            onClick={() => setDocs(true)}
            className="py-3 border border-fuchsia-500 text-fuchsia-300 font-bold tracking-[0.25em] text-sm hover:bg-fuchsia-500/15 active:scale-95 transition"
          >
            TECH DOSSIER
          </button>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl w-full text-xs">
          {[
            ["MOVE", "Left side: full joystick. Right side: left/right strafe."],
            ["AUTO-FIRE", "Weapons lock the nearest threat. You only move."],
            ["OVERCLOCK DASH", "⚡ button, double-tap, or Space. I-frames + shockwave."],
          ].map(([a, b]) => (
            <div key={a} className="border border-cyan-900/70 bg-black/40 p-3">
              <div className="text-cyan-300 font-bold tracking-widest">{a}</div>
              <div className="text-slate-400 mt-1">{b}</div>
            </div>
          ))}
        </div>

        <div className="mt-6 text-[10px] tracking-[0.3em] text-slate-600">5 WAVES · ~5 MIN · 4 HOSTILE HYBRIDS · 4 WEAPONS · 🔊 SOUND ON</div>
      </div>
      {docs && <Dossier onClose={() => setDocs(false)} />}
    </div>
  );
}
