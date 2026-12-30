import { useEffect, useState } from "react";
import type { BoardSize, BotPersona, TurnSpeed } from "../../shared/types.ts";
import type { ConnectionStatus } from "../net/wsTransport.ts";

interface LobbyPlayer {
  id: string;
  name: string;
  avatarColor: string;
  isBot: boolean;
  botPersona?: BotPersona;
  connected?: boolean;
  isHost?: boolean;
}

interface Props {
  mode: "local" | "online";
  roomCode: string;
  inviteUrl: string;
  localPlayerId: string;
  onlineStatus: ConnectionStatus;
  onOnlineStatus?: (s: ConnectionStatus) => void;
  onlineError: string | null;
  onlinePending: boolean;
  initialJoinCode: string;
  savedName: string;
  boardSize: BoardSize;
  turnSpeed: TurnSpeed;
  players: LobbyPlayer[];
  onUpdateSettings: (bs: BoardSize, ts: TurnSpeed) => void;
  onAddBot: (p: BotPersona) => void;
  onRenamePlayer: (id: string, name: string) => void;
  onRemovePlayer: (id: string) => void;
  onRemoveBot: (id: string) => void;
  onConfigurePassAndPlay: (humans: number, bots: number) => void;
  onStartPnp: () => void;
  onStart: () => void;
  onSwitchSolo: () => void;
  onSwitchPnp: () => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (code: string, name: string) => void;
  onLeaveRoom: () => void;
  onClearOnlineError: () => void;
}

const PERSONAS: { id: BotPersona; label: string; blurb: string; dot: string }[] = [
  { id: "greedy", label: "Greedy Greg", blurb: "Bluffs high, rarely caps", dot: "#f59e0b" },
  { id: "paranoid", label: "Paranoid Priya", blurb: "Honest, calls CAP fast", dot: "#10b981" },
  { id: "chaos", label: "Chaos Kai", blurb: "Wildcard energy", dot: "#f43f5e" },
];

