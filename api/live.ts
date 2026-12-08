// Live sessions, as a Vercel function.
//
//   POST /api/live   every open pomodoro tab checks in: on each change and every
//                    ~20 s (src/lib/live.ts). {leave: true} when the tab closes.
//   GET  /api/live   the /admin page reads every tab seen in the last 90 s.
//                    Needs "Authorization: Bearer <ADMIN_KEY>".
//
// Stored in Upstash Redis as one hash, tab id -> JSON. Connect a database in
// Vercel (Storage -> Upstash for Redis) and it sets KV_REST_API_URL/TOKEN. With
// no database configured (local dev) it falls back to memory.

import { Redis } from "@upstash/redis"

/** A tab not heard from in this long has gone (closed, crashed, laptop asleep). */
const STALE_MS = 90_000
const HASH = "pomodoro:live"

type Device = { os: string; browser: string; mobile: boolean }
type Entry = {
  conn: string
  visitor: string
  device: Device
  connectedAt: number
  updatedAt: number
  state: ReturnType<typeof clean>
}

// ---------- storage ----------

interface Store {
  get(conn: string): Promise<Entry | null>
  set(conn: string, e: Entry): Promise<void>
  all(): Promise<Entry[]>
  remove(conns: string[]): Promise<void>
}

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN

function redisStore(redis: Redis): Store {
  return {
    get: async (conn) => (await redis.hget<Entry>(HASH, conn)) ?? null,
    set: async (conn, e) => void (await redis.hset(HASH, { [conn]: e })),
    all: async () => Object.values((await redis.hgetall<Record<string, Entry>>(HASH)) ?? {}),
    remove: async (conns) => void (conns.length && (await redis.hdel(HASH, ...conns))),
  }
}

function memoryStore(): Store {
  const g = globalThis as unknown as { __liveMem?: Map<string, Entry> }
  const m = (g.__liveMem ??= new Map())
  return {
    get: async (conn) => m.get(conn) ?? null,
    set: async (conn, e) => void m.set(conn, e),
    all: async () => [...m.values()],
    remove: async (conns) => conns.forEach((c) => m.delete(c)),
  }
}

const store: Store = url && token ? redisStore(new Redis({ url, token })) : memoryStore()

// ---------- handlers ----------

export async function POST(req: Request) {
  const text = await req.text()
  if (text.length > 4096) return new Response("too big", { status: 413 })
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(text)
  } catch {
    return new Response("bad json", { status: 400 })
  }
  const conn = String(msg.conn ?? "")
  if (!/^[a-z0-9]{6,16}$/.test(conn)) return new Response("bad id", { status: 400 })

  if (msg.leave) {
    await store.remove([conn])
    return new Response(null, { status: 204 })
  }
  const now = Date.now()
  const prev = await store.get(conn)
  await store.set(conn, {
    conn,
    visitor: String(msg.visitor ?? "").slice(0, 16),
    device: device(req.headers.get("user-agent") ?? ""),
    connectedAt: prev?.connectedAt ?? now,
    updatedAt: now,
    state: clean(msg.state),
  })
  return new Response(null, { status: 204 })
}

export async function GET(req: Request) {
  const key = process.env.ADMIN_KEY
  if (!key || req.headers.get("authorization") !== `Bearer ${key}`) {
    return new Response("wrong key", { status: 401 })
  }
  const now = Date.now()
  const all = await store.all()
  const stale = all.filter((e) => now - e.updatedAt > STALE_MS)
  await store.remove(stale.map((e) => e.conn))
  const sessions = all.filter((e) => now - e.updatedAt <= STALE_MS)
  return Response.json({ now, sessions }, { headers: { "cache-control": "no-store" } })
}

// ---------- helpers ----------

/** Only the fields the admin page shows, with sane types. */
function clean(s: unknown) {
  if (!s || typeof s !== "object") return null
  const o = s as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0)
  const modes = ["idle", "running", "paused", "done"] as const
  const kinds = ["intro", "work", "break", "long"] as const
  return {
    mode: modes.find((m) => m === o.mode) ?? "idle",
    kind: kinds.find((k) => k === o.kind) ?? null,
    session: num(o.session),
    sessions: num(o.sessions),
    remainingMs: num(o.remainingMs),
    totalMs: num(o.totalMs),
    endsAt: num(o.endsAt),
    template: String(o.template ?? "").slice(0, 40),
    music: String(o.music ?? "").slice(0, 80),
  }
}

function device(ua: string): Device {
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux|CrOS/.test(ua)
            ? "Linux"
            : "Unknown"
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser"
  return { os, browser, mobile: /Mobi|iPhone|Android/.test(ua) }
}
