// Live sessions server: every open pomodoro tab reports its timer here over a
// WebSocket, and the /admin page (with ADMIN_KEY) watches them all in real time.
// It also serves the built app from dist/, so one process can host everything.
//
//   ADMIN_KEY=some-secret PORT=8787 node server/index.mjs

import { createReadStream, existsSync, statSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { WebSocketServer } from "ws"

const PORT = Number(process.env.PORT) || 8787
const ADMIN_KEY = process.env.ADMIN_KEY || ""
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist")

if (!ADMIN_KEY) console.warn("ADMIN_KEY is not set: the admin page will refuse every key.")

/** @type {Map<import("ws").WebSocket, any>} one entry per open app tab */
const clients = new Map()
/** @type {Set<import("ws").WebSocket>} */
const admins = new Set()

// ---------- static files (the built app) ----------

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".json": "application/json",
}

const http = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x")
  if (url.pathname === "/health") return res.end("ok")
  if (!existsSync(DIST)) {
    res.writeHead(404).end("No dist/ folder: run `pnpm build`, or use `pnpm dev` for the app.")
    return
  }
  let file = path.join(DIST, decodeURIComponent(url.pathname))
  if (!file.startsWith(DIST + path.sep) || !existsSync(file) || statSync(file).isDirectory()) {
    file = path.join(DIST, "index.html") // single-page app: /admin and friends get the app
  }
  const ext = path.extname(file)
  res.writeHead(200, {
    "content-type": TYPES[ext] ?? "application/octet-stream",
    "cache-control": file.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
  })
  createReadStream(file).pipe(res)
})

// ---------- live sessions ----------

const wss = new WebSocketServer({ server: http, path: "/live", maxPayload: 16 * 1024 })

wss.on("connection", (ws, req) => {
  const url = new URL(req.url ?? "/", "http://x")
  const key = url.searchParams.get("admin")

  if (key !== null) {
    if (!ADMIN_KEY || key !== ADMIN_KEY) {
      ws.close(4001, "wrong key")
      return
    }
    admins.add(ws)
    ws.send(JSON.stringify({ type: "sessions", sessions: list() }))
    ws.on("close", () => admins.delete(ws))
    return
  }

  clients.set(ws, {
    conn: Math.random().toString(36).slice(2, 10),
    visitor: "",
    device: device(req.headers["user-agent"] ?? ""),
    connectedAt: Date.now(),
    updatedAt: Date.now(),
    state: null,
  })
  broadcast()

  ws.on("message", (data) => {
    const entry = clients.get(ws)
    if (!entry) return
    let msg
    try {
      msg = JSON.parse(String(data))
    } catch {
      return
    }
    if (msg?.type !== "state") return
    entry.visitor = String(msg.visitor ?? "").slice(0, 40)
    entry.state = clean(msg.state)
    entry.updatedAt = Date.now()
    broadcast()
  })
  ws.on("close", () => {
    clients.delete(ws)
    broadcast()
  })
})

// drop tabs that vanished without closing (sleeping laptops, dead phones)
const alive = new WeakSet()
wss.on("connection", (ws) => {
  alive.add(ws)
  ws.on("pong", () => alive.add(ws))
})
setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate()
      continue
    }
    alive.delete(ws)
    ws.ping()
  }
}, 30_000)

/** Only the fields the admin page shows, with sane types. */
function clean(s) {
  if (!s || typeof s !== "object") return null
  const num = (v) => (Number.isFinite(v) ? Number(v) : 0)
  const modes = ["idle", "running", "paused", "done"]
  const kinds = ["intro", "work", "break", "long"]
  return {
    mode: modes.includes(s.mode) ? s.mode : "idle",
    kind: kinds.includes(s.kind) ? s.kind : null,
    session: num(s.session),
    sessions: num(s.sessions),
    remainingMs: num(s.remainingMs),
    totalMs: num(s.totalMs),
    endsAt: num(s.endsAt),
    template: String(s.template ?? "").slice(0, 40),
    music: String(s.music ?? "").slice(0, 80),
  }
}

function list() {
  return [...clients.values()].map(({ conn, visitor, device, connectedAt, updatedAt, state }) => ({
    conn,
    visitor,
    device,
    connectedAt,
    updatedAt,
    state,
  }))
}

let pending = false
function broadcast() {
  if (pending || admins.size === 0) return
  pending = true
  // batch bursts (many tabs ticking over at once) into one message
  setTimeout(() => {
    pending = false
    const msg = JSON.stringify({ type: "sessions", sessions: list() })
    for (const a of admins) a.send(msg)
  }, 100)
}

function device(ua) {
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
  const mobile = /Mobi|iPhone|Android/.test(ua)
  return { os, browser, mobile }
}

http.listen(PORT, () => console.log(`Live sessions server on http://localhost:${PORT} (WebSocket at /live)`))
