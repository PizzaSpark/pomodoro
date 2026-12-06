import type { Snapshot } from "@/lib/timer"

/** Fixed per-phase colours: templates name their colours differently, the tab icon shouldn't care. */
const PHASE_COLOR = { work: "#e5484d", break: "#30a46c", long: "#3e8ed0", intro: "#8b8d98" } as const

/**
 * The tab icon: a ring in the phase's colour that fills as the phase runs, with a
 * pause sign while paused. With no run going it's a tomato.
 */
export function faviconSvg(snap: Snapshot) {
  if (snap.mode !== "running" && snap.mode !== "paused") return TOMATO
  const color = PHASE_COLOR[snap.phase?.kind ?? "work"]
  const paused = snap.mode === "paused"
  // elapsed fraction, in 1/40 steps so the icon isn't redrawn every second
  const frac = Math.round((1 - snap.remainingMs / Math.max(1, snap.totalMs)) * 40) / 40
  const r = 12
  const c = 2 * Math.PI * r
  const ring = `<circle cx="16" cy="16" r="${r}" fill="none" stroke="${color}" stroke-width="6"`
  const center = paused
    ? `<rect x="11" y="10" width="3.5" height="12" rx="1" fill="${color}"/><rect x="17.5" y="10" width="3.5" height="12" rx="1" fill="${color}"/>`
    : `<circle cx="16" cy="16" r="5" fill="${color}"/>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `${ring} opacity=".25"/>` +
    `${ring} stroke-dasharray="${(frac * c).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 16 16)" opacity="${paused ? 0.5 : 1}"/>` +
    center +
    `</svg>`
  )
}

/** Same as public/favicon.svg: shown when no run is going. */
const TOMATO =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><ellipse cx="16" cy="18.5" rx="13" ry="11.5" fill="#e5484d"/><ellipse cx="11" cy="15" rx="3.2" ry="2" fill="#fff" opacity=".35" transform="rotate(-30 11 15)"/><path d="M16 9.5c-1.6-2.4-4.6-3-7-2.2 1.4 1 2.4 2 3 3.4-1.8.2-3.4 1-4.4 2.2 2.6.4 5.6-.2 8.4-1.8 2.8 1.6 5.8 2.2 8.4 1.8-1-1.2-2.6-2-4.4-2.2.6-1.4 1.6-2.4 3-3.4-2.4-.8-5.4-.2-7 2.2z" fill="#30a46c"/><path d="M16 10V4.5" stroke="#2b8a5a" stroke-width="2" stroke-linecap="round"/></svg>`

let last = ""
export function setFavicon(svg: string) {
  if (svg === last) return
  last = svg
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (link) link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`
}
