'use client'
// The H2H tool's Teams tab (Kyle 2026-12-07: "can we add to the h2h tool and let people pick teams and play with lineups
// and get predictions"). Pick an away team and a home team: the match card for that dual, projected from this season's
// rosters — the Whizzer Prediction, every bout's head-to-head, and any weight can be changed (anyone on the roster, or
// left open) with the projected score following. Nothing is saved. Mock first (the Aesthetic Tool) until Kyle approves.
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { schoolIlikeOr } from '@/lib/saintNames'
import { TeamMatchupCard, type MeetDetail } from '@/components/matchcard/MatchCard'

type School = { id: number; display_name: string; logo_url: string | null }

function SchoolPick({ label, value, onChange }: { label: string; value: School | null; onChange: (s: School | null) => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<School[]>([])
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { setQ(value?.display_name ?? '') }, [value])
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2 || t === value?.display_name) { setHits([]); return }
    const timer = setTimeout(async () => {
      const { data } = await createSupabaseBrowser().from('schools').select('id, display_name, logo_url').or(schoolIlikeOr(t)).eq('is_nj', true).order('display_name').limit(8)
      setHits((data ?? []) as School[]); setOpen(true)
    }, 250)
    return () => clearTimeout(timer)
  }, [q, value])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <p className="mb-1 text-xs font-medium text-slate-500">{label}</p>
      <div className="flex items-center gap-2 border border-slate-300 bg-white px-2">
        {value?.logo_url && <img src={value.logo_url} alt="" className="h-6 w-6 object-contain" />}
        <input value={q} onChange={e => { setQ(e.target.value); if (value) onChange(null) }} onFocus={() => hits.length && setOpen(true)} placeholder="Search a school…" className="w-full py-2 text-sm outline-none" />
        {value && <button onClick={() => { onChange(null); setQ('') }} className="text-xs text-slate-400 hover:text-slate-700" title="Clear">✕</button>}
      </div>
      {open && hits.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 border border-slate-200 bg-white shadow-lg">
          {hits.map(s => (
            <button key={s.id} onClick={() => { onChange(s); setOpen(false); setHits([]) }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
              {s.logo_url ? <img src={s.logo_url} alt="" className="h-5 w-5 object-contain" /> : <span className="h-5 w-5" />}
              {s.display_name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function TeamH2H({ gender }: { gender: 'M' | 'F' }) {
  const [away, setAway] = useState<School | null>(null)
  const [home, setHome] = useState<School | null>(null)
  const [card, setCard] = useState<{ key: string; detail: MeetDetail } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const key = away && home ? `${away.id}-${home.id}` : ''
  useEffect(() => {
    if (!away || !home) return
    if (away.id === home.id) { setErr('Pick two different teams'); return }
    let off = false
    setErr(null)
    fetch(`/api/h2h/teams?gender=${gender}&away=${away.id}&home=${home.id}`).then(r => r.json())
      .then(j => { if (off) return; if (j.error) setErr(j.error); else setCard({ key: `${away.id}-${home.id}`, detail: j.card }) })
      .catch(e => { if (!off) setErr(String(e)) })
    return () => { off = true }
  }, [away, home, gender])
  return (
    <div className="space-y-4">
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        <SchoolPick label="Away" value={away} onChange={setAway} />
        <button onClick={() => { setAway(home); setHome(away) }} disabled={!away && !home} className="mb-1 border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40" title="Swap home and away">⇄</button>
        <SchoolPick label="Home" value={home} onChange={setHome} />
      </div>
      <p className="mx-auto max-w-3xl text-xs text-slate-500">
        Each team&apos;s lineup is projected from its roster. Change any weight to try your own lineup — the Whizzer Prediction updates as you go. Nothing is saved.
      </p>
      {err && <p className="text-center text-sm text-red-600">{err}</p>}
      {!key ? <p className="py-8 text-center text-sm text-slate-400">Pick two teams to see the dual.</p>
        : card?.key !== key ? (!err && <p className="py-8 text-center text-sm text-slate-500">Building the dual…</p>)
        : <TeamMatchupCard key={key} detail={card.detail} />}
    </div>
  )
}
