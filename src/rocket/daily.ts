const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayKey(now: Date): string {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const d = now.getUTCDate();
  return `${y}-${m < 10 ? "0" : ""}${m}-${d < 10 ? "0" : ""}${d}`;
}

export function seedForDay(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function dayLabel(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export function groupDigits(n: number): string {
  const s = String(Math.round(Math.abs(n)));
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ",";
    out += s[i];
  }
  return (n < 0 ? "-" : "") + out;
}

export interface ShareInput {
  name: string;
  url: string;
  handle: string;
  dayKey: string;
  windows: number;
  bestCombo: number;
  score: number;
  fizzledAt: string | null;
  place?: string;
}

export function shareText(r: ShareInput): string {
  const head = `🚀 ${r.name}${r.place ? ` · ${r.place}` : ""} · ${dayLabel(r.dayKey)}`;
  const windows = `🏙️ ${groupDigits(r.windows)} window${r.windows === 1 ? "" : "s"}`;
  const via = `Can you beat it? via @${r.handle}`;
  if (r.fizzledAt) return [head, `💨 fizzled at ${r.fizzledAt}`, windows, via, r.url].join("\n");
  return [head, `${windows} · x${r.bestCombo} combo`, `🎆 ${groupDigits(r.score)}`, via, r.url].join("\n");
}
