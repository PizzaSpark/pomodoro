import type { PhaseKind } from "./plan"

/** A YouTube video or live stream the music player can play. */
export type Station = {
  id: string
  name: string
  videoId: string
  /** Extra words the station search matches on. */
  tags?: string
}

export type MusicSettings = {
  /** Station id to play, or "none" for no music. */
  stationId: string
  /** Which phases the music plays during. */
  during: Record<PhaseKind, boolean>
  /** 0–1, separate from the bell and tick volume. */
  volume: number
  /** Stations added from a pasted YouTube link. */
  custom: Station[]
}

export const NO_MUSIC = "none"

/**
 * Lofi Girl's 24/7 live radios, as on her channel in December 2026. If she ends
 * one and starts a new stream it gets a new id, and that station will fail to play.
 */
export const BUILTIN_STATIONS: Station[] = [
  // the main one first, then the rest roughly by mood
  { id: "lofi:study", name: "Lofi hip hop radio 📚", videoId: "rFZHOHl-L8A", tags: "beats relax study focus main" },
  { id: "lofi:synthwave", name: "Synthwave radio 🌌", videoId: "4xDzrJKXOOY", tags: "retro 80s chill game electronic" },
  { id: "lofi:jazz", name: "Relaxing jazz 🌹", videoId: "A8jDx9TLMQc", tags: "cozy study chill" },
  { id: "lofi:jazzlofi", name: "Jazz lofi radio 🎷", videoId: "E2vONfzoyRI", tags: "beats chill study saxophone" },
  { id: "lofi:piano", name: "Relaxing piano radio 🎹", videoId: "N0snMcR6aaA", tags: "calm focus instrumental" },
  { id: "lofi:classical", name: "Classical music radio 🎻", videoId: "jXAEIWcGXwE", tags: "read study orchestra" },
  { id: "lofi:guitar", name: "Chill guitar radio 🎸", videoId: "E_XmwjgRLz8", tags: "acoustic study relax" },
  { id: "lofi:house", name: "Lofi house radio 🌅", videoId: "3PFJ9SETS4M", tags: "lounge vibe dance electronic" },
  { id: "lofi:asian", name: "Asian lofi radio ⛩", videoId: "1Tl2FtV06qo", tags: "japanese chinese relax study" },
  { id: "lofi:medieval", name: "Medieval lofi radio 🏰", videoId: "IxPANmjPaek", tags: "fantasy bard scribe" },
  { id: "lofi:sad", name: "Sad lofi radio ☔", videoId: "CwPCy1GLS38", tags: "rainy melancholy" },
  { id: "lofi:summer", name: "Summer lofi radio ☀️", videoId: "0muHFBSiybw", tags: "happy mood upbeat" },
  { id: "lofi:christmas", name: "Christmas lofi radio 🎄", videoId: "4t4AQ15yj1M", tags: "holiday winter cozy xmas" },
  { id: "lofi:halloween", name: "Halloween ambience 🎃", videoId: "0sfDth4lMLc", tags: "spooky autumn" },
  { id: "lofi:synthambient", name: "Synth ambient radio 🌌", videoId: "GSfT7H87zq4", tags: "deep space sleep" },
  { id: "lofi:darkambient", name: "Dark ambient radio 🌃", videoId: "S_MOd40zlYU", tags: "escape dream night" },
  { id: "lofi:sleepy", name: "Lofi hip hop radio 💤", videoId: "JD-kMIpDfnY", tags: "beats sleep chill" },
  { id: "lofi:sleeplofi", name: "Sleep lofi radio 🌌", videoId: "VAlMDl00mYY", tags: "relaxing dream" },
  { id: "lofi:sleepambient", name: "Sleep ambient music 💤", videoId: "xORCbIptqcc", tags: "relaxing fall asleep" },
  { id: "lofi:rain", name: "Gentle rain ambience 🌧", videoId: "-OekvEFm1lo", tags: "nature sounds cozy no music" },
  { id: "lofi:fireplace", name: "Fireplace ambience 🔥", videoId: "q_4KI-ChIIs", tags: "fire crackling cozy no music" },
]

