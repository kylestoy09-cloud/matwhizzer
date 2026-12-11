'use client'
// Coach area → Score (Kyle 2026-12-11: "give them their schedule, and they can select a match and that opens up the match
// card and the scoring app we've developed"). The list: every match this season, today's first. One match: the live
// scorer (lineups, each bout on the scoring panel, Finalize saves the official result); everyone following the public
// match card sees it live as it's scored.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { ScoreMode } from '@/components/matchcard/LiveScoringPanel'
import { useLive, LiveBouts, LiveScorer } from '@/components/matchcard/LiveDual'
import { PublicLink, useCoachNav } from './CoachContext'

type Card = { card: string; date: string; time: string | null; label: string; where: string; live: string | null; dual_meet_id: string | null }
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }

export function CoachScoreList({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const nav = useCoachNav(schoolId, side)
  const [cards, setCards] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { fetch(`/api/coach/score?school=${schoolId}&program=${program}`, { cache: 'no-store' }).then(r => r.json()).then(d => d.error ? setErr(d.error) : setCards(d.cards)) }, [schoolId, program])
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
      <p className="text-sm text-slate-600">Pick a match to score it live. Fans following the match see every bout as you score it. Finalize saves the official result.</p>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {!cards && !err && <p className="text-sm text-slate-400">Loading…</p>}
      {cards?.length === 0 && <p className="text-sm text-slate-400">No duals on your schedule yet. Add them on the Schedule page.</p>}
      {groups.filter(([, cs]) => cs.length).map(([title, cs]) => (
        <section key={title}>
          <h2 className="mb-1 font-semibold">{title}</h2>
          <div className="divide-y divide-slate-100 border border-slate-200 bg-white">
            {cs.map(c => (
              <Link key={c.card} href={`${nav.base}/score/${c.card}`} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <span className="w-28 whitespace-nowrap">{day(c.date)}</span>
                <span className="w-20 text-slate-500">{c.time ?? ''}</span>
                <span className="flex-1">{where(c.where)} {c.label}</span>
                {c.live === 'final' ? <span className="text-xs text-emerald-700">Final</span>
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

export function CoachScorer({ schoolId, program, side, card, me, date, awayId, homeId, awayName, homeName, defaultMode }: {
  schoolId: number; program: 'M' | 'F'; side: string; card: string; me: string | null; date: string | null; defaultMode: ScoreMode
  awayId: number | null; homeId: number | null; awayName: string; homeName: string
}) {
  const nav = useCoachNav(schoolId, side)
  const coach = { school: schoolId, program }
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
