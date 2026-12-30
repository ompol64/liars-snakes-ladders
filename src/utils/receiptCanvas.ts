import type { ClientStateProjection, GameReceipt, PlayerPublic, PlayerStats } from "../../shared/types.ts";

export interface ReceiptHighlights {
  pinocchio: { player: PlayerPublic; value: number } | null;
  detective: { player: PlayerPublic; value: number } | null;
  triggerHappy: { player: PlayerPublic; value: number } | null;
  pettiest: string;
}

function emptyStats(): PlayerStats {
  return {
    liesAttempted: 0,
    liesSucceeded: 0,
    liesCaught: 0,
    bluffsCaught: 0,
    falseCaps: 0,
    snakesRidden: 0,
    laddersClimbed: 0,
    highestSquareBeforeDrop: 0,
  };
}

export function computeReceiptHighlights(
  players: PlayerPublic[],
  receipt?: GameReceipt,
): ReceiptHighlights {
  if (!receipt || players.length === 0) {
    return { pinocchio: null, detective: null, triggerHappy: null, pettiest: "Every bluff leaves a mark." };
  }
  const pickTop = (metric: (s: PlayerStats) => number) => {
    let best: { player: PlayerPublic; value: number } | null = null;
    for (const p of players) {
      const s = receipt.statsByPlayer[p.id] ?? emptyStats();
      const v = metric(s);
      if (v > 0 && (!best || v > best.value)) best = { player: p, value: v };
    }
    return best;
  };
  return {
    pinocchio: pickTop((s) => s.liesAttempted),
    detective: pickTop((s) => s.bluffsCaught),
    triggerHappy: pickTop((s) => s.falseCaps),
    pettiest: receipt.pettiestMoment || "Clean table — nobody got petty.",
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

export async function renderReceiptPng(state: ClientStateProjection): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  // Midnight Velvet Lounge backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0b1126");
  bg.addColorStop(0.45, "#080d1e");
  bg.addColorStop(1, "#050812");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glowViolet = ctx.createRadialGradient(W / 2, 120, 40, W / 2, 120, 560);
  glowViolet.addColorStop(0, "rgba(139,92,246,0.28)");
  glowViolet.addColorStop(1, "rgba(139,92,246,0)");
  ctx.fillStyle = glowViolet;
  ctx.fillRect(0, 0, W, 720);

  const glowGold = ctx.createRadialGradient(W / 2, 340, 20, W / 2, 340, 420);
  glowGold.addColorStop(0, "rgba(245,158,11,0.18)");
  glowGold.addColorStop(1, "rgba(245,158,11,0)");
  ctx.fillStyle = glowGold;
  ctx.fillRect(0, 0, W, 780);

  // Outer gold-rimmed frame
  roundRect(ctx, 42, 42, W - 84, H - 84, 34);
  ctx.fillStyle = "rgba(13, 19, 41, 0.72)";
  ctx.fill();
  ctx.lineWidth = 3;
  const frameStroke = ctx.createLinearGradient(0, 42, W, H - 42);
  frameStroke.addColorStop(0, "rgba(251,191,36,0.75)");
  frameStroke.addColorStop(0.5, "rgba(167,139,250,0.45)");
  frameStroke.addColorStop(1, "rgba(251,191,36,0.55)");
  ctx.strokeStyle = frameStroke;
  ctx.stroke();

  // Header badge
  roundRect(ctx, W / 2 - 140, 88, 280, 48, 24);
  ctx.fillStyle = "rgba(245,158,11,0.16)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(251,191,36,0.6)";
  ctx.stroke();
  ctx.fillStyle = "#fcd34d";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("CAP OR CLIMB", W / 2, 120);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 50px system-ui, -apple-system, sans-serif";
  ctx.fillText("Match Receipt", W / 2, 196);

  // Meta pill
  const receipt = state.receipt;
  const metaText = `ROOM ${state.roomCode}   •   ${state.boardSize} SQ   •   ${receipt?.totalTurns ?? state.turnNumber} TURNS`;
  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 21px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(metaText, W / 2, 236);

  // Winner Crown Banner
  const winner =
    state.players.find((p) => p.id === (receipt?.winnerId ?? state.winnerId)) ??
    state.players[0];

  roundRect(ctx, 88, 274, W - 176, 178, 26);
  const winGrad = ctx.createLinearGradient(88, 274, W - 88, 452);
  winGrad.addColorStop(0, "rgba(245,158,11,0.22)");
  winGrad.addColorStop(1, "rgba(139,92,246,0.16)");
  ctx.fillStyle = winGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(251,191,36,0.62)";
  ctx.stroke();

  // Drawn crown
  ctx.save();
  ctx.translate(184, 362);
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fillStyle = winner?.avatarColor ?? "#f59e0b";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#fde68a";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 32px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText((winner?.name ?? "?").slice(0, 2).toUpperCase(), 0, 11);
  ctx.beginPath();
  ctx.moveTo(-22, -44);
  ctx.lineTo(-18, -68);
  ctx.lineTo(-6, -56);
  ctx.lineTo(0, -75);
  ctx.lineTo(6, -56);
  ctx.lineTo(18, -68);
  ctx.lineTo(22, -44);
  ctx.closePath();
  ctx.fillStyle = "#fbbf24";
  ctx.fill();
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = "#fbbf24";
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("CROWNED CHAMPION", 268, 336);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 54px system-ui, -apple-system, sans-serif";
  ctx.fillText((winner?.name ?? "Winner").slice(0, 18), 268, 400);

  // 2x2 Highlights
  const highlights = computeReceiptHighlights(state.players, receipt);
  const cards = [
    {
      label: "BIGGEST PINOCCHIO",
      accent: "#fb7185",
      title: highlights.pinocchio ? highlights.pinocchio.player.name : "All Honest",
      sub: highlights.pinocchio ? `${highlights.pinocchio.value} bluffs attempted` : "0 bluffs",
    },
    {
      label: "LIE DETECTOR",
      accent: "#34d399",
      title: highlights.detective ? highlights.detective.player.name : "No Caps Landed",
      sub: highlights.detective ? `${highlights.detective.value} liars caught` : "0 caught",
    },
    {
      label: "MOST TRIGGER-HAPPY",
      accent: "#22d3ee",
      title: highlights.triggerHappy ? highlights.triggerHappy.player.name : "Calm Table",
      sub: highlights.triggerHappy ? `${highlights.triggerHappy.value} false caps` : "0 false caps",
    },
    {
      label: "PETTIEST MOMENT",
      accent: "#c084fc",
      title: highlights.pettiest,
      sub: "",
    },
  ];

  const cardW = (W - 176 - 24) / 2;
  const cardH = 148;
  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 88 + col * (cardW + 24);
    const y = 486 + row * (cardH + 22);
    roundRect(ctx, x, y, cardW, cardH, 22);
    ctx.fillStyle = "rgba(18, 26, 54, 0.88)";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    ctx.stroke();

    ctx.fillStyle = c.accent;
    ctx.font = "800 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(c.label, x + 26, y + 40);

    if (idx === 3) {
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 22px system-ui, -apple-system, sans-serif";
      const lines = wrapText(ctx, c.title, cardW - 52, 3);
      lines.forEach((ln, li) => ctx.fillText(ln, x + 26, y + 76 + li * 28));
    } else {
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 30px system-ui, -apple-system, sans-serif";
      ctx.fillText(c.title.slice(0, 18), x + 26, y + 86);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 21px system-ui, -apple-system, sans-serif";
      ctx.fillText(c.sub, x + 26, y + 120);
    }
  });

  // Stats table (scales dynamically for 6–8 players to stay clear of footer)
  const tableTop = 836;
  const count = Math.max(1, state.players.length);
  const headerH = count > 5 ? 48 : 56;
  const maxTableBottom = H - 118;
  const rowH = count <= 5 ? 62 : Math.floor((maxTableBottom - tableTop - headerH) / count);
  const nameFontPx = count <= 5 ? 24 : count === 6 ? 22 : count === 7 ? 20 : 18;
  const statFontPx = count <= 5 ? 23 : count === 6 ? 21 : count === 7 ? 19 : 18;
  const dotR = count <= 5 ? 10 : count <= 7 ? 8.5 : 7.5;
  const yOff = Math.round(nameFontPx * 0.34);
  const tableW = W - 176;
  roundRect(ctx, 88, tableTop, tableW, headerH + state.players.length * rowH, 22);
  ctx.fillStyle = "rgba(15, 22, 46, 0.85)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.stroke();

  const colsX = [116, 420, 540, 660, 775, 900];
  const headers = ["PLAYER", "POS", "BLUFFS", "CAUGHT", "BAD CAP", "LADDERS"];
  ctx.fillStyle = "#94a3b8";
  ctx.font = "800 17px ui-monospace, SFMono-Regular, monospace";
  headers.forEach((h, i) => {
    ctx.textAlign = i === 0 ? "left" : "center";
    ctx.fillText(h, colsX[i], tableTop + (count > 5 ? 31 : 36));
  });

  const sorted = [...state.players].sort((a, b) => b.position - a.position);
  sorted.forEach((p, i) => {
    const y = tableTop + headerH + i * rowH;
    if (i % 2 === 0) {
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.fillRect(90, y, tableW - 4, rowH);
    }
    const s = receipt?.statsByPlayer[p.id] ?? emptyStats();
    ctx.beginPath();
    ctx.arc(124, y + rowH / 2, dotR, 0, Math.PI * 2);
    ctx.fillStyle = p.avatarColor;
    ctx.fill();

    ctx.textAlign = "left";
    ctx.fillStyle = p.id === winner?.id ? "#fde68a" : "#f1f5f9";
    ctx.font = `700 ${nameFontPx}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(p.name.slice(0, 15), 148, y + rowH / 2 + yOff);

    ctx.textAlign = "center";
    ctx.font = `700 ${statFontPx}px ui-monospace, SFMono-Regular, monospace`;
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`#${p.position}`, colsX[1], y + rowH / 2 + yOff);
    ctx.fillStyle = "#c084fc";
    ctx.fillText(`${s.liesSucceeded}/${s.liesAttempted}`, colsX[2], y + rowH / 2 + yOff);
    ctx.fillStyle = "#34d399";
    ctx.fillText(`${s.bluffsCaught}`, colsX[3], y + rowH / 2 + yOff);
    ctx.fillStyle = "#22d3ee";
    ctx.fillText(`${s.falseCaps}`, colsX[4], y + rowH / 2 + yOff);
    ctx.fillStyle = "#fbbf24";
    ctx.fillText(`${s.laddersClimbed}`, colsX[5], y + rowH / 2 + yOff);
  });

  // Footer watermark
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(148,163,184,0.68)";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("Liar's Snakes & Ladders • Roll. Bluff. Catch the lie. Claim the crown.", W / 2, H - 78);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not export PNG"))),
      "image/png",
    );
  });
}

export async function shareOrDownloadReceipt(
  state: ClientStateProjection,
): Promise<"shared" | "downloaded"> {
  const blob = await renderReceiptPng(state);
  const fileName = `cap-or-climb-${state.roomCode.toLowerCase()}.png`;
  const file = new File([blob], fileName, { type: "image/png" });

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: "Cap or Climb — Match Receipt",
        text: "Who got caught bluffing?",
        files: [file],
      });
      return "shared";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        throw err;
      }
      // Fall through to download if native share failed
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return "downloaded";
}
