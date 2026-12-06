import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { findStation, MusicPlayer, type MusicSettings, type MusicState } from "@/lib/music"
import type { Snapshot } from "@/lib/timer"

const noop = () => () => {}
const off = (): MusicState => "off"

/**
 * Fades the chosen station in while the timer runs a phase picked in
 * `music.during`, and out otherwise (breaks, pauses, mute, stopped).
 * Returns a ref for the element that hosts the hidden player and its state.
 */
export function useMusic(music: MusicSettings, snap: Snapshot, muted: boolean) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [player, setPlayer] = useState<MusicPlayer | null>(null)

  useEffect(() => {
    if (hostRef.current) setPlayer(new MusicPlayer(hostRef.current))
  }, [])

  const station = findStation(music)
  const kind = snap.phase?.kind
  const shouldPlay = !muted && snap.mode === "running" && !!kind && music.during[kind]
  // a run is in progress: a live stream stays connected (silently) between the parts it plays in
  const active = snap.mode === "running" || snap.mode === "paused"

  useEffect(() => {
    player?.setVolume(music.volume)
  }, [player, music.volume])

  useEffect(() => {
    player?.set(station?.videoId ?? null, shouldPlay, active)
  }, [player, station?.videoId, shouldPlay, active])

  const state = useSyncExternalStore(player?.subscribe ?? noop, player?.getState ?? off)
  return { hostRef, station, state, shouldPlay }
}
