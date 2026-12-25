"use client";

import { useSyncExternalStore } from "react";
import { site } from "@/config/site";

// The current time in whole seconds, shared by every countdown on the page. It
// stays null on the server and during hydration, so the prerendered HTML holds
// no time and Next never sees a clock read while prerendering.
let nowSec: number | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  const s = Math.floor(Date.now() / 1000);
  if (s === nowSec) return;
  nowSec = s;
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (listeners.size === 1) {
    tick();
    // Poll faster than once a second so the display never skips a second.
    timer = setInterval(tick, 250);
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      clearInterval(timer);
      nowSec = null;
    }
  };
}

const launchSec = Math.floor(Date.parse(site.launchAt) / 1000);

/** Counts down to the launch time. Once it passes it says "any minute now", never "live". */
export default function LaunchCountdown() {
  const now = useSyncExternalStore(
    subscribe,
    () => nowSec,
    () => null,
  );
  const left = now === null ? null : launchSec - now;

  if (left !== null && left <= 0) {
    return (
      <p className="max-w-xs font-display text-xl leading-snug tracking-wide text-ink">
        Any minute now. The contract address goes up here and on @{site.xHandle}.
      </p>
    );
  }

  const units: [string, number | null][] =
    left === null
      ? [
          ["hrs", null],
          ["min", null],
          ["sec", null],
        ]
      : [
          ...(left >= 86400 ? [["days", Math.floor(left / 86400)] as [string, number]] : []),
          ["hrs", Math.floor((left % 86400) / 3600)],
          ["min", Math.floor((left % 3600) / 60)],
          ["sec", left % 60],
        ];

  return (
    <div>
      <p className="text-sm font-semibold uppercase tracking-widest text-ink/70">Launches in</p>
      <div role="timer" className="mt-2 flex gap-2">
        {units.map(([label, value]) => (
          <div key={label} className="flex flex-col items-center">
            <span className="grid h-16 w-16 place-items-center rounded-xl bg-ink pt-1.5 font-display text-4xl text-gold">
              {value === null ? "--" : String(value).padStart(2, "0")}
            </span>
            <span className="mt-1 text-xs font-semibold uppercase tracking-wider text-ink/70">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
