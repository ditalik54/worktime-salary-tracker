/**
 * Tracks this device's own writes, so the "new data" watcher does not
 * mistake them for a change made on another device.
 */
let busy = 0
let lastEnd = 0
let version = 0

export async function localWrite<T>(fn: () => Promise<T>): Promise<T> {
  busy++
  try {
    return await fn()
  } finally {
    busy--
    lastEnd = Date.now()
    version++
  }
}

export function localWriteState() {
  return { busy: busy > 0, lastEnd, version }
}
