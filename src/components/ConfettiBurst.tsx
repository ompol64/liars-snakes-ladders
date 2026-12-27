import { useEffect, useState } from "react";

interface Props {
  trigger: boolean;
  count?: number;
}

export default function ConfettiBurst({ trigger, count = 30 }: Props) {
  const [particles, setParticles] = useState<
    { x: number; y: number; vx: number; vy: number; color: string; size: number; angle: number }[]
  >([]);

  useEffect(() => {
    if (!trigger) return;
    const colors = ["#fbbf24", "#a78bfa", "#10b981", "#f43f5e"];
    const newParticles = Array.from({ length: count }, () => ({
      x: 400,
      y: 400,
      vx: (Math.random() - 0.5) * 4,
      vy: -4 - Math.random() * 3,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: 4 + Math.random() * 3,
      angle: Math.random() * Math.PI * 2,
    }));
    setParticles(newParticles);
    const timer = setTimeout(() => setParticles([]), 1200);
    return () => clearTimeout(timer);
  }, [trigger, count]);

  if (particles.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none z-30">
      {particles.map((p, i) => (
        <div
          key={i}
          className="absolute"
          style={{
            left: p.x,
            top: p.y,
            transform: `rotate(${p.angle}rad)`,
          }}
        >
          <div
            className="rounded-full opacity-80"
            style={{
              backgroundColor: p.color,
              width: p.size,
              height: p.size,
              filter: "blur(0.5px)",
            }}
          />
        </div>
      ))}
    </div>
  );
}