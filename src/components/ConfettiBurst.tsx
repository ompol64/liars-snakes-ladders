import { useEffect, useState, type CSSProperties } from "react";

interface Props {
  trigger: boolean | number;
  count?: number;
  mode?: "win" | "sparkle";
}

interface Particle {
  id: number;
  leftPct: number;
  topPct: number;
  dx: number;
  dy: number;
  rot: number;
  dur: number;
  color: string;
  w: number;
  h: number;
  round: boolean;
}

const WIN_COLORS = ["#fbbf24", "#fde68a", "#a78bfa", "#34d399", "#22d3ee", "#fb7185"];
const SPARKLE_COLORS = ["#34d399", "#6ee7b7", "#fde68a", "#ffffff"];

export default function ConfettiBurst({ trigger, count = 44, mode = "win" }: Props) {
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    if (!trigger) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const palette = mode === "win" ? WIN_COLORS : SPARKLE_COLORS;
    const total = mode === "win" ? count : Math.min(count, 18);
    const seed = Date.now();
    const list: Particle[] = Array.from({ length: total }, (_, i) => {
      const spread = mode === "win" ? 290 : 140;
      const dx = (Math.random() - 0.5) * spread * 2;
      const dy = mode === "win" ? 130 + Math.random() * 230 : -30 - Math.random() * 110;
      const isRound = Math.random() > 0.45;
      return {
        id: seed + i,
        leftPct: mode === "win" ? 50 + (Math.random() - 0.5) * 28 : 50 + (Math.random() - 0.5) * 22,
        topPct: mode === "win" ? 24 + (Math.random() - 0.5) * 14 : 46 + (Math.random() - 0.5) * 16,
        dx,
        dy,
        rot: (Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 480),
        dur: mode === "win" ? 1.15 + Math.random() * 0.75 : 0.7 + Math.random() * 0.4,
        color: palette[Math.floor(Math.random() * palette.length)],
        w: isRound ? 7 + Math.random() * 4 : 6 + Math.random() * 5,
        h: isRound ? 7 + Math.random() * 4 : 11 + Math.random() * 6,
        round: isRound,
      };
    });

    setParticles(list);
    const timer = setTimeout(() => setParticles([]), mode === "win" ? 2100 : 1200);
    return () => clearTimeout(timer);
  }, [trigger, count, mode]);

  if (particles.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-30" aria-hidden="true">
      {particles.map((p) => {
        const style: CSSProperties = {
          left: `${p.leftPct}%`,
          top: `${p.topPct}%`,
          width: p.w,
          height: p.h,
          backgroundColor: p.color,
          borderRadius: p.round ? "9999px" : "2px",
          ["--dx" as string]: `${p.dx.toFixed(0)}px`,
          ["--dy" as string]: `${p.dy.toFixed(0)}px`,
          ["--rot" as string]: `${p.rot.toFixed(0)}deg`,
          ["--dur" as string]: `${p.dur.toFixed(2)}s`,
        };
        return <span key={p.id} className="absolute confetti-piece shadow-sm" style={style} />;
      })}
    </div>
  );
}
