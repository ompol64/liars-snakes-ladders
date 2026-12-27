import type { BoardSize, TurnSpeed, BotPersona } from "../../shared/types.ts";

interface Props {
  boardSize: BoardSize;
  turnSpeed: TurnSpeed;
  players: { id: string; name: string; avatarColor: string; isBot: boolean; botPersona?: BotPersona }[];
  onUpdateSettings: (bs: BoardSize, ts: TurnSpeed) => void;
  onAddBot: (p: BotPersona) => void;
  onRemovePlayer: (id: string) => void;
  onStart: () => void;
  onPlayVsBots: () => void;
}

const BLURBS: Record<BotPersona, string> = {
  greedy: "Bluffs often, caps rarely.",
  paranoid: "Rarely bluffs, caps often.",
  chaos: "Unpredictable chaos agent.",
};

export default function Lobby(props: Props) {
  const { boardSize, turnSpeed, players, onUpdateSettings, onAddBot, onRemovePlayer, onStart, onPlayVsBots } = props;
  return (
    <div className="flex flex-col gap-5 p-5 w-full max-w-md mx-auto">
      <div className="text-center">
        <span className="inline-block px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold shadow-[0_0_12px_rgba(251,191,36,0.3)]">CAP OR CLIMB</span>
        <h1 className="text-2xl font-black text-white mt-3 bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">Liar's Snakes & Ladders</h1>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => onUpdateSettings(64, turnSpeed)} className={`p-3 rounded-xl border ${boardSize===64?"border-amber-400 bg-amber-400/10":"border-white/10 bg-white/5"}`}>64 Blitz (8×8)</button>
        <button onClick={() => onUpdateSettings(100, turnSpeed)} className={`p-3 rounded-xl border ${boardSize===100?"border-amber-400 bg-amber-400/10":"border-white/10 bg-white/5"}`}>100 Classic</button>
        <button onClick={() => onUpdateSettings(boardSize, "fast")} className={`p-3 rounded-xl border ${turnSpeed==="fast"?"border-cyan-400 bg-cyan-400/10":"border-white/10 bg-white/5"}`}>Fast</button>
        <button onClick={() => onUpdateSettings(boardSize, "relaxed")} className={`p-3 rounded-xl border ${turnSpeed==="relaxed"?"border-cyan-400 bg-cyan-400/10":"border-white/10 bg-white/5"}`}>Relaxed</button>
      </div>
      <div className="flex flex-col gap-2">
        {players.map(p => (
          <div key={p.id} className="flex items-center gap-2 p-2.5 rounded-lg bg-white/5 border border-white/5">
            <span className="w-3 h-3 rounded-full" style={{ background: p.avatarColor }} />
            <span className="flex-1 text-white text-sm font-bold">{p.name}</span>
            {p.isBot && p.botPersona && <span className="text-xs text-white/50">{BLURBS[p.botPersona]}</span>}
            {p.isBot && players.length > 2 && (
              <button onClick={() => onRemovePlayer(p.id)} className="text-red-400 text-xs">remove</button>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {(["greedy","paranoid","chaos"] as BotPersona[]).map(persona => (
          <button key={persona} onClick={() => onAddBot(persona)} disabled={players.length >= 6}
            className="px-3 py-1 rounded-full bg-white/10 text-white text-xs disabled:opacity-40 border border-white/10">
            + {persona}
          </button>
        ))}
      </div>
      <button onClick={onPlayVsBots} className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-black text-lg">
        PLAY VS BOTS
      </button>
      {players.length >= 2 && (
        <button onClick={onStart} className="w-full py-3 rounded-2xl bg-white/10 text-white font-bold border border-white/10">Start Game</button>
      )}
    </div>
  );
}