export default function Lobby({
  mode,
  roomCode,
  inviteUrl,
  localPlayerId,
  onlineStatus,
  onlineError,
  onlinePending,
  initialJoinCode,
  savedName,
  boardSize,
  turnSpeed,
  players,
  onUpdateSettings,
  onAddBot,
  onRenamePlayer,
  onRemovePlayer,
  onStartPnp,
  onStart,
  onRemoveBot,
  onConfigurePassAndPlay,
  onSwitchSolo,
  onSwitchPnp,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onClearOnlineError,
}: Props) {
  const [tab, setTab] = useState<"solo" | "pass_and_play" | "online">(
    initialJoinCode ? "online" : "pass_and_play"
  );
  const [name, setName] = useState(savedName);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
      setTab("online");
    }
  }, [initialJoinCode]);

  const localPlayer = players.find((p) => p.id === localPlayerId);
  const isHost = mode === "local" ? true : (localPlayer?.isHost ?? false);
  const canStart = players.length >= 2;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      try {
        const el = document.createElement("textarea");
        el.value = inviteUrl;
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        el.remove();
        setCopied(true);
      } catch {
        setCopied(false);
      }
    }
    setTimeout(() => setCopied(false), 1800);
  };

  // Active Online Room Lobby
  if (mode === "online" && !onlinePending) {
    return (
      <div className="safe-pt safe-pb flex flex-col gap-3.5 p-4 h-full overflow-y-auto no-scrollbar">
        <div className="flex items-center justify-between">
          <button
            onClick={onLeaveRoom}
            className="btn-tactile text-xs font-bold text-slate-300 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10"
          >
            ← Leave Room
          </button>
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
            <span
              className={`w-2 h-2 rounded-full ${
                onlineStatus === "connected"
                  ? "bg-emerald-400"
                  : onlineStatus === "reconnecting"
                    ? "bg-amber-400 animate-pulse"
                    : "bg-rose-400"
              }`}
            />
            {onlineStatus === "connected" ? "Live" : onlineStatus}
          </span>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-amber-500/15 via-violet-500/10 to-slate-900/90 border border-amber-400/35 p-4 text-center shadow-[0_12px_36px_rgba(0,0,0,0.4)]">
          <div className="text-[10px] font-black tracking-[0.2em] text-amber-300 uppercase">Room Code</div>
          <div className="font-mono text-4xl font-extrabold tracking-[0.22em] text-white mt-1 select-all">
            {roomCode}
          </div>
          <button
            onClick={copyInvite}
            className="btn-tactile mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-amber-200 text-xs font-black"
          >
            {copied ? "Invite Link Copied!" : "Copy Invite Link"}
          </button>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              onClick={async () => {
                try {
                  await navigator.share({ title: "Liars Snakes & Ladders", url: inviteUrl });
                } catch {
                  /* cancelled */
                }
              }}
              className="btn-tactile mt-3 ml-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-violet-400/20 border border-violet-300/45 text-violet-200 text-xs font-black"
            >
              Share
            </button>
          )}
        </div>

        {onlineError && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center justify-between gap-2">
            <span>{onlineError}</span>
            <button onClick={onClearOnlineError} className="text-rose-300 underline text-[11px]">ok</button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.04] border border-white/10">
            {([64, 100] as BoardSize[]).map((bs) => (
              <button
                key={bs}
                disabled={!isHost}
                onClick={() => onUpdateSettings(bs, turnSpeed)}
                className={`py-2 rounded-lg text-xs font-black transition ${
                  boardSize === bs ? "bg-amber-400 text-slate-950" : "text-slate-300 disabled:opacity-60"
                }`}
              >
                {bs}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.04] border border-white/10">
            {(["fast", "relaxed"] as TurnSpeed[]).map((ts) => (
              <button
                key={ts}
                disabled={!isHost}
                onClick={() => onUpdateSettings(boardSize, ts)}
                className={`py-2 rounded-lg text-xs font-black capitalize transition ${
                  turnSpeed === ts ? "bg-violet-500 text-white" : "text-slate-300 disabled:opacity-60"
                }`}
              >
                {ts}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 px-1">
            <span>PLAYERS ({players.length}/8)</span>
            <span>{isHost ? "You are host" : "Guest"}</span>
          </div>
          {players.map((p) => (
            <div
              key={p.id}
              className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.045] border border-white/10"
            >
              <span className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white/25" style={{ backgroundColor: p.avatarColor }} />
              <span className="flex-1 text-sm font-bold text-white truncate">
                {p.name}
                {p.id === localPlayerId && <span className="text-[11px] text-amber-300 ml-1.5">(you)</span>}
              </span>
              {p.isHost && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-300/35">
                  HOST
                </span>
              )}
              {!p.isBot && (
                <span
                  className={`w-2 h-2 rounded-full ${p.connected === false ? "bg-rose-400" : "bg-emerald-400"}`}
                  title={p.connected === false ? "Disconnected" : "Connected"}
                />
              )}
              {isHost && p.id !== localPlayerId && (
                <button
                  onClick={() => onRemovePlayer(p.id)}
                  className="text-[11px] font-bold text-rose-300 hover:text-rose-200 px-1.5"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>

        {isHost && (
          <div className="flex flex-wrap gap-1.5">
            {PERSONAS.map((per) => (
              <button
                key={per.id}
                disabled={players.length >= 8}
                onClick={() => onAddBot(per.id)}
                className="btn-tactile flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-xs font-bold text-slate-200 disabled:opacity-40"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: per.dot }} />+ {per.label} Bot
              </button>
            ))}
          </div>
        )}

        <div className="mt-auto pt-2">
          {isHost ? (
            <button
              onClick={onStart}
              disabled={!canStart}
              className="btn-tactile w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 border-b-4 border-amber-800 text-slate-950 font-black text-base tracking-wide shadow-[0_8px_24px_rgba(245,158,11,0.35)] disabled:opacity-45"
            >
              {canStart ? "START MATCH" : "Need 2+ Players to Start"}
            </button>
          ) : (
            <div className="w-full py-3.5 rounded-2xl bg-white/[0.04] border border-white/10 text-center text-sm font-bold text-slate-300">
              Waiting for host to start…
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="safe-pt safe-pb flex flex-col gap-3.5 p-4 h-full overflow-y-auto no-scrollbar">
      {/* Hero Emblem */}
      <div className="relative text-center pt-1 pb-1">
        <div className="mx-auto mb-2.5 w-16 h-16 rounded-2xl bg-[#111834] border border-amber-300/35 shadow-[0_0_32px_rgba(139,92,246,0.38)] flex items-center justify-center">
          <svg viewBox="0 0 64 64" className="w-12 h-12" aria-hidden="true">
            <path d="M12 48 C6 36, 26 30, 20 19 C17 14, 24 9, 30 14" fill="none" stroke="#a78bfa" strokeWidth="5.5" strokeLinecap="round" />
            <g transform="translate(26 24) rotate(-10)">
              <rect width="26" height="26" rx="7" fill="#fffbeb" stroke="#fcd34d" strokeWidth="1.6" />
              <circle cx="8" cy="8" r="2.2" fill="#0f172a" />
              <circle cx="18" cy="8" r="2.2" fill="#e11d48" />
              <circle cx="13" cy="13" r="2.2" fill="#0f172a" />
              <circle cx="8" cy="18" r="2.2" fill="#e11d48" />
              <circle cx="18" cy="18" r="2.2" fill="#0f172a" />
            </g>
            <path d="M21 18 L24 8 L32 13 L40 8 L43 18 Z" fill="#fbbf24" stroke="#92400e" strokeWidth="1.3" strokeLinejoin="round" />
          </svg>
        </div>
        <h1 className="text-3xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-amber-400 to-violet-300 bg-clip-text text-transparent">
          CAP OR CLIMB
        </h1>
        <p className="text-xs font-medium text-slate-400 mt-1">
          Roll. Bluff. Catch the lie. Claim the crown.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-3 p-1 rounded-2xl bg-white/[0.045] border border-white/10">
        <button
          onClick={() => {
            setTab("solo");
            onSwitchSolo();
          }}
          className={`py-2 rounded-xl text-xs font-black transition ${
            tab === "solo" ? "bg-amber-400 text-slate-950 shadow-sm" : "text-slate-300"
          }`}
        >
          Solo vs Bots
        </button>
        <button
          onClick={() => {
            setTab("pass_and_play");
            onSwitchPnp();
          }}
          className={`py-2 rounded-xl text-xs font-black transition ${
            tab === "pass_and_play"
              ? "bg-rose-500 text-white shadow-sm"
              : "text-slate-300"
          }`}
        >
          Pass &amp; Play
        </button>
        <button
          onClick={() => {
            setTab("online");
            onClearOnlineError();
          }}
          className={`py-2 rounded-xl text-xs font-black transition ${
            tab === "online" ? "bg-violet-500 text-white shadow-sm" : "text-slate-300"
          }`}
        >
          Online Room
        </button>
      </div>

      {tab === "solo" ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onUpdateSettings(64, turnSpeed)}
              className={`btn-tactile p-2.5 rounded-xl border text-left transition ${
                boardSize === 64
                  ? "border-amber-400/80 bg-amber-400/12 text-white"
                  : "border-white/10 bg-white/[0.04] text-slate-300"
              }`}
            >
              <div className="text-sm font-black">64 Blitz</div>
              <div className="text-[10px] text-slate-400">Fast 8×8 duels</div>
            </button>
            <button
              onClick={() => onUpdateSettings(100, turnSpeed)}
              className={`btn-tactile p-2.5 rounded-xl border text-left transition ${
                boardSize === 100
                  ? "border-amber-400/80 bg-amber-400/12 text-white"
                  : "border-white/10 bg-white/[0.04] text-slate-300"
              }`}
            >
              <div className="text-sm font-black">100 Classic</div>
              <div className="text-[10px] text-slate-400">Full 10×10 board</div>
            </button>
            <button
              onClick={() => onUpdateSettings(boardSize, "fast")}
              className={`btn-tactile py-2 rounded-xl border text-xs font-black transition ${
                turnSpeed === "fast"
                  ? "border-violet-400/80 bg-violet-500/18 text-white"
                  : "border-white/10 bg-white/[0.04] text-slate-300"
              }`}
            >
              Fast Timers
            </button>
            <button
              onClick={() => onUpdateSettings(boardSize, "relaxed")}
              className={`btn-tactile py-2 rounded-xl border text-xs font-black transition ${
                turnSpeed === "relaxed"
                  ? "border-violet-400/80 bg-violet-500/18 text-white"
                  : "border-white/10 bg-white/[0.04] text-slate-300"
              }`}
            >
              Relaxed Timers
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            {players.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10"
              >
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.avatarColor }} />
                <span className="text-sm font-bold text-white truncate">{p.name}</span>
                {p.isBot && p.botPersona && (
                  <span className="text-[10px] text-slate-400 ml-auto truncate">
                    {PERSONAS.find((x) => x.id === p.botPersona)?.blurb}
                  </span>
                )}
                {p.isBot && players.length > 2 && (
                  <button
                    onClick={() => onRemovePlayer(p.id)}
                    className="text-rose-400 text-sm font-black pl-1"
                    aria-label={`Remove ${p.name}`}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PERSONAS.map((per) => (
              <button
                key={per.id}
                onClick={() => onAddBot(per.id)}
                disabled={players.length >= 8}
                className="btn-tactile flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-xs font-bold text-slate-200 disabled:opacity-40"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: per.dot }} />+ {per.label}
              </button>
            ))}
          </div>

          <button
            onClick={onStart}
            className="btn-tactile mt-auto w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 border-b-4 border-amber-800 text-slate-950 font-black text-base tracking-wide shadow-[0_10px_28px_rgba(245,158,11,0.38)]"
          >
            PLAY VS BOTS
          </button>
        </>
      ) : tab === "pass_and_play" ? (() => {
        const humans = players.filter((p) => !p.isBot);
        const bots = players.filter((p) => p.isBot);
        const humanCount = humans.length;
        const botCount = bots.length;
        const maxBots = 8 - humanCount;
        const botsEnabled = botCount > 0;
        const canAddBots = humanCount < 8;
        const total = humanCount + botCount;

        return (
          <div className="flex flex-col gap-3">
            <div>
              <label className="block text-[10px] font-black tracking-widest text-slate-400 uppercase mb-1">
                How many real players?
              </label>
              <div className="grid grid-cols-7 gap-1">
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button
                    key={n}
                    onClick={() => onConfigurePassAndPlay(n, botsEnabled ? Math.max(1, botCount) : 0)}
                    className={`btn-tactile py-2 rounded-xl text-xs font-black transition ${
                      humanCount === n
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/[0.04] text-slate-300 border border-white/10"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-black tracking-widest text-slate-400 uppercase mb-1">
                Add bots?
              </label>
              <div className="grid grid-cols-2 gap-1">
                <button
                  onClick={() => onConfigurePassAndPlay(humanCount, 0)}
                  className={`btn-tactile py-2 rounded-xl text-xs font-black transition ${
                    !botsEnabled ? "bg-amber-400 text-slate-950" : "bg-white/[0.04] text-slate-300 border border-white/10"
                  }`}
                >
                  No
                </button>
                <button
                  onClick={() => onConfigurePassAndPlay(humanCount, Math.max(1, botCount))}
                  disabled={!canAddBots}
                  className={`btn-tactile py-2 rounded-xl text-xs font-black transition ${
                    botsEnabled ? "bg-rose-500 text-white" : "bg-white/[0.04] text-slate-300 border border-white/10"
                  } disabled:opacity-40`}
                >
                  Yes
                </button>
              </div>
              {humanCount === 8 && (
                <p className="text-[9px] text-slate-400 mt-1">Table full (8/8) — lower real players to add bots</p>
              )}
            </div>

            {botsEnabled && (
              <div>
                <label className="block text-[10px] font-black tracking-widest text-slate-400 uppercase mb-1">
                  How many bots?
                </label>
                <div className="flex flex-wrap gap-1">
                  {Array.from({ length: maxBots }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      onClick={() => onConfigurePassAndPlay(humanCount, n)}
                      className={`btn-tactile w-9 py-1.5 rounded-xl text-xs font-black transition ${
                        botCount === n
                          ? "bg-rose-500 text-white"
                          : "bg-white/[0.04] text-slate-300 border border-white/10"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-center text-[11px] font-bold text-slate-300">
              {botsEnabled
                ? `${humanCount} Real + ${botCount} Bots = ${total} Players`
                : `${humanCount} Real Players (No Bots)`}
            </div>

            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto no-scrollbar">
              {humans.map((p, idx) => (
                <div key={p.id} className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/[0.04] border border-white/8">
                  <span className="w-3 h-3 rounded-full shrink-0 ring-1 ring-white/20" style={{ backgroundColor: p.avatarColor }} />
                  <input
                    type="text"
                    maxLength={20}
                    value={p.name}
                    onChange={(e) => onRenamePlayer(p.id, e.target.value)}
                    className="flex-1 min-w-0 bg-transparent border-0 text-xs font-bold text-white placeholder-slate-500 focus:ring-0"
                    placeholder={`Player ${idx + 1}`}
                  />
                </div>
              ))}
              {bots.map((p) => (
                <div key={p.id} className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/[0.04] border border-white/8">
                  <span className="w-3 h-3 rounded-full shrink-0 ring-1 ring-white/20" style={{ backgroundColor: p.avatarColor }} />
                  <span className="flex-1 text-xs font-bold text-white truncate">{p.name}</span>
                  <span className="text-[9px] text-slate-400 font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.03] border border-white/10">
                    {p.botPersona}
                  </span>
                  <button
                    onClick={() => onRemoveBot(p.id)}
                    className="text-[9px] font-bold text-rose-300 hover:text-rose-200 shrink-0"
                    aria-label={`Remove ${p.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 mt-1">
              {([64, 100] as BoardSize[]).map((bs) => (
                <button
                  key={bs}
                  disabled={mode !== "local"}
                  onClick={() => onUpdateSettings(bs, turnSpeed)}
                  className={`py-2 rounded-lg text-xs font-black transition ${
                    boardSize === bs ? "bg-amber-400 text-slate-950" : "text-slate-300 disabled:opacity-60"
                  }`}
                >
                  {bs}
                </button>
              ))}
            </div>

            <div className="mt-auto pt-1">
              <button
                onClick={() => onStartPnp()}
                disabled={players.length < 2}
                className="btn-tactile w-full py-3 rounded-2xl bg-gradient-to-r from-rose-400 to-fuchsia-600 border-b-4 border-rose-900 text-white font-black text-base tracking-wide shadow-[0_10px_28px_rgba(244,63,94,0.4)] disabled:opacity-45"
              >
                {players.length < 2 ? "Need 2+ Players" : "START PASS & PLAY"}
              </button>
            </div>
          </div>
        );
      })() : (
        <div className="flex flex-col gap-3">
          <div>
            <label className="block text-[10px] font-black tracking-widest text-slate-400 uppercase mb-1">
              Your Display Name
            </label>
            <input
              type="text"
              value={name}
              maxLength={20}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Om"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm font-bold text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            disabled={onlinePending}
            onClick={() => onCreateRoom(name.trim() || "Player")}
            className="btn-tactile w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-600 border-b-4 border-violet-900 text-white font-black text-sm tracking-wide shadow-[0_8px_24px_rgba(139,92,246,0.36)] disabled:opacity-55"
          >
            {onlinePending ? "Connecting…" : "CREATE ONLINE ROOM"}
          </button>

          <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
            <span className="h-px flex-1 bg-white/10" />
            <span>or join</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              maxLength={6}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              placeholder="CODE"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 font-mono text-base font-extrabold tracking-[0.2em] text-center text-white placeholder-slate-500 uppercase focus:outline-none focus:border-amber-400"
            />
            <button
              disabled={onlinePending || joinCode.trim().length < 4}
              onClick={() => onJoinRoom(joinCode.trim().toUpperCase(), name.trim() || "Player")}
              className="btn-tactile px-5 py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 border-b-4 border-amber-800 text-slate-950 font-black text-sm disabled:opacity-45"
            >
              JOIN
            </button>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Share the room code or invite link so friends can join on phones or laptops. Secret rolls stay strictly hidden server-side until someone calls <span className="text-rose-300 font-bold">CAP!</span>
          </p>
        </div>
      )}

    </div>
  );
}