export const DEFAULT_MUSIC: MusicSettings = {
  stationId: NO_MUSIC,
  during: { intro: false, work: true, break: false, long: false },
  volume: 0.5,
  custom: [],
}

export const PHASE_NAMES: Record<PhaseKind, string> = {
  work: "Work",
  break: "Breaks",
  long: "Long breaks",
  intro: "Start countdown",
}

export function allStations(m: MusicSettings) {
  return [...BUILTIN_STATIONS, ...m.custom]
}

export function findStation(m: MusicSettings): Station | null {
  return allStations(m).find((s) => s.id === m.stationId) ?? null
}

/** Pulls the 11-character video id out of any YouTube link (watch, youtu.be, live, shorts, embed) or a bare id. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  try {
    const u = new URL(s.includes("://") ? s : `https://${s}`)
    const host = u.hostname.replace(/^(www|m|music)\./, "")
    if (host === "youtu.be") return idOrNull(u.pathname.slice(1))
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v")
      if (v) return idOrNull(v)
      const m = u.pathname.match(/^\/(?:live|shorts|embed|v)\/([\w-]{11})/)
      if (m) return m[1]
    }
  } catch {
    /* not a URL */
  }
  return null
}

function idOrNull(s: string) {
  const id = s.slice(0, 11)
  return /^[\w-]{11}$/.test(id) ? id : null
}

