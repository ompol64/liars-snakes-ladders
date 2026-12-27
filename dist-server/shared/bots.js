export const BOT_PRESETS = {
    greedy: { name: "Greedy Greg", bluffRate: 0.45, capRate: 0.15 },
    paranoid: { name: "Paranoid Priya", bluffRate: 0.15, capRate: 0.32 },
    chaos: { name: "Chaos Kai", bluffRate: 0.5, capRate: 0.30 },
};
export function botDelayMs() {
    return 1000 + Math.floor(Math.random() * 1401);
}
const QUIPS = {
    greedy: ["Easy money.", "I smell a ladder.", "Trust me.", "All in."],
    paranoid: ["I'm watching you.", "Cap! maybe.", "Hmm suspicious.", "Eyes open."],
    chaos: ["Chaos reigns.", "Reverse psychology.", "Why not?", "Surprise!"],
};
export function pickBotQuip(persona) {
    const arr = QUIPS[persona];
    return arr[Math.floor(Math.random() * arr.length)];
}
export function botDecideClaim(persona, honest, canReachLadder) {
    const r = Math.random();
    const bluffRate = BOT_PRESETS[persona].bluffRate;
    if (r < bluffRate && canReachLadder) {
        return 6;
    }
    return honest;
}
export function botDecideCap(persona, claimed, isWinning) {
    const rate = BOT_PRESETS[persona].capRate;
    if (isWinning && persona === "paranoid")
        return Math.random() < 0.8;
    if (claimed === 6)
        return Math.random() < rate;
    return Math.random() < rate * 0.5;
}
