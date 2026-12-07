import { useEffect, useRef, useState } from "react"
import { ChevronsUpDownIcon, InfoIcon, PlayIcon, PlusIcon, RotateCcwIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import {
  BUILTIN_STATIONS,
  fetchYouTubeTitle,
  findStation,
  NO_MUSIC,
  parseYouTubeId,
  PHASE_NAMES,
  type MusicSettings,
  type Station,
} from "@/lib/music"
import { buildPlan, type Phase, type PhaseKind } from "@/lib/plan"
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings"
import {
  addCustomSound,
  builtinSounds,
  deleteCustomSound,
  engine,
  listCustomSounds,
  NONE,
  SLOT_INFO,
  type SoundOption,
  type SoundSlot,
} from "@/lib/sounds"
import { getTemplate, resolveColors, TEMPLATES } from "@/templates"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: Settings
  onChange: (s: Settings) => void
  /** The plan of the run in progress (running or paused), or null when idle. */
  runPlan: Phase[] | null
  /** Throw away the run in progress and start a fresh one with the current settings. */
  onRestart: () => void
}

export function SettingsSheet({ open, onOpenChange, settings, onChange, runPlan, onRestart }: Props) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>Changes save on their own.</SheetDescription>
        </SheetHeader>
        <Tabs defaultValue="timer" className="min-h-0 flex-1 px-4 pb-4">
          <TabsList className="w-full">
            <TabsTrigger value="timer">Timer</TabsTrigger>
            <TabsTrigger value="look">Look</TabsTrigger>
            <TabsTrigger value="sounds">Sounds</TabsTrigger>
            <TabsTrigger value="music">Music</TabsTrigger>
          </TabsList>
          {/* soft fade at the top edge so scrolled content reads as scrolling, not clipped */}
          <ScrollArea
            className="min-h-0 flex-1 pr-3"
            style={{ maskImage: "linear-gradient(to bottom, transparent 0, #000 18px)", WebkitMaskImage: "linear-gradient(to bottom, transparent 0, #000 18px)" }}
          >
            <TabsContent value="timer" className="pt-4">
              <TimerTab settings={settings} set={set} runPlan={runPlan} onRestart={onRestart} />
            </TabsContent>
            <TabsContent value="look" className="pt-4">
              <LookTab settings={settings} onChange={onChange} />
            </TabsContent>
            <TabsContent value="sounds" className="pt-4">
              <SoundsTab settings={settings} set={set} />
            </TabsContent>
            <TabsContent value="music" className="pt-4">
              <MusicTab music={settings.music} onChange={(m) => set("music", m)} />
            </TabsContent>
          </ScrollArea>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}

// ---------- Timer ----------

type SetFn = <K extends keyof Settings>(key: K, value: Settings[K]) => void

type NumberProps = {
  id: string
  value: number
  min: number
  max: number
  step?: number
  className?: string
  onChange: (n: number) => void
}

function NumberField({ label, description, ...props }: NumberProps & { label: string; description?: string }) {
  return (
    <Field>
      <FieldLabel htmlFor={props.id}>{label}</FieldLabel>
      <NumberInput {...props} />
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  )
}

/** A number box that only applies its value (clamped) on blur or Enter, so typing isn't fought. */
function NumberInput(props: NumberProps) {
  const [text, setText] = useState(String(props.value))
  const [seen, setSeen] = useState(props.value)
  if (seen !== props.value) {
    setSeen(props.value)
    setText(String(props.value))
  }
  const commit = () => {
    const n = parseFloat(text)
    const v = Number.isFinite(n) ? Math.min(props.max, Math.max(props.min, n)) : props.value
    setText(String(v))
    if (v !== props.value) props.onChange(v)
  }
  return (
    <Input
      id={props.id}
      type="number"
      inputMode="decimal"
      min={props.min}
      max={props.max}
      step={props.step ?? 1}
      value={text}
      className={props.className}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  )
}

