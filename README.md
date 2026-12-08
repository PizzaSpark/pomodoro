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

`/admin` shows everyone who has the app open, live: whether they're working, on a break or paused, the time left, which session they're on, their browser and device, and their music. Nobody signs in or gives a name. Each browser gets a random id, and nothing else about the person is sent.

It needs the small WebSocket server in `server/index.mjs`. Tabs report to it at `/live`, and the admin page needs its `ADMIN_KEY` to read from it.

```sh
echo ADMIN_KEY=dev-admin-key > .env
pnpm server    # live server on :8787 (reads .env)
pnpm dev       # the app proxies /live to it; open /admin and enter the key
```

**Deploying**, either:

- **One server for everything**: `pnpm build`, then run `ADMIN_KEY=… node server/index.mjs` on a host that keeps a process running (Render, Fly.io, Railway, a VPS). It serves the built app too, with `/admin` at `https://your-host/admin`. `PORT` sets the port.
- **App stays where it is (e.g. Vercel), server somewhere else**: Vercel can't hold WebSockets, so host the server on one of the above and build the app with `VITE_LIVE_URL=wss://your-server/live`.

If the server is down the app works as before. It just keeps quietly retrying.

## Adding a template

1. Make a folder in `src/templates/` that exports a `Template` (see `src/templates/types.ts` and `classic/` as an example).
2. Add it to the list in `src/templates/index.ts`.

It then shows up in Settings → Look, with its colours editable. Use `useSmoothProgress` from `src/templates/use-smooth-progress.ts` for progress visuals that move every frame.

## How the timing works

- Phases end at absolute wall-clock times, so a throttled background tab catches up instead of drifting.
- Ticks and bells are scheduled ahead on the Web Audio clock (`src/lib/timer.ts`), synced to the displayed seconds: the first tick lands as the display turns to 0:10, then every half second, with the bell in the last half second.
- Custom sounds are stored in IndexedDB (`src/lib/sounds.ts`); settings and the in-progress run in localStorage.
