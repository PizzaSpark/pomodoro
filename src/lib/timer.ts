import { buildPlan, type Phase } from "./plan"
import type { Settings } from "./settings"
import { engine, NONE, type SoundSlot } from "./sounds"

/** In the video the bell starts half a second before the screen flips. */
const BELL_LEAD_SEC = 0.5

const RUN_KEY = "pomodoro.run.v1"
/** Older runs than this aren't offered for resuming. */
const SAVED_RUN_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000

/** A run saved to localStorage: where it was and how much of that phase was left. */
export type SavedRun = { plan: Phase[]; index: number; remainingMs: number; savedAt: number }

export type Mode ="idle" | "running" | "paused" | "done"

export type Snapshot = {
  mode: Mode
  plan: Phase[]
  index: number
  phase: Phase | null
  remainingMs: number
  totalMs: number
  /** Date.now() when this snapshot was taken, so views can extrapolate between updates. */
  at: number
}

/**
 * Wall-clock based pomodoro timer. Phases end at absolute times, so a throttled
 * background tab catches up instead of drifting, and every tick and alarm for
 * the rest of the run is scheduled up front on the Web Audio clock.
 */
export class PomodoroTimer {
  private settings: Settings
  private mode: Mode = "idle"
  private plan: Phase[] = []
  private index = 0
  private endAt = 0
  private pausedLeft = 0
  private loop: number | undefined
  private listeners = new Set<() => void>()
  private snap: Snapshot

