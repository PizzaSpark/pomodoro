import { DEFAULT_MUSIC, type MusicSettings } from "./music"
import type { SoundSlot } from "./sounds"

export type Settings = {
  workMin: number
  breakMin: number
  sessions: number
  /** Long break after every N work sessions; 0 turns long breaks off. */
  longEvery: number
  longMin: number
  /** "Timer will start in" countdown before the first session; 0 skips it. */
  introSec: number
  /** Tick during the last N seconds of every phase; 0 turns ticking off. */
  tickWindowSec: number
  tickIntervalSec: number
  volume: number
  templateId: string
  /** Per-template colour overrides, keyed by template id then colour key. */
  colors: Record<string, Record<string, string>>
  /** Which sound each slot plays: a built-in id, a custom sound id, or "none". */
  sounds: Record<SoundSlot, string>
  /** Background music from YouTube, played during the phases picked. */
  music: MusicSettings
}

export const DEFAULT_SETTINGS: Settings = {
  workMin: 25,
  breakMin: 5,
  sessions: 4,
  longEvery: 0,
  longMin: 15,
  introSec: 10,
  tickWindowSec: 10,
  tickIntervalSec: 0.5,
  volume: 0.8,
  templateId: "classic",
  colors: {},
  sounds: {
    tick: "builtin:tick",
    toWork: "builtin:alarm",
    toBreak: "builtin:alarm",
    finished: "builtin:alarm",
  },
  music: DEFAULT_MUSIC,
}

const KEY = "pomodoro.settings.v2"

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      sounds: { ...DEFAULT_SETTINGS.sounds, ...(raw.sounds ?? {}) },
      colors: raw.colors ?? {},
      music: {
        ...DEFAULT_MUSIC,
        ...(raw.music ?? {}),
        during: { ...DEFAULT_MUSIC.during, ...(raw.music?.during ?? {}) },
        custom: Array.isArray(raw.music?.custom) ? raw.music.custom : [],
      },
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s))
}
