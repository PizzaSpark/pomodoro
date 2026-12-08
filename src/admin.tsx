import { useEffect, useState } from "react"
import { LaptopIcon, LogOutIcon, MoonIcon, MusicIcon, SmartphoneIcon, SunIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LIVE_ENDPOINT, type LiveSession } from "@/lib/live"
import { cn } from "@/lib/utils"
import { formatClock } from "@/templates/types"

/** Same colours as the tab icon. */
const PHASE = {
  work: { label: "Working", color: "#e5484d" },
  break: { label: "On a break", color: "#30a46c" },
  long: { label: "Long break", color: "#3e8ed0" },
  intro: { label: "Getting ready", color: "#8b8d98" },
} as const

const KEY = "pomodoro.adminKey"
const THEME_KEY = "pomodoro.adminTheme"
/** How often the page asks for the latest list. Tabs check in every ~20 s, changes within ~1 s. */
const POLL_MS = 5000

type Status = "connecting" | "live" | "offline" | "denied"

/** /admin: every open pomodoro tab, live. Needs the ADMIN_KEY from the Vercel project. */
export default function AdminPage() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY) ?? "")
  const [sessions, setSessions] = useState<LiveSession[]>([])
  const [status, setStatus] = useState<Status>("connecting")
  // bumped on every key submit, so retrying the same key reconnects
  const [attempt, setAttempt] = useState(0)
  const now = useNow()
  const [dark, toggleDark] = useDarkMode()

  useEffect(() => {
    document.title = "Live sessions · Pomodoro"
  }, [])

  useEffect(() => {
    if (!key) return
    let timer: number | undefined
    let stopped = false
    const poll = async () => {
      clearTimeout(timer)
      if (stopped) return
      try {
        const res = await fetch(LIVE_ENDPOINT, { headers: { authorization: `Bearer ${key}` }, cache: "no-store" })
        if (stopped) return
        if (res.status === 401) return setStatus("denied")
        if (!res.ok) throw new Error(String(res.status))
        const data = (await res.json()) as { sessions: LiveSession[] }
        if (stopped) return
        setSessions(data.sessions)
        setStatus("live")
      } catch {
        if (!stopped) setStatus("offline")
      }
      // only poll while the page is being looked at
      if (!stopped && !document.hidden) timer = window.setTimeout(poll, POLL_MS)
    }
    const onVis = () => !document.hidden && void poll()
    document.addEventListener("visibilitychange", onVis)
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [key, attempt])

  if (!key || status === "denied") {
    return (
      <KeyForm
        dark={dark}
        onToggleDark={toggleDark}
        denied={status === "denied"}
        onSubmit={(k) => {
          localStorage.setItem(KEY, k)
          setStatus("connecting")
          setKey(k)
          setAttempt((n) => n + 1)
        }}
      />
    )
  }

  const running = sessions.filter((s) => s.state?.mode === "running")
  const focusing = running.filter((s) => s.state?.kind === "work").length
  const onBreak = running.filter((s) => s.state?.kind === "break" || s.state?.kind === "long").length
  const paused = sessions.filter((s) => s.state?.mode === "paused").length
  const visitors = new Set(sessions.map((s) => s.visitor || s.conn)).size
  const sorted = [...sessions].sort((a, b) => rank(a) - rank(b) || a.connectedAt - b.connectedAt)

  return (
    <main className="mx-auto min-h-svh max-w-5xl bg-background px-4 py-8 text-foreground sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Live sessions</h1>
          <p className="text-sm text-muted-foreground">Everyone with the pomodoro open right now.</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusDot status={status} />
          <ThemeButton dark={dark} onToggle={toggleDark} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              localStorage.removeItem(KEY)
              setKey("")
            }}
          >
            <LogOutIcon /> Sign out
          </Button>
        </div>
      </header>

      <section className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="People online" value={visitors} />
        <Stat label="Focusing" value={focusing} color={PHASE.work.color} />
        <Stat label="On a break" value={onBreak} color={PHASE.break.color} />
        <Stat label="Paused" value={paused} />
      </section>

      {sorted.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {status === "live" ? "Nobody has the app open right now." : "Connecting to the server…"}
          </CardContent>
        </Card>
      ) : (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((s) => (
            <SessionCard key={s.conn} s={s} now={now} />
          ))}
        </section>
      )}
    </main>
  )
}

