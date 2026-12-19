import { useEffect, useRef, useState } from "react";
import { Game, TOTAL_WAVES, type EndResult, type Upgrade } from "../game/engine";
import type { AudioEngine } from "../game/audio";

interface Props {
  audio: AudioEngine;
  onExit: () => void;
}

const TAG_COLOR: Record<string, string> = {
  WEAPON: "border-fuchsia-500 text-fuchsia-300 shadow-[0_0_20px_rgba(217,70,239,0.3)]",
  CHIPSET: "border-cyan-400 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.25)]",
  REPAIR: "border-emerald-400 text-emerald-300 shadow-[0_0_20px_rgba(52,211,153,0.3)]",
};

export default function GameView({ audio, onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [run, setRun] = useState(0);
  const [draft, setDraft] = useState<{ choices: Upgrade[]; wave: number; summary: string[] } | null>(null);
  const [result, setResult] = useState<EndResult | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(audio.muted);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current!;
    setDraft(null);
    setResult(null);
    setPaused(false);
    const g = new Game(canvas, audio, {
      onUpgrade: (choices, wave, summary) => {
        setArmed(false);
        setDraft({ choices, wave, summary });
        setTimeout(() => setArmed(true), 650);
      },
      onEnd: (r) => setResult(r),
    });
    gameRef.current = g;
    g.start();
    return () => {
      g.destroy();
      gameRef.current = null;
    };
  }, [run, audio]);

  const pick = (id: string) => {
    if (!armed) return;
    setDraft(null);
    gameRef.current?.pickUpgrade(id);
  };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;

  return (
    <div className="fixed inset-0 bg-black select-none overflow-hidden" style={{ touchAction: "none" }}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" style={{ touchAction: "none" }} />

      <div className="absolute top-2 right-2 flex gap-2 z-10">
        <button
          aria-label="pause"
          className="w-10 h-10 border border-cyan-500/70 bg-black/50 text-cyan-300 text-sm"
          onClick={() => {
            const g = gameRef.current;
            if (!g) return;
            g.paused = !g.paused;
            setPaused(g.paused);
          }}
        >
          {paused ? "▶" : "❚❚"}
        </button>
        <button
          aria-label="mute"
          className="w-10 h-10 border border-cyan-500/70 bg-black/50 text-cyan-300 text-sm"
          onClick={() => {
            audio.setMuted(!audio.muted);
            setMuted(audio.muted);
          }}
        >
          {muted ? "🔇" : "🔊"}
        </button>
      </div>

      {paused && !draft && !result && (
        <div className="absolute inset-x-0 bottom-24 flex justify-center z-10">
          <button onClick={onExit} className="px-5 py-2 border border-fuchsia-500 text-fuchsia-300 text-xs tracking-widest bg-black/70">ABORT MISSION</button>
        </div>
      )}

      {draft && (
        <div className="absolute inset-0 z-20 bg-[#02040a]/85 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 overflow-y-auto">
          <div className="glitch-text text-2xl sm:text-4xl font-black tracking-[0.2em] text-white" data-text={`WAVE ${draft.wave} CLEARED`}>
            WAVE {draft.wave} CLEARED
          </div>
          <div className="text-xs tracking-[0.3em] text-cyan-400 mt-1 mb-1">INSTALL CHIPSET — {draft.wave}/{TOTAL_WAVES - 1}</div>
          <div className="text-[10px] text-slate-400 mb-4 text-center">LOADOUT: {draft.summary.join(" · ")} · +25% integrity restored</div>
          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-3xl">
            {draft.choices.map((c) => (
              <button
                key={c.id}
                onClick={() => pick(c.id)}
                className={`flex-1 text-left border-2 bg-black/70 p-4 transition active:scale-95 hover:bg-white/5 ${TAG_COLOR[c.tag]} ${armed ? "" : "opacity-50"}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] tracking-[0.25em] opacity-80">{c.tag}</span>
                  <span className="text-2xl">{c.icon}</span>
                </div>
                <div className="font-black tracking-wider text-white mt-1">{c.name}</div>
                <div className="text-xs text-slate-300 mt-1 leading-snug">{c.desc}</div>
              </button>
            ))}
          </div>
          <div className="text-[10px] text-slate-500 mt-4 tracking-widest">{armed ? "TAP A CARD TO INSTALL" : "…SYNCING"}</div>
        </div>
      )}

      {result && (
        <div className="absolute inset-0 z-30 bg-[#02040a]/90 flex flex-col items-center justify-center p-6 text-center">
          <div
            className={`glitch-text text-3xl sm:text-5xl font-black tracking-[0.15em] ${result.won ? "text-cyan-300" : "text-red-500"}`}
            data-text={result.won ? "OVERMIND COLLAPSED" : "SIGNAL LOST"}
          >
            {result.won ? "OVERMIND COLLAPSED" : "SIGNAL LOST"}
          </div>
          <div className="text-xs tracking-[0.3em] text-slate-400 mt-2">{result.won ? "HYBRID HORDE NEUTRALIZED" : "HYBRID OFFLINE"}</div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-2 mt-6 text-left font-mono">
            <span className="text-slate-500 text-xs">SCORE</span><span className="text-yellow-300 text-right">{result.score}</span>
            <span className="text-slate-500 text-xs">KILLS</span><span className="text-fuchsia-300 text-right">{result.kills}</span>
            <span className="text-slate-500 text-xs">TIME</span><span className="text-cyan-300 text-right">{fmt(result.time)}</span>
            <span className="text-slate-500 text-xs">WAVE</span><span className="text-white text-right">{result.wave}/{TOTAL_WAVES}</span>
          </div>
          <div className="flex gap-3 mt-8">
            <button onClick={() => setRun((r) => r + 1)} className="px-6 py-3 bg-cyan-400 text-black font-black tracking-widest hover:bg-cyan-300 active:scale-95">RETRY</button>
            <button onClick={onExit} className="px-6 py-3 border border-cyan-500 text-cyan-300 tracking-widest hover:bg-cyan-500/20 active:scale-95">MENU</button>
          </div>
        </div>
      )}
    </div>
  );
}