/** What the run in progress uses, read back from its plan. A value the plan can't tell is left out. */
function runValues(plan: Phase[]): Partial<Record<keyof Settings, number>> {
  const first = (k: PhaseKind) => plan.find((p) => p.kind === k)
  const min = (p?: Phase) => (p ? p.sec / 60 : undefined)
  const long = first("long")
  return {
    workMin: min(first("work")),
    breakMin: min(first("break")),
    sessions: Math.max(...plan.map((p) => p.session)),
    introSec: first("intro")?.sec ?? 0,
    longMin: min(long),
    longEvery: long?.session,
  }
}

/** "25 min work, 5 min break, 4 sessions" for the run in progress. */
function describeRun(v: ReturnType<typeof runValues>) {
  const n = (x: number) => +x.toFixed(2)
  const parts: string[] = []
  if (v.workMin !== undefined) parts.push(`${n(v.workMin)} min work`)
  if (v.breakMin !== undefined) parts.push(`${n(v.breakMin)} min break`)
  if (v.sessions) parts.push(`${v.sessions} session${v.sessions === 1 ? "" : "s"}`)
  return parts.join(", ")
}

type TimerTabProps = { settings: Settings; set: SetFn; runPlan: Phase[] | null; onRestart: () => void }

function TimerTab({ settings, set, runPlan, onRestart }: TimerTabProps) {
  // only worth saying anything when a run is going and these settings would actually change it
  const differs = !!runPlan && JSON.stringify(buildPlan(settings)) !== JSON.stringify(runPlan)
  const run = differs && runPlan ? runValues(runPlan) : {}
  const was = (key: keyof Settings, unit = "") => {
    const v = run[key]
    return v !== undefined && v !== settings[key] ? `This run: ${+v.toFixed(2)}${unit}` : undefined
  }
  return (
    <FieldGroup>
      <div className="grid grid-cols-2 gap-4">
        <NumberField id="work" label="Work (min)" description={was("workMin", " min")} value={settings.workMin} min={1} max={240} onChange={(v) => set("workMin", v)} />
        <NumberField id="break" label="Break (min)" description={was("breakMin", " min")} value={settings.breakMin} min={1} max={120} onChange={(v) => set("breakMin", v)} />
        <NumberField id="sessions" label="Sessions" description={was("sessions")} value={settings.sessions} min={1} max={24} onChange={(v) => set("sessions", v)} />
        <NumberField
          id="intro"
          label="Start countdown (s)"
          description={was("introSec", " s")}
          value={settings.introSec}
          min={0}
          max={60}
          onChange={(v) => set("introSec", v)}
        />
      </div>
      <Separator />
      <div className="grid grid-cols-2 gap-4">
        <NumberField
          id="longEvery"
          label="Long break every"
          description={was("longEvery") ?? "Sessions. 0 turns it off."}
          value={settings.longEvery}
          min={0}
          max={12}
          onChange={(v) => set("longEvery", v)}
        />
        <NumberField id="longMin" label="Long break (min)" description={was("longMin", " min")} value={settings.longMin} min={1} max={120} onChange={(v) => set("longMin", v)} />
      </div>
      {differs && (
        <Alert>
          <InfoIcon />
          <AlertTitle>Not used by the timer that's running</AlertTitle>
          <AlertDescription>
            <p>
              It's still on {describeRun(run)}. Your changes start the next time you press Start, or restart now to use them. Restarting
              starts over from session 1.
            </p>
            <Button size="sm" className="mt-2" onClick={onRestart}>
              <RotateCcwIcon data-icon="inline-start" />
              Restart with new timings
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </FieldGroup>
  )
}

// ---------- Look ----------

function LookTab({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const template = getTemplate(settings.templateId)
  const colors = resolveColors(template, settings.colors)
  const setColor = (key: string, value: string) =>
    onChange({ ...settings, colors: { ...settings.colors, [template.id]: { ...settings.colors[template.id], [key]: value } } })
  const resetColors = () => {
    const rest = { ...settings.colors }
    delete rest[template.id]
    onChange({ ...settings, colors: rest })
  }

  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend>Template</FieldLegend>
        <RadioGroup value={template.id} onValueChange={(id) => onChange({ ...settings, templateId: id })} className="gap-3">
          {TEMPLATES.map((t) => {
            const c = resolveColors(t, settings.colors)
            return (
              <Label
                key={t.id}
                htmlFor={`tpl-${t.id}`}
                className="has-[[data-state=checked]]:border-primary flex cursor-pointer items-start gap-3 rounded-lg border p-3"
              >
                <RadioGroupItem id={`tpl-${t.id}`} value={t.id} className="mt-0.5" />
                <div className="flex flex-1 flex-col gap-1">
                  <span className="font-medium">{t.name}</span>
                  <span className="text-muted-foreground text-xs font-normal leading-snug">{t.description}</span>
                  <div className="mt-1 flex gap-1">
                    {t.colors.map((cd) => (
                      <span key={cd.key} className="size-4 rounded-full border" style={{ background: c[cd.key] }} title={cd.label} />
                    ))}
                  </div>
                </div>
              </Label>
            )
          })}
        </RadioGroup>
      </FieldSet>
      <Separator />
      <FieldSet>
        <div className="flex items-center justify-between">
          <FieldLegend className="mb-0">{template.name} colors</FieldLegend>
          <Button variant="ghost" size="sm" onClick={resetColors}>
            <RotateCcwIcon /> Reset
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {template.colors.map((cd) => (
            <Field key={cd.key} orientation="horizontal">
              <Input
                id={`color-${cd.key}`}
                type="color"
                value={colors[cd.key]}
                onChange={(e) => setColor(cd.key, e.target.value)}
                className="h-9 w-12 shrink-0 cursor-pointer p-1"
              />
              <FieldLabel htmlFor={`color-${cd.key}`} className="font-normal">
                {cd.label}
              </FieldLabel>
            </Field>
          ))}
        </div>
      </FieldSet>
    </FieldGroup>
  )
}

// ---------- Sounds ----------

function SoundsTab({ settings, set }: { settings: Settings; set: SetFn }) {
  const [custom, setCustom] = useState<SoundOption[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const builtins = builtinSounds()

  useEffect(() => {
    listCustomSounds().then(setCustom).catch(() => setCustom([]))
  }, [])

  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("audio/")) {
        toast.error(`${f.name} isn't an audio file`)
        continue
      }
      if (f.size > 15 * 1024 * 1024) {
        toast.error(`${f.name} is over 15 MB`)
        continue
      }
      const s = await addCustomSound(f)
      setCustom((c) => [...c, s])
      toast.success(`Added “${s.name}”`, { description: "Pick it for any sound below." })
    }
    if (fileRef.current) fileRef.current.value = ""
  }

  const remove = async (s: SoundOption) => {
    await deleteCustomSound(s.id)
    setCustom((c) => c.filter((x) => x.id !== s.id))
    // anything that used it falls back to the default
    const sounds = { ...settings.sounds }
    for (const slot of Object.keys(sounds) as SoundSlot[]) if (sounds[slot] === s.id) sounds[slot] = DEFAULT_SETTINGS.sounds[slot]
    set("sounds", sounds)
    toast(`Removed “${s.name}”`)
  }

  return (
    <FieldGroup>
      <Field>
        <FieldLabel>Volume</FieldLabel>
        <Slider
          value={[settings.volume]}
          min={0}
          max={1}
          step={0.05}
          onValueChange={([v]) => {
            set("volume", v)
            engine.setVolume(v)
          }}
        />
      </Field>
      <Separator />
      {(Object.keys(SLOT_INFO) as SoundSlot[]).map((slot) => (
        <Field key={slot}>
          <FieldLabel>{SLOT_INFO[slot].label}</FieldLabel>
          <div className="flex gap-2">
            <Select value={settings.sounds[slot]} onValueChange={(v) => set("sounds", { ...settings.sounds, [slot]: v })}>
              <SelectTrigger className="flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None</SelectItem>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Built in</SelectLabel>
                  {builtins.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
                {custom.length > 0 && (
                  <>
                    <SelectSeparator />
                    <SelectGroup>
                      <SelectLabel>Your sounds</SelectLabel>
                      {custom.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </>
                )}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              aria-label={`Play ${SLOT_INFO[slot].label}`}
              disabled={settings.sounds[slot] === NONE}
              onClick={() => engine.preview(settings.sounds[slot])}
            >
              <PlayIcon />
            </Button>
          </div>
          <FieldDescription>{SLOT_INFO[slot].description}</FieldDescription>
        </Field>
      ))}
      <Field>
        <FieldLabel htmlFor="tickWindow">Countdown ticking</FieldLabel>
        {/* reads as a sentence and wraps on narrow screens instead of squeezing two columns */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
          <span>Last</span>
          <NumberInput
            id="tickWindow"
            className="w-16"
            value={settings.tickWindowSec}
            min={0}
            max={60}
            onChange={(v) => set("tickWindowSec", v)}
          />
          <span>seconds, every</span>
          <Select value={String(settings.tickIntervalSec)} onValueChange={(v) => set("tickIntervalSec", Number(v))}>
            <SelectTrigger className="w-32" aria-label="Tick every">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0.5">half second</SelectItem>
              <SelectItem value="1">second</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <FieldDescription>Set 0 seconds to turn ticking off.</FieldDescription>
      </Field>
      <Separator />
      <FieldSet>
        <FieldLegend>Your sounds</FieldLegend>
        <FieldDescription>Upload MP3, WAV or OGG files. They stay in this browser.</FieldDescription>
        <input ref={fileRef} type="file" accept="audio/*" multiple hidden onChange={(e) => upload(e.target.files)} />
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <UploadIcon /> Upload sounds
        </Button>
        {custom.length > 0 && (
          <ul className="flex flex-col divide-y rounded-lg border">
            {custom.map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className="flex-1 truncate">{c.name}</span>
                <Button variant="ghost" size="icon-sm" aria-label={`Play ${c.name}`} onClick={() => engine.preview(c.id)}>
                  <PlayIcon />
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`}>
                      <Trash2Icon />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete “{c.name}”?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Sounds that use it go back to their defaults. You can upload it again later.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction variant="destructive" onClick={() => remove(c)}>
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </li>
            ))}
          </ul>
        )}
      </FieldSet>
    </FieldGroup>
  )
}

// ---------- Music ----------

const PHASE_ORDER: PhaseKind[] = ["work", "break", "long", "intro"]

function MusicTab({ music, onChange }: { music: MusicSettings; onChange: (m: MusicSettings) => void }) {
  const set = <K extends keyof MusicSettings>(key: K, value: MusicSettings[K]) => onChange({ ...music, [key]: value })

  const remove = (st: Station) => {
    onChange({
      ...music,
      custom: music.custom.filter((c) => c.id !== st.id),
      stationId: music.stationId === st.id ? NO_MUSIC : music.stationId,
    })
    toast(`Removed “${st.name}”`)
  }

  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="station">Station</FieldLabel>
        <StationPicker music={music} onChange={onChange} />
        <FieldDescription>
          Search {BUILTIN_STATIONS.length} Lofi Girl live radios, or paste any YouTube link to add it. Fades out on breaks and pauses
          and back in when work resumes.
        </FieldDescription>
      </Field>

      <FieldSet>
        <FieldLegend variant="label">Play during</FieldLegend>
        <div className="flex flex-col gap-3">
          {PHASE_ORDER.map((k) => (
            <Field key={k} orientation="horizontal">
              <Switch
                id={`music-${k}`}
                checked={music.during[k]}
                onCheckedChange={(on) => set("during", { ...music.during, [k]: on })}
              />
              <FieldLabel htmlFor={`music-${k}`} className="font-normal">
                {PHASE_NAMES[k]}
              </FieldLabel>
            </Field>
          ))}
        </div>
      </FieldSet>

      <Field>
        <FieldLabel>Music volume</FieldLabel>
        <Slider value={[music.volume]} min={0} max={1} step={0.05} onValueChange={([v]) => set("volume", v)} />
        <FieldDescription>Separate from the bell and ticks. Press M while the timer runs to mute.</FieldDescription>
      </Field>

      {music.custom.length > 0 && (
        <>
          <Separator />
          <FieldSet>
            <FieldLegend>Your links</FieldLegend>
            <ul className="flex flex-col divide-y rounded-lg border">
              {music.custom.map((st) => (
                <li key={st.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                  <span className="flex-1 truncate">{st.name}</span>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${st.name}`} onClick={() => remove(st)}>
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          </FieldSet>
        </>
      )}
    </FieldGroup>
  )
}

/** A searchable station list. Pasting a YouTube link offers to add it. */
function StationPicker({ music, onChange }: { music: MusicSettings; onChange: (m: MusicSettings) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [adding, setAdding] = useState(false)
  const current = findStation(music)
  const pastedId = parseYouTubeId(query)
  const known = pastedId ? [...BUILTIN_STATIONS, ...music.custom].find((s) => s.videoId === pastedId) : undefined

  const pick = (stationId: string) => {
    onChange({ ...music, stationId })
    setOpen(false)
    setQuery("")
  }

  const add = async (videoId: string) => {
    setAdding(true)
    const name = (await fetchYouTubeTitle(videoId)) ?? `YouTube ${videoId}`
    setAdding(false)
    const station: Station = { id: `yt:${videoId}`, name, videoId }
    onChange({ ...music, custom: [...music.custom, station], stationId: station.id })
    setOpen(false)
    setQuery("")
    toast.success(`Added “${name}”`)
  }

  const item = (st: Station) => (
    <CommandItem
      key={st.id}
      value={st.id}
      keywords={[st.name, st.tags ?? ""]}
      data-checked={music.stationId === st.id}
      onSelect={() => pick(st.id)}
    >
      <span className="truncate">{st.name}</span>
    </CommandItem>
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id="station" variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
          <span className="truncate">{current?.name ?? "No music"}</span>
          <ChevronsUpDownIcon className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput value={query} onValueChange={setQuery} placeholder="Search, or paste a YouTube link…" />
          {/* the list hides its scrollbar by default; with 20+ stations it should show there's more */}
          <CommandList className="max-h-80 [scrollbar-color:color-mix(in_oklab,var(--muted-foreground)_45%,transparent)_transparent]! [scrollbar-width:thin]!">
            {/* a pasted link is never a search term, so these stay up whatever the filter says */}
            {pastedId &&
              (known ? (
                <CommandGroup forceMount heading="Already in the list">
                  <CommandItem forceMount value={`known:${known.id}`} onSelect={() => pick(known.id)}>
                    <span className="truncate">{known.name}</span>
                  </CommandItem>
                </CommandGroup>
              ) : (
                <CommandGroup forceMount heading="YouTube link">
                  <CommandItem forceMount value={`add:${pastedId}`} disabled={adding} onSelect={() => void add(pastedId)}>
                    <PlusIcon /> {adding ? "Adding…" : "Add this video and play it"}
                  </CommandItem>
                </CommandGroup>
              ))}
            {!pastedId && <CommandEmpty>No station matches. Paste a YouTube link to add your own.</CommandEmpty>}
            <CommandGroup>
              <CommandItem
                value={NO_MUSIC}
                keywords={["no music", "off", "none", "silence"]}
                data-checked={music.stationId === NO_MUSIC}
                onSelect={() => pick(NO_MUSIC)}
              >
                No music
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Lofi Girl live radios">{BUILTIN_STATIONS.map(item)}</CommandGroup>
            {music.custom.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Your links">{music.custom.map(item)}</CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