function SessionCard({ s, now }: { s: LiveSession; now: number }) {
  const st = s.state
  const active = st && (st.mode === "running" || st.mode === "paused") && st.kind
  const phase = active ? PHASE[st.kind!] : null
  const remaining = st?.mode === "running" ? Math.max(0, st.endsAt - now) : (st?.remainingMs ?? 0)
  const frac = st && st.totalMs ? 1 - remaining / st.totalMs : 0
  const { m, s: sec } = formatClock(remaining)
  const DeviceIcon = s.device.mobile ? SmartphoneIcon : LaptopIcon

  return (
    <Card className={cn("gap-3 overflow-hidden py-4", !active && "opacity-70")}>
      <CardHeader className="px-4">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <span
            className={cn("size-2.5 shrink-0 rounded-full", st?.mode === "running" && "animate-pulse")}
            style={{ background: phase?.color ?? "var(--muted-foreground)" }}
          />
          {!st || st.mode === "idle"
            ? "Not started"
            : st.mode === "done"
              ? "Finished all sessions"
              : st.mode === "paused"
                ? `Paused · ${phase?.label.toLowerCase()}`
                : phase?.label}
        </CardTitle>
        <CardDescription className="flex items-center gap-1.5 text-xs">
          <DeviceIcon className="size-3.5" />
          {s.device.browser} on {s.device.os} · #{(s.visitor || s.conn).slice(0, 4)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4">
        {active ? (
          <>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-3xl tabular-nums tracking-tight">
                {m}:{sec}
              </span>
              {st.kind !== "intro" && (
                <span className="text-xs text-muted-foreground">
                  Session {st.session} of {st.sessions}
                </span>
              )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full transition-[width] duration-1000 ease-linear"
                style={{ width: `${Math.min(100, frac * 100)}%`, background: phase?.color, opacity: st.mode === "paused" ? 0.5 : 1 }}
              />
            </div>
          </>
        ) : st?.mode === "done" ? (
          <p className="text-sm text-muted-foreground">Completed {st.sessions} sessions.</p>
        ) : (
          <p className="text-sm text-muted-foreground">On the start screen.</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>Open for {ago(now - s.connectedAt)}</span>
          {st?.template && <Badge variant="secondary">{st.template}</Badge>}
          {st?.music && (
            <Badge variant="outline" className="max-w-full truncate">
              <MusicIcon /> {st.music}
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function Stat({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-3xl font-semibold tabular-nums" style={{ color: value ? color : undefined }}>
          {value}
        </p>
      </CardContent>
    </Card>
  )
}

function StatusDot({ status }: { status: Status }) {
  const text = { connecting: "Connecting…", live: "Live", offline: "Can't reach the server, retrying…", denied: "" }[status]
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span
        className={cn("size-2 rounded-full", status === "live" ? "animate-pulse bg-green-500" : status === "offline" ? "bg-red-500" : "bg-amber-500")}
      />
      {text}
    </span>
  )
}

function ThemeButton({ dark, onToggle }: { dark: boolean; onToggle: () => void }) {
  return (
    <Button variant="ghost" size="icon-sm" onClick={onToggle} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}

function KeyForm({
  denied,
  onSubmit,
  dark,
  onToggleDark,
}: {
  denied: boolean
  onSubmit: (key: string) => void
  dark: boolean
  onToggleDark: () => void
}) {
  const [value, setValue] = useState("")
  return (
    <main className="relative grid min-h-svh place-items-center bg-background px-4 text-foreground">
      <div className="absolute top-4 right-4">
        <ThemeButton dark={dark} onToggle={onToggleDark} />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Live sessions</CardTitle>
          <CardDescription>Enter the ADMIN_KEY set in your Vercel project.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (value.trim()) onSubmit(value.trim())
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="admin-key">Admin key</Label>
              <Input id="admin-key" type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
              {denied && <p className="text-xs text-destructive">That key was refused.</p>}
            </div>
            <Button type="submit" className="w-full">
              Open
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}

/** Running work first, then breaks, paused, done, idle. */
function rank(s: LiveSession) {
  const st = s.state
  if (!st || st.mode === "idle") return 5
  if (st.mode === "done") return 4
  if (st.mode === "paused") return 3
  return st.kind === "work" ? 0 : st.kind === "intro" ? 1 : 2
}

function ago(ms: number) {
  const min = Math.floor(ms / 60000)
  if (min < 1) return "<1 min"
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h} h ${min % 60} min`
}

/** Dark mode for /admin: follows the system until toggled, then remembers the choice. */
function useDarkMode() {
  const [saved, setSaved] = useState(() => localStorage.getItem(THEME_KEY) as "dark" | "light" | null)
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches)
  const dark = saved ? saved === "dark" : systemDark

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => setSystemDark(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle("dark", dark)
    root.style.colorScheme = dark ? "dark" : "light"
    return () => {
      root.classList.remove("dark")
      root.style.colorScheme = ""
    }
  }, [dark])

  const toggle = () => {
    const next = dark ? "light" : "dark"
    // back to following the system when the choice matches it
    if ((next === "dark") === systemDark) localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, next)
    setSaved((next === "dark") === systemDark ? null : next)
  }
  return [dark, toggle] as const
}

function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}
