import type { Snapshot } from "./timer"

/**
 * Checks this tab's timer in with /api/live (api/live.ts), so the owner can watch
 * everyone's sessions on /admin. Anonymous: a random id per browser, no names.
 * If the check-in fails, the next one just tries again and the app is unaffected.
 */

/** What one tab tells the server. Mirrored by clean() in api/live.ts. */
export type LiveState = {
  mode: Snapshot["mode"]
  kind: "intro" | "work" | "break" | "long" | null
  session: number
  sessions: number
  remainingMs: number
  totalMs: number
  /** Date.now() at which the phase ends, while running; 0 otherwise. */
  endsAt: number
  template: string
  music: string
}

export type LiveSession = {
  conn: string
  visitor: string
  device: { os: string; browser: string; mobile: boolean }
  connectedAt: number
  updatedAt: number
  state: LiveState | null
}

export const LIVE_ENDPOINT = "/api/live"
/** Check in this often even when nothing changed, so the tab counts as still open. */
const HEARTBEAT_MS = 20_000
/** Changes within this window go out as one check-in. */
const DEBOUNCE_MS = 1_000

const VISITOR_KEY = "pomodoro.visitor"

const randomId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0")

function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id) {
      id = randomId()
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    return "anon"
  }
}

export class LiveReporter {
  /** One per open tab. */
  private conn = randomId()
  private visitor = visitorId()
  private state: LiveState | null = null
  private sentKey = ""
  private debounce: number | undefined
  private heartbeat: number

  constructor() {
    this.heartbeat = window.setInterval(() => this.send(true), HEARTBEAT_MS)
    window.addEventListener("pagehide", this.leave)
  }

  /** Call with every timer update; only real changes go out, batched. */
  report(state: LiveState) {
    this.state = state
    // a check-in already waiting picks up the latest state when it fires (not
    // restarted: while running this is called every second)
    if (this.key(state) === this.sentKey || this.debounce !== undefined) return
    this.debounce = window.setTimeout(() => this.send(false), DEBOUNCE_MS)
  }

  // remainingMs changes every second while running; endsAt already says it all
  private key(s: LiveState) {
    return JSON.stringify({ ...s, remainingMs: s.mode === "running" ? 0 : s.remainingMs, endsAt: Math.round(s.endsAt / 2000) })
  }

  private send(force: boolean) {
    clearTimeout(this.debounce)
    this.debounce = undefined
    const s = this.state
    if (!s) return
    const key = this.key(s)
    if (!force && key === this.sentKey) return
    this.sentKey = key
    fetch(LIVE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conn: this.conn, visitor: this.visitor, state: s }),
      keepalive: true,
    }).catch(() => {
      this.sentKey = "" // try again with the next update or heartbeat
    })
  }

  /** The tab is closing: drop it from the list straight away. */
  private leave = () => {
    navigator.sendBeacon?.(LIVE_ENDPOINT, JSON.stringify({ conn: this.conn, leave: true }))
  }

  close() {
    clearInterval(this.heartbeat)
    clearTimeout(this.debounce)
    window.removeEventListener("pagehide", this.leave)
    this.leave()
  }
}
