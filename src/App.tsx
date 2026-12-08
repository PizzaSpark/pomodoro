import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { MaximizeIcon, MinimizeIcon, MusicIcon, PauseIcon, PlayIcon, SettingsIcon, SkipForwardIcon, SquareIcon, VolumeOffIcon } from "lucide-react"

import { SettingsSheet } from "@/components/settings-sheet"
import { useMusic } from "@/hooks/use-music"
import { useWakeLock } from "@/hooks/use-wake-lock"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Toaster } from "@/components/ui/sonner"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { loadSettings, saveSettings, type Settings } from "@/lib/settings"
import { PomodoroTimer, type SavedRun } from "@/lib/timer"
import { faviconSvg, setFavicon } from "@/lib/favicon"
import { LiveReporter } from "@/lib/live"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { getTemplate, resolveColors } from "@/templates"
import { formatClock, phaseLabel } from "@/templates/types"

/** How often the "how to resume" hint shows under "Paused" before it's learned. */
const PAUSE_HINT_KEY = "pomodoro.pauseHints"
const PAUSE_HINT_TIMES = 3

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [timer] = useState(() => new PomodoroTimer(settings))
  const snap = useSyncExternalStore(timer.subscribe, timer.getSnapshot)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showUi, setShowUi] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  // a run left behind when the page was closed, offered once on load
  const [saved, setSaved] = useState(() => PomodoroTimer.loadSaved())

  useEffect(() => {
    window.addEventListener("pagehide", timer.persist)
    return () => window.removeEventListener("pagehide", timer.persist)
  }, [timer])

  useEffect(() => {
    saveSettings(settings)
    timer.updateSettings(settings)
  }, [settings, timer])

  const template = getTemplate(settings.templateId)
  const colors = useMemo(() => resolveColors(template, settings.colors), [template, settings.colors])
  // a resumed run keeps its own session count even if the setting changed since
  const sessions = snap.plan.length ? Math.max(...snap.plan.map((p) => p.session)) : settings.sessions
  const viewProps = { snap, colors, sessions }
  const bg = template.background(viewProps)
  const active = snap.mode === "running" || snap.mode === "paused"
  useWakeLock(snap.mode === "running")
  const [muted, setMuted] = useState(false)
  const music = useMusic(settings.music, snap, muted)

  // tell the live sessions server (watched on /admin) what this tab's timer is doing
  const live = useRef<LiveReporter | null>(null)
  useEffect(() => {
    const reporter = new LiveReporter()
    live.current = reporter
    return () => reporter.close()
  }, [])
  const musicPlaying = music.state === "playing" && !muted ? (music.station?.name ?? "") : ""
  useEffect(() => {
    live.current?.report({
      mode: snap.mode,
      kind: snap.mode === "idle" ? null : (snap.phase?.kind ?? null),
      session: snap.phase?.session ?? 0,
      sessions,
      remainingMs: snap.remainingMs,
      totalMs: snap.totalMs,
      endsAt: snap.mode === "running" ? snap.at + snap.remainingMs : 0,
      template: settings.templateId,
      music: musicPlaying,
    })
  }, [snap, sessions, settings.templateId, musicPlaying])

  // phone browser bar matches the background
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg)
  }, [bg])

  // tab title
  useEffect(() => {
    if (snap.mode === "idle") document.title = "Pomodoro"
    else if (snap.mode === "done") document.title = "Done · Pomodoro"
    else if (snap.phase?.kind === "intro") document.title = `Starting in ${Math.ceil(snap.remainingMs / 1000)}`
    else {
      const { m, s } = formatClock(snap.remainingMs)
      const label = snap.mode === "paused" ? "paused" : phaseLabel(snap).toLowerCase()
      document.title = `${m}:${s} · ${label}`
    }
    setFavicon(faviconSvg(snap))
  }, [snap])

  // controls fade out while running, back on mouse move
  useEffect(() => {
    let t: number | undefined
    const wake = () => {
      setShowUi(true)
      clearTimeout(t)
      t = window.setTimeout(() => setShowUi(false), 2500)
    }
    wake()
    window.addEventListener("mousemove", wake)
    window.addEventListener("touchstart", wake)
    return () => {
      clearTimeout(t)
      window.removeEventListener("mousemove", wake)
      window.removeEventListener("touchstart", wake)
    }
  }, [])

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", onFs)
    const onVis = () => !document.hidden && timer.update()
    document.addEventListener("visibilitychange", onVis)
    return () => {
      document.removeEventListener("fullscreenchange", onFs)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [timer])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.()
  }
  // two taps within 350 ms count as a double-tap; keyboard activation (Enter/Space
  // on the focused button, detail 0) acts at once
  const lastTap = useRef(0)
  const onTimeTap = (e: React.MouseEvent) => {
    if (snap.mode === "idle" || e.detail === 0) return primary()
    const now = performance.now()
    if (now - lastTap.current < 350) {
      lastTap.current = 0
      // they know the double-tap now: no more hints
      if (snap.mode === "paused") localStorage.setItem(PAUSE_HINT_KEY, String(PAUSE_HINT_TIMES))
      primary()
    } else lastTap.current = now
  }
  const coarsePointer = useMemo(() => window.matchMedia("(pointer: coarse)").matches, [])

  // the ways to resume are spelled out the first few times only, then it's just "Paused"
  // (decided once per pause, when the mode changes, so it doesn't vanish mid-pause)
  const [hint, setHint] = useState({ mode: snap.mode, show: false })
  if (hint.mode !== snap.mode) {
    const seen = Number(localStorage.getItem(PAUSE_HINT_KEY)) || 0
    setHint({ mode: snap.mode, show: snap.mode === "paused" && seen < PAUSE_HINT_TIMES })
  }
  const pauseHint = hint.show
  // counts as seen once it has been up a moment (a resumed run passes through "paused" for an instant)
  useEffect(() => {
    if (!hint.show) return
    const t = window.setTimeout(() => {
      const seen = Number(localStorage.getItem(PAUSE_HINT_KEY)) || 0
      localStorage.setItem(PAUSE_HINT_KEY, String(seen + 1))
    }, 1000)
    return () => clearTimeout(t)
  }, [hint])

  const primary = () => {
    if (snap.mode === "done") {
      timer.stop()
      void timer.start()
    } else timer.toggle()
  }

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      // a sheet or dialog (even one animating closed) owns the keyboard
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (e.code === "Space") {
        e.preventDefault()
        primary()
      } else if (e.key === "f" || e.key === "F") toggleFullscreen()
      else if (e.key === "s" || e.key === "S") setSettingsOpen(true)
      else if (e.key === "n" || e.key === "N") timer.skip()
      else if ((e.key === "m" || e.key === "M") && music.station) setMuted((m) => !m)
      else if (e.key === "Escape" && !document.fullscreenElement) timer.stop()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const controlsVisible = showUi || snap.mode !== "running" || settingsOpen
  const fg = template.overlay === "light" ? "text-white" : "text-black"
  const ghost = cn(
    fg,
    template.overlay === "light" ? "hover:bg-white/15 hover:text-white" : "hover:bg-black/10 hover:text-black",
  )

  return (
    <TooltipProvider>
      <main
        className={cn("fixed inset-0 overflow-hidden transition-colors duration-700", !controlsVisible && "cursor-none")}
        style={{ background: bg }}
      >
        <template.View {...viewProps} />

        {/* The middle of the screen, where every template puts the time.
            Before a run: one tap starts. During a run: a double-tap pauses or
            resumes, so the single tap people use to bring up the controls can't
            pause by accident. */}
        {snap.mode !== "done" && (
          <button
            type="button"
            aria-label={snap.mode === "running" ? "Pause" : snap.mode === "paused" ? "Resume" : "Start"}
            onClick={onTimeTap}
            className="absolute inset-x-[12%] inset-y-[30%] cursor-pointer touch-manipulation select-none rounded-3xl outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-white/60"
          />
        )}
        {snap.mode === "paused" && (
          <div
            className={cn(
              "animate-in fade-in pointer-events-none absolute inset-x-0 bottom-[11%] flex flex-col items-center gap-1.5 px-6 text-center duration-700 portrait:bottom-[14%]",
              fg,
            )}
          >
            <p className="text-sm opacity-90">Paused</p>
            {pauseHint && (
              <p className="text-xs leading-relaxed opacity-70">
                {coarsePointer ? (
                  <>
                    Double-tap the time, or the <PlayIcon className="inline size-3 align-[-1px]" /> button, to resume
                  </>
                ) : (
                  <>
                    Press <Kbd>Space</Kbd> or the <PlayIcon className="inline size-3 align-[-1px]" /> button, or double-click the time to resume
                  </>
                )}
              </p>
            )}
          </div>
        )}

        {/* top-right controls */}
        <nav
          className={cn(
            "absolute right-4 top-4 flex gap-1 transition-opacity duration-300",
            controlsVisible ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {active && (
            <>
              <IconButton label={snap.mode === "paused" ? "Resume" : "Pause"} kbd="Space" className={ghost} onClick={() => timer.toggle()}>
                {snap.mode === "paused" ? <PlayIcon /> : <PauseIcon />}
              </IconButton>
              <IconButton label="Skip to next" kbd="N" className={ghost} onClick={() => timer.skip()}>
                <SkipForwardIcon />
              </IconButton>
              <IconButton label="Stop" kbd="Esc" className={ghost} onClick={() => timer.stop()}>
                <SquareIcon />
              </IconButton>
            </>
          )}
          {music.station && (
            <IconButton label={muted ? "Unmute music" : "Mute music"} kbd="M" className={ghost} onClick={() => setMuted((m) => !m)}>
              {muted ? <VolumeOffIcon /> : <MusicIcon />}
            </IconButton>
          )}
          <IconButton label={fullscreen ? "Exit fullscreen" : "Fullscreen"} kbd="F" className={ghost} onClick={toggleFullscreen}>
            {fullscreen ? <MinimizeIcon /> : <MaximizeIcon />}
          </IconButton>
          <IconButton label="Settings" kbd="S" className={ghost} onClick={() => setSettingsOpen(true)}>
            <SettingsIcon />
          </IconButton>
        </nav>

        {/* now playing, bottom-left with the other controls */}
        {music.station && (music.state === "playing" || music.state === "loading" || music.state === "error") && (
          <p
            className={cn(
              "absolute bottom-4 left-4 flex max-w-[60vw] items-center gap-1.5 truncate text-xs transition-opacity duration-300",
              fg,
              controlsVisible ? "opacity-80" : "opacity-0",
            )}
          >
            <MusicIcon className={cn("size-3.5 shrink-0", music.state === "playing" && "animate-pulse")} />
            <span className="truncate">
              {music.state === "error" ? `Couldn't play ${music.station.name}` : music.station.name}
            </span>
          </p>
        )}
        {/* hidden YouTube player for the music */}
        <div
          ref={music.hostRef}
          aria-hidden
          className="pointer-events-none fixed -left-[400px] top-0 size-[200px] overflow-hidden opacity-0"
        />

        {/* start / again */}
        {(snap.mode === "idle" || snap.mode === "done") && (
          <div className="absolute inset-x-0 bottom-[6%] flex flex-col items-center gap-4">
            <Button
              size="lg"
              onClick={primary}
              className="h-11 rounded-full px-10 text-base shadow-sm"
              style={{ background: template.overlay === "light" ? "#fff" : "#000", color: bg }}
            >
              <PlayIcon /> {snap.mode === "done" ? "Go again" : "Start"}
            </Button>
            {snap.mode === "idle" && (
              <p className={cn("flex items-center gap-1.5 text-xs opacity-80", fg)}>
                <Kbd>Space</Kbd> start / pause <Kbd>F</Kbd> fullscreen <Kbd>S</Kbd> settings
                {music.station && (
                  <>
                    {" "}
                    <Kbd>M</Kbd> music
                  </>
                )}
              </p>
            )}
          </div>
        )}
      </main>

      <ResumeDialog
        run={saved}
        onResume={() => {
          if (!saved) return
          timer.restore(saved)
          setSaved(null)
          void timer.resume()
        }}
        onDiscard={() => {
          PomodoroTimer.discardSaved()
          setSaved(null)
        }}
      />
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onChange={setSettings} runPlan={active ? snap.plan : null}
        onRestart={() => {
          timer.stop()
          void timer.start()
          setSettingsOpen(false)
        }}
      />
      <Toaster position="bottom-left" />
    </TooltipProvider>
  )
}

function ResumeDialog({ run, onResume, onDiscard }: { run: SavedRun | null; onResume: () => void; onDiscard: () => void }) {
  if (!run) return null
  const phase = run.plan[run.index]
  const sessions = Math.max(...run.plan.map((p) => p.session))
  const { m, s } = formatClock(run.remainingMs)
  const what =
    phase.kind === "intro"
      ? "about to start your first session"
      : `on session ${phase.session} of ${sessions}, ${phase.kind === "work" ? "working" : phase.kind === "long" ? "on a long break" : "on a break"}, with ${m}:${s} left`
  return (
    // stays open until a choice is made: the buttons below decide, not Esc
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Pick up where you left off?</AlertDialogTitle>
          <AlertDialogDescription>
            You were {what}. You left {timeAgo(run.savedAt)}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onDiscard}>Start over</AlertDialogCancel>
          <AlertDialogAction onClick={onResume}>
            <PlayIcon /> Resume
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function timeAgo(t: number) {
  const min = Math.round((Date.now() - t) / 60000)
  if (min < 1) return "just now"
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`
  const d = Math.round(h / 24)
  return `${d} day${d === 1 ? "" : "s"} ago`
}

function IconButton(props: { label: string; kbd: string; className?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={props.label} className={props.className} onClick={props.onClick}>
          {props.children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {props.label} <Kbd>{props.kbd}</Kbd>
      </TooltipContent>
    </Tooltip>
  )
}
