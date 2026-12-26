import type { RunStatus } from "@shellby/core/types";

export type Mood = "idle" | "running" | "passed" | "stopped";

/** The mascot. Only the eyes change. */
export function Peek({ mood, size, onDark = false }: { mood: Mood; size: number; onDark?: boolean }) {
  const [shell, opening, eyes] = onDark ? ["#F5F3EE", "#191731", "#A79FFF"] : ["#191731", "#F5F3EE", "#4B3FD1"];
  return (
    <svg viewBox="-60 -62 120 120" width={size} height={size} aria-hidden="true" className="shrink-0">
      <path fill={shell} d="M-54 40V-2C-54-34-31-56 0-56C31-56 54-34 54-2V40C54 47 49 52 42 52H-42C-49 52-54 47-54 40Z" />
      {mood === "stopped" ? (
        <path d="M-32 19H32" stroke={opening} strokeWidth="6" strokeLinecap="round" />
      ) : (
        <rect x="-35" y="6" width="70" height="26" rx="13" fill={opening} />
      )}
      {mood === "passed" && (
        <path d="M-20 22Q-13 12-6 22M6 22Q13 12 20 22" fill="none" stroke={eyes} strokeWidth="5" strokeLinecap="round" />
      )}
      {(mood === "idle" || mood === "running") && (
        <g className={mood === "running" ? "peek-look" : undefined}>
          <circle cx="-13" cy="19" r="6" fill={eyes} />
          <circle cx="13" cy="19" r="6" fill={eyes} />
        </g>
      )}
    </svg>
  );
}

export function moodOf(status: RunStatus): Mood {
  switch (status) {
    case "queued":
    case "running":
      return "running";
    case "passed":
      return "passed";
    case "timed_out":
    case "memory_limit":
    case "output_limit":
      return "stopped";
    default:
      return "idle";
  }
}
