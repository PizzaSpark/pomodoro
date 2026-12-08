import type { Snapshot } from "./timer"

/**
 * Reports this tab's timer to the live sessions server, so the owner can watch
 * everyone's sessions on /admin. Anonymous: a random id per browser, no names.
 * If the server isn't reachable it keeps quietly retrying and the app is unaffected.
 */

/** What one tab tells the server. Mirrored in server/index.mjs. */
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

/** ws(s)://host/live: VITE_LIVE_URL when the server lives elsewhere, else this site. */
export function liveUrl() {
  const env = import.meta.env.VITE_LIVE_URL as string | undefined
  if (env) return env
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/live`
}

const VISITOR_KEY = "pomodoro.visitor"

function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id) {
      id = Math.random().toString(36).slice(2, 10)
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    return "anon"
  }
}

export class LiveReporter {
  private ws: WebSocket | null = null
  private state: LiveState | null = null
  private sentKey = ""
  private retry = 1000
  private timer: number | undefined
  private closed = false
  private visitor = visitorId()

  constructor() {
    this.connect()
  }

  private connect = () => {
    if (this.closed) return
    let ws: WebSocket
    try {
      ws = new WebSocket(liveUrl())
    } catch {
      return
    }
    this.ws = ws
    ws.onopen = () => {
      this.retry = 1000
      this.sentKey = ""
      this.flush()
    }
    ws.onclose = () => {
      this.ws = null
      if (this.closed) return
      this.timer = window.setTimeout(this.connect, this.retry)
      this.retry = Math.min(this.retry * 2, 60_000)
    }
  }

  /** Call with every timer update; only real changes go over the wire. */
  report(state: LiveState) {
    this.state = state
    this.flush()
  }

  private flush() {
    const s = this.state
    if (!s || this.ws?.readyState !== WebSocket.OPEN) return
    // remainingMs changes every second while running; endsAt already says it all
    const key = JSON.stringify({ ...s, remainingMs: s.mode === "running" ? 0 : s.remainingMs, endsAt: Math.round(s.endsAt / 2000) })
    if (key === this.sentKey) return
    this.sentKey = key
    this.ws.send(JSON.stringify({ type: "state", visitor: this.visitor, state: s }))
  }

  close() {
    this.closed = true
    clearTimeout(this.timer)
    this.ws?.close()
  }
}
