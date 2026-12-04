import { useEffect, useRef } from "react"
import type { Snapshot } from "@/lib/timer"

/** Progress (0 to 1) of the current phase at this moment, extrapolated from the snapshot. */
export function progressAt(snap: Snapshot, now = Date.now()) {
  if (snap.mode === "done") return 1
  if (snap.mode === "idle" || !snap.totalMs) return 0
  const left = snap.mode === "running" ? Math.max(0, snap.remainingMs - (now - snap.at)) : snap.remainingMs
  return Math.min(1, Math.max(0, 1 - left / snap.totalMs))
}

/**
 * Drives a progress visual every animation frame, straight on the DOM (no React
 * re-render), so it moves smoothly instead of stepping with the timer's updates.
 * `apply` gets the element and the progress from 0 to 1.
 */
export function useSmoothProgress<T extends Element>(snap: Snapshot, apply: (el: T, progress: number) => void) {
  const ref = useRef<T>(null)
  const applyRef = useRef(apply)
  useEffect(() => {
    applyRef.current = apply
  })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (snap.mode !== "running") {
      applyRef.current(el, progressAt(snap))
      return
    }
    let raf = 0
    const frame = () => {
      applyRef.current(el, progressAt(snap))
      raf = requestAnimationFrame(frame)
    }
    frame()
    return () => cancelAnimationFrame(raf)
  }, [snap])

  return ref
}
