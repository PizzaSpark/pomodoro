import { formatClock, phaseLabel, type Template, type TimerViewProps } from "../types"
import { useSmoothProgress } from "../use-smooth-progress"

/** "Midnight": a dark screen with a progress ring. A second look to show how templates plug in. */
function MidnightView({ snap, colors, sessions }: TimerViewProps) {
  const kind = snap.phase?.kind
  const accent = kind === "break" ? colors.break : kind === "long" ? colors.long : colors.work
  const { m, s } = formatClock(snap.remainingMs)
  const R = 46
  const C = 2 * Math.PI * R
  const ring = useSmoothProgress<SVGCircleElement>(snap, (el, p) => {
    el.style.strokeDashoffset = String(C * (1 - p))
  })
  const intro = kind === "intro" && snap.mode !== "idle" && snap.mode !== "done"

  return (
    <div className="absolute inset-0 grid select-none place-items-center" style={{ color: colors.text }}>
      <div className="relative aspect-square" style={{ width: "min(72vh, 80vw)" }}>
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke={colors.track} strokeWidth="1.6" />
          <circle
            ref={ring}
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke={accent}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C}
            style={{ transition: "stroke .6s" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-[2vh]">
          <span className="font-medium tracking-[.3em]" style={{ color: accent, fontSize: "max(11px, min(2.6vh, 3vw))" }}>
            {intro ? "STARTING IN" : phaseLabel(snap)}
          </span>
          <span
            className={`font-light tabular-nums leading-none ${snap.mode === "paused" ? "animate-breathe" : ""}`}
            style={{ fontSize: intro ? "min(20vh, 22vw)" : "min(15vh, 16vw)" }}
          >
            {intro ? Math.ceil(snap.remainingMs / 1000) : `${m}:${s}`}
          </span>
          {!intro && snap.mode !== "idle" && (
            <span className="opacity-50" style={{ fontSize: "max(11px, min(2vh, 2.6vw))" }}>
              {snap.mode === "done" ? "All sessions done" : `Session ${snap.phase?.session} of ${sessions}`}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export const midnight: Template = {
  id: "midnight",
  name: "Midnight",
  description: "A dark screen with a ring that fills as the time runs down.",
  colors: [
    { key: "background", label: "Background", default: "#0d1117" },
    { key: "work", label: "Work", default: "#ff6b6b" },
    { key: "break", label: "Break", default: "#4fd1a5" },
    { key: "long", label: "Long break", default: "#7aa2ff" },
    { key: "track", label: "Ring track", default: "#232a35" },
    { key: "text", label: "Text", default: "#e6edf3" },
  ],
  background: ({ colors }) => colors.background,
  overlay: "light",
  View: MidnightView,
}
