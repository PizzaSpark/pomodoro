import "@fontsource/roboto/300.css"
import "@fontsource/roboto/400.css"
import { formatClock, phaseLabel, type Template, type TimerViewProps } from "../types"
import { useSmoothProgress } from "../use-smooth-progress"

/**
 * "Classic": the flat blue / green study-timer look from the reference video.
 * Positions are percentages of the 16:9 frame it was measured from.
 */
const pick = ({ snap, colors }: TimerViewProps) => {
  const k = snap.phase?.kind
  if (k === "break") return colors.break
  if (k === "long") return colors.long
  return colors.work
}

function ClassicView(props: TimerViewProps) {
  const { snap, colors } = props
  const fg = colors.text
  const font = { fontFamily: "Roboto, system-ui, sans-serif" }

  if (snap.phase?.kind === "intro" && snap.mode !== "idle" && snap.mode !== "done") {
    const n = Math.ceil(snap.remainingMs / 1000)
    return (
      // one column, so the label and the ring can never overlap whatever the window's shape
      <div
        className="absolute inset-0 flex select-none flex-col items-center justify-center pt-[4vh]"
        style={{ ...font, color: fg, fontWeight: 300, gap: "min(4vh, 4vw)" }}
      >
        <p className="m-0 text-center leading-none" style={{ fontSize: "min(4.6vh, 5vw)" }}>
          Timer will start in
        </p>
        <div
          className="grid aspect-square shrink-0 place-items-center rounded-full leading-none"
          style={{ width: "min(52vh, 70vw)", border: `max(2px, .45vh) solid ${fg}`, fontSize: "min(15vh, 20vw)" }}
        >
          {n}
        </div>
      </div>
    )
  }

  const { m, s } = formatClock(snap.remainingMs)
  const session = snap.phase?.session ?? 1

  return (
    // Landscape: the video's 16:9 frame positions. Portrait (phones): the label,
    // clock and line close up around the middle, so they read as one group.
    <div className="absolute inset-0 select-none" style={{ ...font, color: fg, fontWeight: 300 }}>
      <p
        className="absolute inset-x-0 top-[21.9%] m-0 -translate-y-1/2 text-center text-[min(6.4vh,3.6vw)] tracking-[.04em] portrait:top-[calc(50%-21vw)] portrait:text-[max(15px,5.2vw)]"
        style={{ fontWeight: 400 }}
      >
        {phaseLabel(snap)}
      </p>
      <div
        className={`absolute inset-x-0 top-[53.8%] -translate-y-1/2 whitespace-nowrap text-center text-[min(39vh,22vw)] tabular-nums leading-none portrait:top-1/2 portrait:text-[26vw] ${
          snap.mode === "paused" ? "animate-breathe" : ""
        }`}
      >
        {m}
        <span className="mx-[.16em] inline-block -translate-y-[.06em]">:</span>
        {s}
      </div>
      <div className="absolute inset-x-0 top-[80.6%] h-[max(3px,1.7vh)] portrait:top-[calc(50%+18vw)] portrait:h-[max(4px,1.3vw)]">
        <ProgressFill snap={snap} color={fg} />
      </div>
      {(snap.mode === "running" || snap.mode === "paused") && (
        <p className="absolute inset-x-0 bottom-[5%] m-0 text-center text-[max(11px,min(2.6vh,1.6vw))] tracking-[.08em] opacity-75 portrait:bottom-[max(6%,env(safe-area-inset-bottom))]">
          SESSION {session} OF {props.sessions}
        </p>
      )}
    </div>
  )
}

/** The bar redraws every frame on its own, so it glides instead of stepping. */
function ProgressFill({ snap, color }: { snap: TimerViewProps["snap"]; color: string }) {
  const ref = useSmoothProgress<HTMLDivElement>(snap, (el, p) => {
    el.style.transform = `scaleX(${p})`
  })
  return <div ref={ref} className="h-full w-full origin-left will-change-transform" style={{ background: color, transform: "scaleX(0)" }} />
}

export const classic: Template = {
  id: "classic",
  name: "Classic",
  description: "Flat blue for work, green for breaks, with a thin progress line, like the study-timer video.",
  colors: [
    { key: "work", label: "Work", default: "#4e96c8" },
    { key: "break", label: "Break", default: "#53b57b" },
    { key: "long", label: "Long break", default: "#8a6fc4" },
    { key: "text", label: "Text", default: "#ffffff" },
  ],
  background: pick,
  overlay: "light",
  View: ClassicView,
}
