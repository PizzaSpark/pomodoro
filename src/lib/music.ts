import type { PhaseKind } from "./plan"

/** A YouTube video or live stream the music player can play. */
export type Station = { id: string; name: string; videoId: string }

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

/** Lofi Girl's 24/7 live radios. Live streams always start at the live edge. */
export const BUILTIN_STATIONS: Station[] = [
  { id: "lofi:synthwave", name: "Synthwave radio 🌌", videoId: "4xDzrJKXOOY" },
  { id: "lofi:jazz", name: "Relaxing jazz 🌹", videoId: "A8jDx9TLMQc" },
  { id: "lofi:rain", name: "Gentle rain ambience 🌧", videoId: "-OekvEFm1lo" },
  { id: "lofi:sad", name: "Sad lofi radio ☔", videoId: "CwPCy1GLS38" },
  { id: "lofi:asian", name: "Asian lofi radio ⛩", videoId: "1Tl2FtV06qo" },
  { id: "lofi:house", name: "Lofi house radio 🌅", videoId: "3PFJ9SETS4M" },
  { id: "lofi:summer", name: "Summer lofi radio ☀️", videoId: "0muHFBSiybw" },
  { id: "lofi:christmas", name: "Christmas lofi radio 🎄", videoId: "4t4AQ15yj1M" },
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

export type MusicState = "off" | "loading" | "playing" | "paused" | "error"

/**
 * One hidden YouTube player. `set(videoId, playing)` is the only control: the
 * player follows it, loading a different video when the station changes.
 */
export class MusicPlayer {
  private player: YTPlayer | null = null
  private ready = false
  private videoId: string | null = null
  private wantPlaying = false
  private volume = 50
  private loadedId: string | null = null
  private listeners = new Set<() => void>()
  state: MusicState = "off"
  private host: HTMLElement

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
    if (this.ready) this.player?.setVolume(this.volume)
  }

  set(videoId: string | null, playing: boolean) {
    this.videoId = videoId
    this.wantPlaying = playing && !!videoId
    if (!videoId) {
      if (this.ready) this.player?.stopVideo()
      this.setState("off")
      return
    }
    if (!this.player) {
      if (this.wantPlaying) void this.create()
      return
    }
    this.apply()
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
          this.player!.setVolume(this.volume)
          this.apply()
        },
        // 1 playing, 2 paused, 3 buffering, 0 ended (a finished video loops)
        onStateChange: (e) => {
          if (e.data === 1) this.setState(this.wantPlaying ? "playing" : "paused")
          else if (e.data === 3 && this.wantPlaying) this.setState("loading")
          else if (e.data === 0 && this.wantPlaying) this.player?.playVideo()
          else if (e.data === 2 && !this.wantPlaying) this.setState("paused")
          // something else paused it (another tab, an ad): ask again
          if (e.data === 2 && this.wantPlaying) this.player?.playVideo()
          if (e.data === 1 && !this.wantPlaying) this.player?.pauseVideo()
        },
        onError: () => this.setState("error"),
      },
    })
  }

  private apply() {
    if (!this.ready || !this.player || !this.videoId) return
    if (this.loadedId !== this.videoId) {
      this.loadedId = this.videoId
      if (this.wantPlaying) {
        this.setState("loading")
        this.player.loadVideoById(this.videoId)
      } else {
        this.player.cueVideoById(this.videoId)
        this.setState("paused")
      }
      return
    }
    if (this.wantPlaying) {
      if (this.state !== "playing") this.setState("loading")
      this.player.playVideo()
    } else {
      this.player.pauseVideo()
      this.setState("paused")
    }
  }
}
