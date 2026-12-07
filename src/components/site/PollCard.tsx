'use client'
// Today's poll (Kyle 2026-12-06: under the 7 Things card and on Insight · Polls). The homepage test's Fan Poll card in the
// site's square style: the question, the answers to pick, Vote; after voting, each answer's share. Signed out: the
// question and answers, with "Sign in to vote". One vote per signed-in fan (/api/poll).
import Link from 'next/link'
import { useEffect, useState } from 'react'

const RED = '#d4192a'
type Poll = { signedIn: boolean; available?: boolean; id?: number; question?: string; answers?: string[]; voted?: number | null; total?: number; pct?: number[] }

// gender: that side's poll (or a general one), never the other side's (review 2026-12-06)
// fresh: the new look (Kyle 2026-12-07, the Aesthetic Tool mock first): a blue card, orange picks and bars, the header in
// the social graphics' stencil (Stardos Stencil) and plain text (Roboto Condensed)
// Kyle 2026-12-07: orange header letters, a pale orange body
const BLUE = '#1f4fb3', ORANGE = '#f28c28', PALE_ORANGE = '#fff0e0'
// demo: a sample state (the Aesthetic Tool's views)
export function PollCard({ empty, gender, fresh = false, demo }: { empty?: string; gender?: 'M' | 'F'; fresh?: boolean; demo?: Record<string, unknown> | null }) {
  const ACC = fresh ? ORANGE : RED
  const [poll, setPoll] = useState<Poll | null>(null)
  const [pick, setPick] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (demo) { setPoll(demo as never); return } fetch(`/api/poll${gender ? `?gender=${gender}` : ''}`).then(r => r.json()).then(setPoll).catch(() => setPoll({ signedIn: false, available: false })) }, [gender, demo])
  async function vote() {
    if (pick == null) return
    setBusy(true); setErr(null)
    try {
      const d = await (await fetch('/api/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice: pick, gender }) })).json()
      if (d.error) setErr(d.error); else setPoll(d)
    } finally { setBusy(false) }
  }
  if (!poll) return null
  if (!poll.available) return empty ? <section className="border border-slate-200 bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">{empty}</section> : null
  const voted = poll.voted != null
  return (
    <section className="border border-slate-200 bg-white" style={fresh ? { borderColor: BLUE, background: PALE_ORANGE, fontFamily: "'Roboto Condensed', sans-serif" } : undefined}>
      {fresh && <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto+Condensed:wght@400;700&display=swap" precedence="default" />}
      {fresh ? (
        <div className="relative px-4 py-2 text-center" style={{ background: BLUE }}>
          <p className="text-lg font-bold uppercase tracking-wide" style={{ fontFamily: "'Stardos Stencil', sans-serif", color: ORANGE }}>Fan Poll</p>
          {voted && poll.total != null && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold" style={{ color: ORANGE }}>{poll.total.toLocaleString()} vote{poll.total === 1 ? '' : 's'}</span>}
        </div>
      ) : (
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
        <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: RED }}>Fan Poll</p>
        {voted && poll.total != null && <span className="text-[10px] text-slate-400">{poll.total.toLocaleString()} vote{poll.total === 1 ? '' : 's'}</span>}
      </div>
      )}
      <div className="px-4 py-3">
        <p className="mb-3 text-sm font-bold leading-snug text-slate-800">{poll.question}</p>
        <div className="space-y-2">
          {(poll.answers ?? []).map((a, i) => {
            const pct = poll.pct?.[i] ?? 0, mine = voted ? poll.voted === i : pick === i
            return (
              <button key={i} onClick={() => !voted && poll.signedIn && setPick(i)} disabled={voted || !poll.signedIn}
                className={`relative w-full overflow-hidden border text-left transition-colors ${fresh ? 'bg-white ' : ''}${voted ? 'cursor-default border-slate-200' : mine ? (fresh ? 'bg-orange-50' : 'bg-red-50') : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'} disabled:cursor-default`}
                style={!voted && mine ? { borderColor: ACC } : undefined}>
                {voted && <div className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, background: `${ACC}1a` }} />}
                <div className="relative flex items-center justify-between px-3 py-2">
                  <span className="flex items-center gap-2">
                    {!voted && poll.signedIn && <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2" style={mine ? { borderColor: ACC, background: ACC } : { borderColor: '#cbd5e1' }} />}
                    <span className={`text-sm ${voted && mine ? 'font-bold' : 'text-slate-700'}`} style={voted && mine ? { color: ACC } : undefined}>{a}</span>
                  </span>
                  {voted && <span className="text-xs font-bold tabular-nums text-slate-500">{pct}%</span>}
                </div>
              </button>
            )
          })}
        </div>
        {!poll.signedIn
          ? <p className="mt-3 text-center text-xs text-slate-500"><Link href="/signin" className="font-semibold underline">Sign in</Link> to vote.</p>
          : voted ? <p className="mt-3 text-center text-xs text-slate-400">Thanks for voting!</p>
          : <button onClick={vote} disabled={pick == null || busy} className="mt-3 w-full py-2 text-sm font-bold text-white disabled:bg-slate-100 disabled:text-slate-400" style={pick != null && !busy ? { background: ACC } : undefined}>Vote</button>}
        {err && <p className="mt-2 text-center text-xs text-red-600">{err}</p>}
      </div>
    </section>
  )
}
