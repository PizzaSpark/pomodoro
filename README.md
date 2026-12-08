# Pomodoro

A full-screen pomodoro timer with swappable designs and custom sounds.

- **Templates**: pick a look in Settings → Look and change its colours. *Classic* is a flat blue/green study timer; *Midnight* is a dark progress ring.
- **Sounds**: a clock tick for the last 10 seconds of every phase and a bell between phases. Each sound slot can use a built-in sound or one you upload (kept in your browser).
- **Music**: Settings → Music plays a Lofi Girl live radio (or any YouTube link you paste) during the phases you pick (work only by default). It fades out on breaks and pauses and back in after (live radios stay connected silently in between); <kbd>M</kbd> mutes it.
- **Resume**: close the tab mid-session and the next visit offers to pick up where you left off.
- Keyboard: <kbd>Space</kbd> start/pause · <kbd>N</kbd> skip · <kbd>Esc</kbd> stop · <kbd>F</kbd> fullscreen · <kbd>S</kbd> settings · <kbd>M</kbd> mute music.

Built with React, Vite, Tailwind CSS and [shadcn/ui](https://ui.shadcn.com).

## Develop

```sh
pnpm install
pnpm dev       # http://localhost:5173
pnpm build     # typecheck + production build into dist/
```

## Live sessions (admin)

`/admin` shows everyone who has the app open: whether they're working, on a break or paused, the time left, which session they're on, their browser and device, and their music. Nobody signs in or gives a name. Each browser gets a random id, and nothing else about the person is sent.

It runs on Vercel alone. Every open tab checks in with the function in `api/live.ts` when its timer changes and every 20 seconds. The admin page asks for the list every 5 seconds while it's open, so changes show up within a few seconds. A tab that stops checking in (closed, crashed, laptop asleep) drops off after 90 seconds, or straight away when it's closed normally.

**Set up on Vercel (once):**

1. In the project, go to **Storage** → **Create Database** → **Upstash for Redis** (the free plan is plenty) and connect it to the project. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. In **Settings** → **Environment Variables**, add `ADMIN_KEY` with a long random value. It's the password for `/admin`.
3. Redeploy, open `https://your-site/admin` and enter the key.

**Locally**, `pnpm dev` runs the function too. Put `ADMIN_KEY=…` in `.env`. Without Redis settings it keeps the list in memory.

If the function or database is down, the app works as before. Check-ins just fail quietly.

## Adding a template

1. Make a folder in `src/templates/` that exports a `Template` (see `src/templates/types.ts` and `classic/` as an example).
2. Add it to the list in `src/templates/index.ts`.

It then shows up in Settings → Look, with its colours editable. Use `useSmoothProgress` from `src/templates/use-smooth-progress.ts` for progress visuals that move every frame.

## How the timing works

- Phases end at absolute wall-clock times, so a throttled background tab catches up instead of drifting.
- Ticks and bells are scheduled ahead on the Web Audio clock (`src/lib/timer.ts`), synced to the displayed seconds: the first tick lands as the display turns to 0:10, then every half second, with the bell in the last half second.
- Custom sounds are stored in IndexedDB (`src/lib/sounds.ts`); settings and the in-progress run in localStorage.