/** Looks up a video's title without an API key; falls back to null if it can't. */
export async function fetchYouTubeTitle(videoId: string): Promise<string | null> {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`
    const r = await fetch(url)
    if (!r.ok) return null
    const j = (await r.json()) as { title?: string }
    return j.title ?? null
  } catch {
    return null
  }
}

// ---------- YouTube IFrame player ----------

type YTPlayer = {
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  loadVideoById(id: string): void
  cueVideoById(id: string): void
  setVolume(v: number): void
  getVideoData?(): { video_id?: string }
  destroy(): void
}

type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      width?: number
      height?: number
      videoId?: string
      playerVars?: Record<string, number | string>
      events?: {
        onReady?: () => void
        onStateChange?: (e: { data: number }) => void
        onError?: (e: { data: number }) => void
      }
    },
  ) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<YTNamespace> | null = null

function loadApi(): Promise<YTNamespace> {
  if (apiPromise) return apiPromise
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      resolve(window.YT!)
    }
    const s = document.createElement("script")
    s.src = "https://www.youtube.com/iframe_api"
    s.async = true
    s.onerror = () => {
      apiPromise = null
      reject(new Error("Couldn't load the YouTube player"))
    }
    document.head.appendChild(s)
  })
  return apiPromise
}

export type MusicState = "off" | "loading" | "playing" | "quiet" | "error"

const FADE_IN_MS = 2500
const FADE_OUT_MS = 1500

/**
 * One hidden YouTube player, driven by `set(videoId, audible, active)`:
 * - audible: fades the music in (starting it if needed).
 * - not audible during a run (`active`, e.g. a break or a pause): fades it out.
 *   A live stream keeps playing silently so it comes back at once; a normal
 *   video pauses after the fade so it doesn't play on unheard.
 * - not active (stopped or finished): fades out, then pauses.
 */
export class MusicPlayer {
  private player: YTPlayer | null = null
  private ready = false
  private host: HTMLElement
  private videoId: string | null = null
  private loadedId: string | null = null
  private audible = false
  private active = false
  private playing = false
  /** Target volume and the volume right now, both 0–100. */
  private volume = 50
  private current = 0
  private fade: number | undefined
  private listeners = new Set<() => void>()
  state: MusicState = "off"

  constructor(host: HTMLElement) {
    this.host = host
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getState = () => this.state

  private setState(s: MusicState) {
    if (s === this.state) return
    this.state = s
    this.listeners.forEach((l) => l())
  }

  setVolume(v: number) {
    this.volume = Math.round(Math.min(1, Math.max(0, v)) * 100)
    if (this.audible && this.playing) this.fadeTo(this.volume, 150)
  }

  set(videoId: string | null, audible: boolean, active: boolean) {
    this.videoId = videoId
    this.audible = audible && !!videoId
    this.active = active
    if (!videoId) {
      this.fadeTo(0, FADE_OUT_MS, () => this.player?.stopVideo())
      this.setState("off")
      return
    }
    if (!this.player) {
      if (this.audible) void this.create()
      return
    }
    this.apply()
  }

  /** Whether the loaded video is a live stream (YouTube reports it once it plays). */
  private isLive() {
    try {
      return !!(this.player?.getVideoData?.() as { isLive?: boolean } | undefined)?.isLive
    } catch {
      return false
    }
  }

  /** Keep a silent stream running: only live ones, only mid-run. */
  private keepRunning() {
    return this.active && this.isLive()
  }

  /** Moves the volume to `target` over `ms`, then calls `done`. A new fade cancels the old one and its `done`. */
  private fadeTo(target: number, ms: number, done?: () => void) {
    clearInterval(this.fade)
    this.fade = undefined
    if (!this.ready || !this.player) return
    const from = this.current
    // We hear loudness on a log scale, so stepping the volume number evenly
    // jumps at the start of a fade-in and hangs at the end of a fade-out. Fade
    // in a perceptual space instead (volume ∝ loudness²), eased at both ends.
    const lFrom = Math.sqrt(from / 100)
    const lTo = Math.sqrt(target / 100)
    const t0 = performance.now()
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / ms)
      const k = (1 - Math.cos(Math.PI * t)) / 2
      const l = lFrom + (lTo - lFrom) * k
      this.current = 100 * l * l
      this.player?.setVolume(Math.round(this.current))
      if (t >= 1) {
        clearInterval(this.fade)
        this.fade = undefined
        done?.()
      }
    }
    if (from === target) return void done?.()
    this.fade = window.setInterval(step, 40)
    step()
  }

  private fadeOut() {
    this.setState("quiet")
    this.fadeTo(0, FADE_OUT_MS, () => {
      if (!this.audible && !this.keepRunning()) this.player?.pauseVideo()
    })
  }

  private async create() {
    this.setState("loading")
    let YT: YTNamespace
    try {
      YT = await loadApi()
    } catch {
      this.setState("error")
      return
    }
    if (this.player) return
    const el = document.createElement("div")
    this.host.appendChild(el)
    this.player = new YT.Player(el, {
      width: 200,
      height: 200,
      playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, iv_load_policy: 3 },
      events: {
        onReady: () => {
          this.ready = true
          this.current = 0
          this.player!.setVolume(0)
          this.apply()
        },
        // 1 playing, 2 paused, 3 buffering, 0 ended
        onStateChange: (e) => {
          this.playing = e.data === 1
          if (e.data === 1) {
            if (this.audible) {
              this.setState("playing")
              this.fadeTo(this.volume, FADE_IN_MS)
            } else if (!this.fade && !this.keepRunning()) this.player?.pauseVideo()
          } else if (e.data === 3 && this.audible && this.state !== "playing") this.setState("loading")
          // a finished video loops; something else pausing it (an ad, another tab) is undone
          else if ((e.data === 0 || e.data === 2) && (this.audible || (e.data === 0 && this.keepRunning()))) this.player?.playVideo()
        },
        onError: () => this.setState("error"),
      },
    })
  }

  private apply() {
    if (!this.ready || !this.player || !this.videoId) return
    if (this.loadedId !== this.videoId) {
      // a new station starts silent and fades in once it is actually playing
      this.loadedId = this.videoId
      clearInterval(this.fade)
      this.fade = undefined
      this.current = 0
      this.player.setVolume(0)
      if (this.audible) {
        this.setState("loading")
        this.player.loadVideoById(this.videoId)
      } else {
        this.player.cueVideoById(this.videoId)
        this.setState("quiet")
      }
      return
    }
    if (this.audible) {
      if (this.playing) {
        this.setState("playing")
        this.fadeTo(this.volume, FADE_IN_MS)
      } else {
        this.setState("loading")
        this.player.playVideo()
      }
    } else this.fadeOut()
  }
}
