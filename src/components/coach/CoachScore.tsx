'use client'
// Coach area → Score (Kyle 2026-12-11: "give them their schedule, and they can select a match and that opens up the match
// card and the scoring app we've developed"). The list: every match this season, today's first. One match: the live
// scorer (lineups, each bout on the scoring panel, Finalize saves the official result); everyone following the public
// match card sees it live as it's scored.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import type { ScoreMode } from '@/components/matchcard/LiveScoringPanel'
import { useLive, LiveBouts, LiveScorer } from '@/components/matchcard/LiveDual'
import { PublicLink, useCoachNav } from './CoachContext'

type Card = { card: string; date: string; time: string | null; label: string; where: string; live: string | null; dual_meet_id: string | null; added?: boolean }
type Opt = { id: number; display_name: string }
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }

export function CoachScoreList({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const nav = useCoachNav(schoolId, side)
  const [cards, setCards] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [parent, setParent] = useState(false)
  useEffect(() => { fetch(`/api/coach/score?school=${schoolId}&program=${program}`, { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.error) setErr(d.error); else { setCards(d.cards); setParent(!!d.parent) } }) }, [schoolId, program])
  const today = nav.today ?? todayIso()
  const groups: [string, Card[]][] = cards ? [
    ['Today', cards.filter(c => c.date === today)],
    ['Coming up', cards.filter(c => c.date > today)],
    ['Earlier', cards.filter(c => c.date < today).reverse()],
  ] : []
  const where = (w: string) => (w === 'home' ? 'vs.' : w === 'away' ? '@' : 'vs.')
  return (
    <div className="max-w-3xl space-y-5">
      <h1 className="text-xl font-bold">Score</h1>
      <p className="text-sm text-slate-600">{parent
        ? 'Pick a match to score it live. Fans following the match see every bout as you score it. When you’re done, Submit sends it to Mat Whizzer, who checks it before it’s the official result.'
        : 'Pick a match to score it live. Fans following the match see every bout as you score it. Finalize saves the official result.'}</p>
      {parent && <NewDual schoolId={schoolId} program={program} base={nav.base} today={today} />}
      {err && <p className="text-sm text-red-700">{err}</p>}
      {!cards && !err && <p className="text-sm text-slate-400">Loading…</p>}
      {cards?.length === 0 && <p className="text-sm text-slate-400">{parent ? 'No duals on the schedule yet.' : 'No duals on your schedule yet. Add them on the Schedule page.'}</p>}
      {groups.filter(([, cs]) => cs.length).map(([title, cs]) => (
        <section key={title}>
          <h2 className="mb-1 font-semibold">{title}</h2>
          <div className="divide-y divide-slate-100 border border-slate-200 bg-white">
            {cs.map(c => (
              <Link key={c.card} href={`${nav.base}/score/${c.card}`} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <span className="w-28 whitespace-nowrap">{day(c.date)}</span>
                <span className="w-20 text-slate-500">{c.time ?? ''}</span>
                <span className="flex-1">{where(c.where)} {c.label}{c.added && <span className="ml-2 text-[11px] text-amber-700">not on the schedule · not live</span>}</span>
                {c.live === 'submitted' ? <span className="text-xs text-blue-700">Submitted</span>
                  : c.live === 'final' ? <span className="text-xs text-emerald-700">Final</span>
                  : c.live === 'live' ? <span className="rounded-full bg-green-600 px-2 text-xs font-bold text-white">Live</span>
                  : <span className="bg-black px-2 py-0.5 text-xs font-bold text-amber-300">Score</span>}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export function CoachScorer({ schoolId, program, side, card, me, date, awayId, homeId, awayName, homeName, defaultMode, parent }: {
  schoolId: number; program: 'M' | 'F'; side: string; card: string; me: string | null; date: string | null; defaultMode: ScoreMode
  awayId: number | null; homeId: number | null; awayName: string; homeName: string
  parent?: boolean   // a parent scorer: Submit for Mat Whizzer to check (Kyle 2026-12-11)
}) {
  const nav = useCoachNav(schoolId, side)
  const coach = { school: schoolId, program, parent }
  const { s, reload } = useLive(card, true, coach)
  const on = s && s.live ? s : null
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <Link href={`${nav.base}/score`} className="text-sm text-blue-700 underline">← All matches</Link>
        <h1 className="text-xl font-bold">{awayName} @ {homeName}</h1>
        {date && <span className="text-sm text-slate-500">{day(date)}</span>}
        <PublicLink href={`/meets/${card}`} className="text-sm text-blue-700 underline">Public match card</PublicLink>
      </div>
      <LiveScorer card={card} gender={program} s={s} reload={reload} me={me} awayId={awayId} homeId={homeId} awayName={awayName} homeName={homeName} coach={coach} defaultMode={defaultMode} />
      {on && <LiveBouts s={on} awayName={awayName} homeName={homeName} />}
    </div>
  )
}

/** a parent scores a dual that isn't on the schedule (Kyle 2026-12-11): it isn't live, and Mat Whizzer checks it before
 *  it's official. One already on the schedule that day opens instead (scored live, as usual). */
function NewDual({ schoolId, program, base, today }: { schoolId: number; program: 'M' | 'F'; base: string; today: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Opt[]>([])
  const [opp, setOpp] = useState<Opt | null>(null)
  const [date, setDate] = useState(today)
  const [where, setWhere] = useState<'home' | 'away' | 'neutral'>('home')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (opp || q.trim().length < 2) return
    const t = setTimeout(() => { createSupabaseBrowser().rpc('search_schools', { p_query: q.trim() }).then(({ data }) => setHits(((data ?? []) as Opt[]).filter(s => s.id !== schoolId).slice(0, 8))) }, 250)
    return () => clearTimeout(t)
  }, [q, opp, schoolId])
  const go = async () => {
    if (!opp) return
    setBusy(true); setErr(null)
    const r = await fetch('/api/coach/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, opponent: opp.id, date, where }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok || !d.card) return setErr(d.error ?? 'Couldn’t add it')
    router.push(`${base}/score/${d.card}`)
  }
  if (!open) return <button onClick={() => setOpen(true)} className="border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">+ Score a dual that isn&apos;t on the schedule</button>
  return (
    <div className="space-y-2 border border-slate-200 bg-white p-3 text-sm">
      <p className="text-xs text-slate-500">It won&apos;t be live: Mat Whizzer checks it, then puts it on the schedule with your result.</p>
      <div className="relative">
        {opp ? <div className="flex items-center gap-2">Against <b>{opp.display_name}</b> <button onClick={() => { setOpp(null); setQ('') }} className="text-xs text-slate-500 underline">change</button></div>
          : <input value={q} onChange={e => setQ(e.target.value)} placeholder="The other team" className="w-full max-w-72 border border-slate-300 px-2 py-1" />}
        {!opp && hits.length > 0 && (
          <div className="absolute z-10 mt-1 w-72 border border-slate-200 bg-white shadow">
            {hits.map(h => <button key={h.id} onClick={() => { setOpp(h); setHits([]) }} className="block w-full px-2 py-1 text-left hover:bg-slate-50">{h.display_name}</button>)}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input type="date" value={date} onChange={e => setDate(e.target.value)} className="border border-slate-300 px-2 py-1" />
        {(['home', 'away', 'neutral'] as const).map(w => <label key={w} className="flex items-center gap-1"><input type="radio" checked={where === w} onChange={() => setWhere(w)} />{w === 'home' ? 'Home' : w === 'away' ? 'Away' : 'Neutral'}</label>)}
      </div>
      <div className="flex items-center gap-2">
        <button disabled={busy || !opp || !date} onClick={go} className="bg-black px-3 py-1 font-semibold text-white disabled:opacity-40">{busy ? 'Opening…' : 'Score it'}</button>
        <button onClick={() => setOpen(false)} className="text-slate-500 underline">Cancel</button>
        {err && <span className="text-red-700">{err}</span>}
      </div>
    </div>
  )
}
