/**
 * Sounds: built-in ones (files from the reference video plus a few synthesized),
 * custom ones the user uploads (kept in IndexedDB), and the Web Audio engine that
 * schedules them sample-accurately so background tabs stay on time.
 */

export type SoundSlot = "tick" | "toWork" | "toBreak" | "finished"

export const SLOT_INFO: Record<SoundSlot, { label: string; description: string }> = {
  tick: { label: "Countdown tick", description: "Repeats during the last seconds of every phase." },
  toWork: { label: "Work starts", description: "When the intro or a break ends." },
  toBreak: { label: "Break starts", description: "When a work session ends." },
  finished: { label: "All done", description: "When the last session ends." },
}

export type SoundOption = { id: string; name: string; builtin: boolean }

type Synth = (ctx: OfflineAudioContext) => void

const tone = (ctx: OfflineAudioContext, freq: number, start: number, dur: number, peak = 0.5, type: OscillatorType = "sine") => {
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(0, start)
  g.gain.linearRampToValueAtTime(peak, start + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(g).connect(ctx.destination)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

const BUILTINS: Record<string, { name: string; url?: string; synth?: Synth; length?: number }> = {
  "builtin:tick": { name: "Clock tick (video)", url: "/sounds/tick.mp3" },
  "builtin:alarm": { name: "Alarm bell (video)", url: "/sounds/alarm.mp3" },
  "builtin:beep": {
    name: "Digital beeps",
    length: 1.2,
    synth: (c) => [0, 0.25, 0.5].forEach((t) => tone(c, 1046, t, 0.16, 0.35, "square")),
  },
  "builtin:chime": {
    name: "Soft chime",
    length: 2.6,
    synth: (c) => {
      tone(c, 784, 0, 1.6, 0.4)
      tone(c, 1175, 0.35, 2.2, 0.35)
    },
  },
  "builtin:click": { name: "Soft click", length: 0.12, synth: (c) => tone(c, 1800, 0, 0.05, 0.4, "triangle") },
}

export const NONE = "none"

// ---------- custom sounds (IndexedDB) ----------

type StoredSound = { id: string; name: string; blob: Blob; added: number }

const DB = "pomodoro-sounds"
const STORE = "sounds"

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

export async function listCustomSounds(): Promise<SoundOption[]> {
  const all = await tx<StoredSound[]>("readonly", (s) => s.getAll())
  return all.sort((a, b) => a.added - b.added).map((s) => ({ id: s.id, name: s.name, builtin: false }))
}

export async function addCustomSound(file: File): Promise<SoundOption> {
  const id = `custom:${crypto.randomUUID()}`
  const name = file.name.replace(/\.[^.]+$/, "")
  await tx("readwrite", (s) => s.put({ id, name, blob: file, added: Date.now() } satisfies StoredSound))
  return { id, name, builtin: false }
}

export async function deleteCustomSound(id: string) {
  await tx("readwrite", (s) => s.delete(id))
  engine.forget(id)
}

export function builtinSounds(): SoundOption[] {
  return Object.entries(BUILTINS).map(([id, b]) => ({ id, name: b.name, builtin: true }))
}

// ---------- engine ----------

class SoundEngine {
  private ctx: AudioContext | null = null
  private gain: GainNode | null = null
  private buffers = new Map<string, AudioBuffer>()
  private loading = new Map<string, Promise<AudioBuffer | null>>()
  private playing = new Map<AudioBufferSourceNode, number>()

  /** Must be called from a user gesture the first time (browser autoplay rules). */
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.gain = this.ctx.createGain()
      this.gain.connect(this.ctx.destination)
    }
    if (this.ctx.state === "suspended") await this.ctx.resume()
  }

  setVolume(v: number) {
    if (this.gain) this.gain.gain.value = v
  }

  get now() {
    return this.ctx?.currentTime ?? 0
  }

  forget(id: string) {
    this.buffers.delete(id)
    this.loading.delete(id)
  }

  load(id: string): Promise<AudioBuffer | null> {
    if (id === NONE || !this.ctx) return Promise.resolve(null)
    const have = this.buffers.get(id)
    if (have) return Promise.resolve(have)
    let p = this.loading.get(id)
    if (!p) {
      p = this.decode(id)
        .then((b) => {
          if (b) this.buffers.set(id, b)
          return b
        })
        .catch((e) => {
          console.warn("Could not load sound", id, e)
          this.loading.delete(id)
          return null
        })
      this.loading.set(id, p)
    }
    return p
  }

  private async decode(id: string): Promise<AudioBuffer | null> {
    const ctx = this.ctx!
    const b = BUILTINS[id]
    if (b?.url) return ctx.decodeAudioData(await (await fetch(b.url)).arrayBuffer())
    if (b?.synth) {
      const off = new OfflineAudioContext(1, Math.ceil(44100 * (b.length ?? 1)), 44100)
      b.synth(off)
      return off.startRendering()
    }
    if (id.startsWith("custom:")) {
      const rec = await tx<StoredSound | undefined>("readonly", (s) => s.get(id))
      if (!rec) return null
      return ctx.decodeAudioData(await rec.blob.arrayBuffer())
    }
    return null
  }

  /** Play a loaded sound at an AudioContext time (or now). */
  playAt(id: string, when?: number) {
    const buf = this.buffers.get(id)
    if (!this.ctx || !this.gain || !buf) return
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.connect(this.gain)
    // start early by the output latency so the sound reaches the speakers on time
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0
    const at = Math.max(this.ctx.currentTime, (when ?? 0) - latency)
    src.start(at)
    this.playing.set(src, at)
    src.onended = () => this.playing.delete(src)
  }

  /** Cancel scheduled sounds that haven't started yet; ones already playing ring out. */
  cancelPending() {
    const now = this.now
    for (const [s, at] of this.playing) {
      if (at > now + 0.005) {
        try {
          s.stop()
        } catch {
          /* already stopped */
        }
        this.playing.delete(s)
      }
    }
  }

  async preview(id: string) {
    await this.unlock()
    await this.load(id)
    this.playAt(id)
  }

  stopAll() {
    for (const s of this.playing.keys()) {
      try {
        s.stop()
      } catch {
        /* already stopped */
      }
    }
    this.playing.clear()
  }
}

export const engine = new SoundEngine()
