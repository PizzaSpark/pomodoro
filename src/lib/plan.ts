import type { Settings } from "./settings"

export type PhaseKind = "intro" | "work" | "break" | "long"

export type Phase = {
  kind: PhaseKind
  sec: number
  /** Which work session this phase belongs to (1-based); 0 for the intro. */
  session: number
}

export function buildPlan(s: Settings): Phase[] {
  const plan: Phase[] = []
  if (s.introSec > 0) plan.push({ kind: "intro", sec: s.introSec, session: 0 })
  for (let n = 1; n <= s.sessions; n++) {
    plan.push({ kind: "work", sec: Math.round(s.workMin * 60), session: n })
    if (n < s.sessions) {
      const long = s.longEvery > 0 && n % s.longEvery === 0
      plan.push(
        long
          ? { kind: "long", sec: Math.round(s.longMin * 60), session: n }
          : { kind: "break", sec: Math.round(s.breakMin * 60), session: n },
      )
    }
  }
  return plan
}
