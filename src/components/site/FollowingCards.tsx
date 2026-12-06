'use client'
// My Schools / My Wrestlers (Kyle 2026-12-06): under the 7 Things card on the home page. The signed-in fan's school and
// followed schools (State rank, next event, last result) and followed wrestlers (school, weight, Whiz Rank, last bout).
// Signed out: a line to sign in and follow. Data: /api/me/following (src/lib/following.ts).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { MySchool, MyWrestler, NextEvent, Foe } from '@/lib/following'

const RED = '#d4192a'
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-2.5"><p className="text-[11px] font-black uppercase tracking-widest" style={{ color: RED }}>{title}</p></div>
      {children}
    </section>
  )
}

// next (Kyle 2026-12-06, mock first): each school's next 3 events (a dual opens a team-score prediction) and each
// wrestler's next 3 likely opponents (each opens the head-to-head)
export function FollowingCards({ gender, stacked, next = false }: { gender: 'M' | 'F'; stacked?: boolean; next?: boolean }) {
  const [d, setD] = useState<{ signedIn: boolean; schools?: MySchool[]; wrestlers?: MyWrestler[] } | null>(null)
  useEffect(() => { fetch(`/api/me/following?gender=${gender}${next ? '&next=1' : ''}`).then(r => r.json()).then(setD).catch(() => setD({ signedIn: false })) }, [gender, next])
  const side = gender === 'F' ? 'girls' : 'boys'
  if (!d) return null
  if (!d.signedIn) return (
    <section className="border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
      <Link href="/signin" className="font-semibold underline">Sign in</Link> or <Link href="/signup" className="font-semibold underline">sign up</Link> to follow your schools and wrestlers — their next events and latest results show here.
    </section>
  )
  return (
    <div className={stacked ? 'space-y-4' : 'grid gap-4 sm:grid-cols-2'}>
      <Card title="My Schools">
        {!d.schools?.length ? <p className="px-4 py-4 text-sm text-slate-500">Follow a school from its page, or pick your school in <Link href="/settings" className="underline">Settings</Link>.</p> : (
          <ul className="divide-y divide-slate-100">
            {d.schools.map(s => (
              <li key={s.id} className="px-4 py-2.5">
                <div className="flex items-center gap-2">
                  {s.rank != null && <span className="text-xs font-bold tabular-nums text-slate-500">#{s.rank}</span>}
                  <Link href={`/${side}/schools/${s.id}`} className="text-sm font-bold text-slate-900 hover:underline">{s.name}</Link>
                  {s.primary && <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Your school</span>}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {s.next ? <>Next: {day(s.next.date)} · {s.next.href ? <Link href={s.next.href} className="hover:underline">{s.next.label}</Link> : s.next.label}</> : 'Nothing scheduled yet'}
                </p>
                {s.last && <p className="text-xs text-slate-500">Last: <Link href={s.last.href} className="hover:underline">{s.last.label}</Link> · {day(s.last.date)}</p>}
                {next && !!s.events?.length && <ul className="mt-1.5 space-y-1">{s.events.map((e, i) => <EventRow key={i} e={e} gender={gender} />)}</ul>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="My Wrestlers">
        {!d.wrestlers?.length ? <p className="px-4 py-4 text-sm text-slate-500">Follow a wrestler from his profile.</p> : (
          <ul className="divide-y divide-slate-100">
            {d.wrestlers.map(w => (
              <li key={w.id} className="px-4 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <Link href={`/wrestler/${w.id}`} className="text-sm font-bold text-slate-900 hover:underline">{w.name}</Link>
                  {w.rank && <span className="shrink-0 text-[11px] font-semibold text-slate-500">{w.rank}</span>}
                </div>
                <p className="text-xs text-slate-500">{[w.school, w.weight].filter(Boolean).join(' · ')}</p>
                {w.last && <p className="text-xs text-slate-600"><span className="font-bold" style={{ color: w.last.won ? '#15803d' : RED }}>{w.last.won ? 'W' : 'L'}</span> {w.last.how} vs {w.last.opponent} · {day(w.last.date)}</p>}
                {next && !!w.foes?.length && <><p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">Next likely opponents</p><ul className="mt-0.5 space-y-1">{w.foes.map((f, i) => <FoeRow key={i} me={w} f={f} gender={gender} />)}</ul></>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

// a bout's predicted team points, as the match card counts them
const boutPts = (label: string) => { const l = label.toLowerCase(); return l.includes('pin') || l.includes('fall') ? 6 : l.includes('tech') ? 5 : l.includes('major') ? 4 : 3 }
type Pred = { favoredWrestler: 'a' | 'b' | 'even'; outcomeLabel: string }
const h2h = (a: string, b: string, gender: 'M' | 'F', weight?: number) =>
  fetch(`/api/h2h?a=${a}&b=${b}&gender=${gender}&edge=b${weight ? `&weight=${weight}` : ''}`).then(r => r.json()).then(d => (d.prediction ?? null) as Pred | null).catch(() => null)

/** one of a school's next events; a dual opens its team-score prediction (each bout's head-to-head, added up) */
function EventRow({ e, gender }: { e: NextEvent; gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState<{ away: string; home: string; a: number; b: number; tossups: number; bouts: number; of: number } | null | 'loading'>(null)
  async function run() {
    setOpen(o => !o)
    if (p || !e.cardId) return
    setP('loading')
    const c = await fetch(`/api/card-bouts?id=${e.cardId}&gender=${gender}`).then(r => r.json()).catch(() => null)
    if (!c?.bouts) { setP(null); return }
    const both = (c.bouts as { weight: number; a: { id: string } | null; b: { id: string } | null }[]).filter(x => x.a && x.b)
    const preds = await Promise.all(both.map(x => h2h(x.a!.id, x.b!.id, gender, x.weight)))
    let a = 0, b = 0, tossups = 0, n = 0
    for (const q of preds) { if (!q) continue; n++; if (q.favoredWrestler === 'even') tossups++; else if (q.favoredWrestler === 'a') a += boutPts(q.outcomeLabel); else b += boutPts(q.outcomeLabel) }
    setP({ away: c.away.name, home: c.home.name, a, b, tossups, bouts: n, of: c.bouts.length })
  }
  return (
    <li className="text-xs">
      <div className="flex items-center gap-2">
        <span className="w-12 shrink-0 tabular-nums text-slate-400">{day(e.date)}</span>
        {e.href ? <Link href={e.href} className="min-w-0 flex-1 truncate text-slate-700 hover:underline">{e.label}</Link> : <span className="min-w-0 flex-1 truncate text-slate-700">{e.label}</span>}
        {e.kind === 'dual' && e.cardId && <button onClick={run} className="shrink-0 border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50">{open ? 'Hide' : 'Predict ▾'}</button>}
      </div>
      {open && (
        <div className="ml-14 mt-1 border-l-2 pl-2" style={{ borderColor: RED }}>
          {p === 'loading' ? <p className="text-slate-400">Running the prediction…</p>
            : !p ? <p className="text-slate-400">No lineups to predict yet.</p>
            : <>
                <p className="font-bold text-slate-900">{p.away} <span className="tabular-nums">{p.a}</span> – <span className="tabular-nums">{p.b}</span> {p.home}</p>
                <p className="text-[11px] text-slate-500">Whizzer prediction · {p.bouts} of {p.of} bouts with both wrestlers{p.tossups ? ` · ${p.tossups} toss-up${p.tossups === 1 ? '' : 's'}` : ''}</p>
                {e.href && <Link href={e.href} className="text-[11px] font-semibold underline" style={{ color: RED }}>Open the match card →</Link>}
              </>}
        </div>
      )}
    </li>
  )
}

/** one likely opponent; opens the head-to-head prediction, and the full H2H page */
function FoeRow({ me, f, gender }: { me: MyWrestler; f: Foe; gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState<Pred | null | 'loading'>(null)
  async function toggle() {
    setOpen(o => !o)
    if (p) return
    setP('loading')
    setP(await h2h(me.id, f.id, gender, Number(me.weight) || undefined))
  }
  const side = gender === 'F' ? 'girls' : 'boys'
  return (
    <li className="text-xs">
      <button onClick={toggle} className="flex w-full items-center gap-2 text-left hover:bg-slate-50">
        <span className="w-12 shrink-0 tabular-nums text-slate-400">{day(f.date)}</span>
        <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-slate-800">{f.name}</span>{f.school ? <span className="text-slate-500"> · {f.school}</span> : null}</span>
        <span className="shrink-0 text-[10px] text-slate-400">{f.kind === 'dual' ? 'dual' : 'tourn.'} {open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="ml-14 mt-1 border-l-2 pl-2" style={{ borderColor: RED }}>
          <p className="text-[11px] text-slate-500">{f.event}</p>
          {p === 'loading' ? <p className="text-slate-400">Running the head-to-head…</p>
            : !p ? <p className="text-slate-400">Not enough between them to predict yet.</p>
            : <p className="font-semibold text-slate-800">{p.favoredWrestler === 'even' ? 'Toss-up' : `${p.favoredWrestler === 'a' ? me.name : f.name} favored`}{p.favoredWrestler !== 'even' && p.outcomeLabel ? ` · ${p.outcomeLabel}` : ''}</p>}
          <Link href={`/${side}/h2h?a=${me.id}&b=${f.id}`} className="text-[11px] font-semibold underline" style={{ color: RED }}>Full head-to-head →</Link>
        </div>
      )}
    </li>
  )
}