  constructor(settings: Settings) {
    this.settings = settings
    this.snap = this.compute()
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getSnapshot = () => this.snap

  private emit() {
    this.snap = this.compute()
    this.persist()
    this.listeners.forEach((l) => l())
  }

  // ---------- resume after the page was closed ----------

  /** Save the run so a reopened page can offer to pick it up. Runs on every update. */
  persist = () => {
    if (this.mode !== "running" && this.mode !== "paused") return
    const remainingMs = this.mode === "running" ? Math.max(0, this.endAt - Date.now()) : this.pausedLeft
    const run: SavedRun = { plan: this.plan, index: this.index, remainingMs, savedAt: Date.now() }
    try {
      localStorage.setItem(RUN_KEY, JSON.stringify(run))
    } catch {
      /* storage full or blocked: resume just won't be offered */
    }
  }

  static loadSaved(): SavedRun | null {
    try {
      const r = JSON.parse(localStorage.getItem(RUN_KEY) ?? "null") as SavedRun | null
      if (!r || !Array.isArray(r.plan) || !r.plan[r.index] || !(r.remainingMs > 0)) return null
      if (Date.now() - r.savedAt > SAVED_RUN_MAX_AGE_MS) return null
      return r
    } catch {
      return null
    }
  }

  static discardSaved() {
    localStorage.removeItem(RUN_KEY)
  }

  /** Put a saved run back, paused where it was left; call resume() to carry on. */
  restore(r: SavedRun) {
    engine.stopAll()
    this.plan = r.plan
    this.index = r.index
    this.pausedLeft = r.remainingMs
    this.setMode("paused")
  }

  private compute(): Snapshot {
    const phase = this.plan[this.index] ?? null
    const idlePhase: Phase = { kind: "work", sec: Math.round(this.settings.workMin * 60), session: 1 }
    const p = this.mode === "idle" ? idlePhase : phase
    const totalMs = (p?.sec ?? 0) * 1000
    const remainingMs =
      this.mode === "idle"
        ? totalMs
        : this.mode === "paused"
          ? this.pausedLeft
          : this.mode === "done"
            ? 0
            : Math.max(0, this.endAt - Date.now())
    return { mode: this.mode, plan: this.plan, index: this.index, phase: p, remainingMs, totalMs, at: Date.now() }
  }

  updateSettings(s: Settings) {
    const prev = this.settings
    this.settings = s
    engine.setVolume(s.volume)
    if (this.mode === "running" && JSON.stringify(prev.sounds) + prev.tickWindowSec + prev.tickIntervalSec !== JSON.stringify(s.sounds) + s.tickWindowSec + s.tickIntervalSec) {
      void this.schedule()
    }
    if (this.mode === "idle") this.emit()
  }

  async start() {
    await engine.unlock()
    engine.setVolume(this.settings.volume)
    this.plan = buildPlan(this.settings)
    this.index = 0
    this.endAt = Date.now() + this.plan[0].sec * 1000
    this.setMode("running")
    await this.schedule()
  }

  pause() {
    if (this.mode !== "running") return
    this.pausedLeft = Math.max(0, this.endAt - Date.now())
    engine.stopAll()
    this.setMode("paused")
  }

  async resume() {
    if (this.mode !== "paused") return
    await engine.unlock()
    this.endAt = Date.now() + this.pausedLeft
    this.setMode("running")
    await this.schedule()
  }

  toggle() {
    if (this.mode === "running") this.pause()
    else if (this.mode === "paused") void this.resume()
    else void this.start()
  }

  skip() {
    if (this.mode !== "running" && this.mode !== "paused") return
    engine.stopAll()
    this.advance(Date.now(), false)
    if (this.mode === "paused") this.pausedLeft = (this.plan[this.index]?.sec ?? 0) * 1000
    if (this.mode === "running") void this.schedule()
    this.emit()
  }

  stop() {
    engine.stopAll()
    this.setMode("idle")
  }

  private setMode(m: Mode) {
    this.mode = m
    if (m === "idle" || m === "done") PomodoroTimer.discardSaved()
    clearTimeout(this.loop)
    this.loop = undefined
    this.emit()
    if (m === "running") this.wakeAtNextSecond()
  }

  /**
   * Wake exactly when the displayed second changes (not on a fixed interval), so
   * the digits flip on the same beat the ticks are scheduled on.
   */
  private wakeAtNextSecond() {
    clearTimeout(this.loop)
    if (this.mode !== "running") return
    const left = this.endAt - Date.now()
    const toBoundary = left > 0 ? left % 1000 || 1000 : 0
    this.loop = window.setTimeout(this.update, toBoundary + 1)
  }

  update = () => {
    if (this.mode !== "running") return
    const now = Date.now()
    const before = this.index
    while (this.mode === "running" && now >= this.endAt) this.advance(now, true)
    this.emit()
    // a new phase began: re-sync its sounds to the clock (leaves the ringing alarm alone)
    if (this.mode === "running" && this.index !== before) void this.schedule(false)
    this.wakeAtNextSecond()
  }

  private advance(now: number, natural: boolean) {
    this.index++
    if (this.index >= this.plan.length) {
      this.setMode("done")
      return
    }
    // natural: carry lateness over so the run stays on the wall clock
    this.endAt = (natural ? this.endAt : now) + this.plan[this.index].sec * 1000
  }

  /** Which sound slot plays when the phase at `i` ends. */
  private endSlot(i: number): SoundSlot {
    const next = this.plan[i + 1]
    if (!next) return "finished"
    return next.kind === "work" ? "toWork" : "toBreak"
  }

  /**
   * Schedules the sounds for the rest of the run, timed like the reference video:
   * the first tick lands the moment the display turns to 0:10, then one on every
   * second and half second, and the bell rings in the last half second (on 0:01),
   * so the screen flips to the next phase while it rings.
   *
   * `hard` stops everything first (start, resume, skip, settings change); otherwise
   * only sounds that haven't started yet are replaced.
   */
  private async schedule(hard = true) {
    if (hard) engine.stopAll()
    const s = this.settings
    const ids = new Set(Object.values(s.sounds).filter((id) => id !== NONE))
    await Promise.all([...ids].map((id) => engine.load(id)))
    if (this.mode !== "running") return
    if (!hard) engine.cancelPending()

    const nowMs = Date.now()
    const base = engine.now
    const ticking = s.sounds.tick !== NONE && s.tickWindowSec > 0 && s.tickIntervalSec > 0
    let endMs = this.endAt
    for (let i = this.index; i < this.plan.length; i++) {
      if (i > this.index) endMs += this.plan[i].sec * 1000
      const endIn = (endMs - nowMs) / 1000
      const dur = this.plan[i].sec
      // the bell takes the last tick's slot
      const bellLead = ticking ? Math.min(BELL_LEAD_SEC, s.tickIntervalSec) : 0
      if (ticking) {
        for (let t = Math.min(s.tickWindowSec, dur); t > bellLead + 1e-6; t -= s.tickIntervalSec) {
          const at = endIn - t
          if (at >= -0.02) engine.playAt(s.sounds.tick, base + at)
        }
      }
      const slotSound = s.sounds[this.endSlot(i)]
      const bellAt = endIn - bellLead
      if (slotSound !== NONE && bellAt >= -0.02) engine.playAt(slotSound, base + bellAt)
    }
  }
}
