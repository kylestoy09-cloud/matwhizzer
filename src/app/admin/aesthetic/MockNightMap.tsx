'use client'

// The night map in the Aesthetic Tool's home page: the real component (live on the home pages since 2026-12-17) with
// the side's schedule for the night picked here — the site itself always shows tonight.
import { useEffect, useState } from 'react'
import { NightMap } from '@/components/site/NightMap'
import type { NightMap as Data } from '@/lib/nightMap'

const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }

export function MockNightMap({ girls, mobile }: { girls: boolean; mobile?: boolean }) {
  const [date, setDate] = useState<string | null>(null)
  const [state, setState] = useState<{ key: string; data: Data | null; error?: string } | null>(null)
  const key = `${girls ? 'F' : 'M'}|${date ?? ''}`
  useEffect(() => {
    let off = false
    fetch(`/api/admin/night-map?gender=${girls ? 'F' : 'M'}${date ? `&date=${date}` : ''}`).then(r => r.json())
      .then(d => { if (off) return; if (d.error) setState({ key, data: null, error: d.error }); else { setState({ key: `${girls ? 'F' : 'M'}|${d.date}`, data: d }); if (!date) setDate(d.date) } })
      .catch(() => { if (!off) setState({ key, data: null, error: 'Could not load the night' }) })
    return () => { off = true }
  }, [girls, date, key])
  const shown = state?.data ?? null
  return (
    <div id="mock-night-map">
      <div className="mb-3 flex flex-wrap items-center gap-2 border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-slate-700">
        <span>Tonight in Jersey, as on the home page. See another night:</span>
        <button onClick={() => date && setDate(addDays(date, -1))} className="border border-slate-300 bg-white px-1.5">‹</button>
        <input type="date" value={date ?? ''} onChange={e => e.target.value && setDate(e.target.value)} className="border border-slate-300 bg-white px-1 py-0.5" />
        <button onClick={() => date && setDate(addDays(date, 1))} className="border border-slate-300 bg-white px-1.5">›</button>
        {state && state.key !== key && <span className="text-slate-400">Loading…</span>}
      </div>
      {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : shown ? <NightMap key={`${shown.gender}|${shown.date}`} data={shown} mobile={mobile} /> : <p className="text-sm text-slate-400">Loading…</p>}
    </div>
  )
}
