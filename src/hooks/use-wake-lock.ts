import { useEffect } from "react"

/**
 * Keeps the screen on while `active` (so a phone doesn't sleep mid-session).
 * Browsers drop the lock whenever the tab is hidden, so it is taken again when
 * the page comes back. Does nothing where the Wake Lock API isn't supported.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false

    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible" || (lock && !lock.released)) return
      try {
        lock = await navigator.wakeLock.request("screen")
        if (cancelled) void lock.release()
      } catch {
        /* refused (battery saver, no user gesture yet): the screen just may sleep */
      }
    }

    void acquire()
    document.addEventListener("visibilitychange", acquire)
    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", acquire)
      void lock?.release()
    }
  }, [active])
}
