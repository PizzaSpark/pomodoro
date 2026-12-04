import type { ComponentType } from "react"
import type { Snapshot } from "@/lib/timer"

export type ColorDef = { key: string; label: string; default: string }

export type TimerViewProps = {
  snap: Snapshot
  /** Resolved colours: the template's defaults with the user's overrides applied. */
  colors: Record<string, string>
  sessions: number
}

/**
 * A template is a full-screen look for the timer. To add one, make a folder in
 * src/templates/, export a Template, and list it in src/templates/index.ts.
 */
export type Template = {
  id: string
  name: string
  description: string
  /** Colours the user can change in Settings → Appearance. */
  colors: ColorDef[]
  /** Background behind the template right now, so the overlay controls can match. */
  background: (props: TimerViewProps) => string
  /** "light" when the overlay controls should be white, "dark" when they should be black. */
  overlay: "light" | "dark"
  View: ComponentType<TimerViewProps>
}

export function formatClock(ms: number) {
  const secs = Math.ceil(ms / 1000)
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return { m: String(m), s: String(s).padStart(2, "0"), secs }
}

export function phaseLabel(snap: Snapshot) {
  if (snap.mode === "done") return "DONE"
  switch (snap.phase?.kind) {
    case "break":
      return "BREAK"
    case "long":
      return "LONG BREAK"
    case "intro":
      return "GET READY"
    default:
      return "WORK"
  }
}
