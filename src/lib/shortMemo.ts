// A short in-memory memo (2026-12-06, the 7 Things preseason lists were slow): many lists built back to back — the
// pre-build after a save, or a visitor clicking through tabs — share one read of the heavy data (ratings, rosters,
// postseason, the freshman list) instead of repeating it for every list. Per server instance; entries live `ms`.
const store = new Map<string, { at: number; v: Promise<unknown> }>()

export function shortMemo<T>(key: string, ms: number, make: () => Promise<T>): Promise<T> {
  const hit = store.get(key)
  if (hit && Date.now() - hit.at < ms) return hit.v as Promise<T>
  const v = make().catch(e => { store.delete(key); throw e })
  store.set(key, { at: Date.now(), v })
  return v
}
