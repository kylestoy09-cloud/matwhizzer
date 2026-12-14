'use client'

// Daily Challenge leaderboard, poll card and prize form (Kyle 2026-11-12). Used on the admin sandbox page
// (sandbox prop) and, later, on the site.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { sandboxBody, sandboxQuery, type SandboxOpts } from './ChallengeCard'
import { easternDate, weekStart, weekName, CHALLENGE_MESSAGES } from '@/lib/challenge'

const box = 'border border-slate-200 bg-white p-5'
const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
const secs = (ms: number) => `${(ms / 1000).toFixed(2)}s`
const weekLabel = (iso: string) => `Week of ${new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`

// ── Leaderboard ──────────────────────────────────────────────────────────────

type Board = { week: string; rows: { rank: number; name: string; correct: number; ms: number; answered: number; me: boolean }[]; winners: { week: string; top: string | null; top_correct: number | null; top_ms: number | null; random: string | null; entrants: number }[]; error?: string }

export function ChallengeLeaderboard({ sandbox, refresh = 0 }: { sandbox?: SandboxOpts; refresh?: number }) {
  const [b, setB] = useState<Board | null>(null)
  useEffect(() => {
    fetch(`/api/challenge/leaderboard${sandboxQuery(sandbox)}`).then(r => r.json()).then(setB).catch(() => setB(null))
  }, [sandbox, refresh])
  if (!b) return <div className={box}><p className="text-sm text-slate-400">Loading…</p></div>
  if (b.error) return <div className={box}><p className="text-sm text-red-600">{b.error}</p></div>
  return (
    <div className={box}>
      <p className="text-xs uppercase tracking-wide font-semibold text-slate-400 mb-1">This week · {weekLabel(b.week)}</p>
      <p className="text-xs text-slate-500 mb-3">Most correct answers wins; ties go to the least total time.</p>
      {!b.rows.length ? <p className="text-sm text-slate-400">No answers yet this week.</p> : (
        <table className="w-full text-sm"><thead><tr className="text-[11px] uppercase text-slate-400 text-left"><th className="py-1">#</th><th>Player</th><th className="text-right">Correct</th><th className="text-right">Time</th></tr></thead>
          <tbody>{b.rows.slice(0, 25).map(r => (
            <tr key={r.rank} className={`border-t border-slate-100 ${r.me ? 'bg-amber-50 font-semibold' : ''}`}><td className="py-1 text-slate-400">{r.rank}</td><td>{r.name}{r.me ? ' (you)' : ''}</td><td className="text-right tabular-nums">{r.correct}/{r.answered}</td><td className="text-right tabular-nums">{r.correct ? secs(r.ms) : '—'}</td></tr>
          ))}</tbody></table>
      )}
      {b.winners.length > 0 && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wide font-semibold text-slate-400 mb-1">Past winners</p>
          {b.winners.map(w => (
            <p key={w.week} className="text-sm text-slate-600">{weekLabel(w.week)}: <b>{w.top ?? 'no correct answers'}</b>{w.top && w.top_correct != null ? ` (${w.top_correct} correct, ${secs(w.top_ms ?? 0)})` : ''}{w.random ? ` · random winner: ${w.random}` : ''}</p>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Poll ─────────────────────────────────────────────────────────────────────

type PollState = { signedIn: boolean; available?: boolean; question?: string; answers?: string[]; voted?: number | null; total?: number; pct?: number[]; error?: string }

export function PollCard({ sandbox }: { sandbox?: SandboxOpts }) {
  const [p, setP] = useState<PollState | null>(null)
  const load = useCallback(() => { fetch(`/api/poll${sandboxQuery(sandbox)}`).then(r => r.json()).then(setP) }, [sandbox])
  useEffect(() => { load() }, [load])
  async function vote(choice: number) {
    const r = await fetch('/api/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...sandboxBody(sandbox), choice }) })
    const d = await r.json()
    setP(r.ok ? d : { ...(p ?? { signedIn: true }), error: d.error })
  }
  if (!p) return <div className={box}><p className="text-sm text-slate-400">Loading…</p></div>
  if (!p.signedIn) return <div className={box}><p className="text-xs uppercase tracking-wide font-semibold text-slate-400 mb-2">Poll</p><Link href="/signup" className="inline-block px-4 py-2 bg-black text-white text-sm font-semibold">Set up a profile to vote</Link></div>
  if (!p.available) return <div className={box}><p className="text-xs uppercase tracking-wide font-semibold text-slate-400 mb-1">Poll</p><p className="text-sm text-slate-500">No poll today.</p></div>
  return (
    <div className={box}>
      <p className="text-xs uppercase tracking-wide font-semibold text-slate-400 mb-2">Poll</p>
      <p className="font-semibold text-slate-900 mb-3">{p.question}</p>
      <div className="grid gap-2">
        {(p.answers ?? []).map((a, i) => p.voted == null
          ? <button key={i} onClick={() => vote(i)} className="text-left px-3 py-2 border border-slate-300 hover:border-black text-sm">{a}</button>
          : (
            <div key={i} className={`relative border text-sm px-3 py-2 ${p.voted === i ? 'border-black font-semibold' : 'border-slate-200'}`}>
              <div className="absolute inset-y-0 left-0 bg-slate-100" style={{ width: `${p.pct?.[i] ?? 0}%` }} />
              <div className="relative flex justify-between"><span>{a}</span><span className="tabular-nums">{p.pct?.[i] ?? 0}%</span></div>
            </div>
          ))}
      </div>
      {p.voted != null && <p className="text-xs text-slate-400 mt-2">{p.total} vote{p.total === 1 ? '' : 's'}</p>}
      {p.error && <p className="text-xs text-red-600 mt-2">{p.error}</p>}
    </div>
  )
}

// ── Prize form ───────────────────────────────────────────────────────────────

type Claim = { id: number; week_start: string; kind: 'top' | 'random'; submitted_at: string | null; shirt_size: string | null; declined_at?: string | null }
const SIZE_LABEL: Record<string, string> = { S: 'Small', M: 'Medium', L: 'Large', XL: 'X Large', XXL: 'XX Large' }

// demo: the Aesthetic Tool's Winner view — a sample prize, and Send only shows the thank-you (nothing saved)
const demoClaim = (kind: 'top' | 'random') => ({ signedIn: true, sizes: ['S', 'M', 'L', 'XL', 'XXL'], claims: [{ id: 0, week_start: weekStart(easternDate()), kind, submitted_at: null, shirt_size: null }] })
// two winner boxes (Kyle 2026-12-07: "one actually won and the other wasn't smart, but we randomly picked them anyway"):
// the challenge winner in red, the random draw in powder blue, each with its own words
const WIN = {
  top: { head: 'You won the Daily Challenge!', bg: '#d4192a', line: 'You had the most correct answers in the fastest time this week.' },
  random: { head: 'Your name was drawn!', bg: '#0080c6', line: 'You were picked at random from everyone who played the Daily Challenge this week.' },
}
// words: the admin preview's unsaved words for the form (Kyle 2026-12-14: "i need to see the form")
// onDone: the form was sent or the prize waived (the sign-in pop-up closes its banner and offers Close)
export function ClaimForm({ sandbox, refresh = 0, demo, words, onDone }: { sandbox?: SandboxOpts; refresh?: number; demo?: 'top' | 'random'; words?: { subject: string; body: string }; onDone?: () => void }) {
  const [data, setData] = useState<{ signedIn: boolean; sizes?: string[]; claims?: Claim[]; form?: { subject: string; body: string } } | null>(demo ? demoClaim(demo) : null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [sent, setSent] = useState<'' | 'sent' | 'declined'>('')
  const load = useCallback(() => { if (demo) return; fetch(`/api/challenge/claim${sandboxQuery(sandbox)}`).then(r => r.json()).then(setData) }, [sandbox, demo])
  useEffect(() => { load() }, [load, refresh])
  if (!data) return null
  if (!data.signedIn) return <div className={box}><p className="text-sm">Sign in to claim your prize.</p></div>
  if (sent) return <div className="border p-5" style={{ borderColor: '#b9dcf2', background: '#e8f4fc' }}>{sent === 'sent' ? <><p className="font-bold text-slate-900">Thanks! Your hat and t-shirt are on their way.</p><p className="mt-1 text-sm text-slate-600">We&apos;ll send them to the address you gave us.</p></> : <p className="font-bold text-slate-900">No problem — congratulations on winning!</p>}</div>
  const open = (data.claims ?? []).filter(c => !c.submitted_at && !c.declined_at)
  if (!open.length) return sandbox ? <div className={box}><p className="text-xs uppercase tracking-wide font-semibold text-slate-400 mb-1">Prize</p><p className="text-sm text-slate-500">{data.claims?.length ? 'Prize details sent.' : 'This player has no prize to claim.'}</p></div> : null
  const c = open[0]
  const formWords = words ?? data.form ?? CHALLENGE_MESSAGES.form
  async function submit() {
    if (demo) { if (!form.shirt_size || !form.full_name || !form.address1 || !form.city || !form.zip) return setMsg({ ok: false, text: 'Pick a shirt size and fill in your name, address, city and ZIP' }); setSent('sent'); return }
    const r = await fetch('/api/challenge/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...sandboxBody(sandbox), id: c.id, ...form }) })
    const d = await r.json()
    if (!r.ok) return setMsg({ ok: false, text: d.error })
    setSent('sent'); setForm({}); onDone?.(); load()
  }
  // "No thanks" (Kyle 2026-12-07)
  async function decline() {
    if (!confirm('Waive your prize? You can\'t change this later.')) return
    if (demo) { setSent('declined'); return }
    const r = await fetch('/api/challenge/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...sandboxBody(sandbox), id: c.id, action: 'decline' }) })
    const d = await r.json()
    if (!r.ok) return setMsg({ ok: false, text: d.error })
    setSent('declined'); onDone?.(); load()
  }
  const f = (k: string, label: string, w = 'w-full') => <input value={form[k] ?? ''} onChange={e => setForm({ ...form, [k]: e.target.value })} placeholder={label} className={`${input} ${w}`} />
  return (
    // the Daily Challenge look (Kyle 2026-12-07): red stencil header, light blue body
    <div className="border" style={{ borderColor: '#b9dcf2', background: '#e8f4fc' }}>
      <p className="px-5 py-2 text-center text-lg font-bold uppercase tracking-wide text-white" style={{ background: WIN[c.kind].bg, fontFamily: "'Stardos Stencil', sans-serif" }}>{WIN[c.kind].head}</p>
      <div className="p-5">
      <p className="text-sm text-slate-700 mb-1"><b>{weekName(c.week_start)}</b> ({weekLabel(c.week_start).replace('Week of ', 'week of ')}). {WIN[c.kind].line}</p>
      {/* the message on the form: set on Daily Challenge → Leaderboard → Prize form & messages (Kyle 2026-12-14) */}
      <p className="text-sm text-slate-700 mb-2 whitespace-pre-wrap">{formWords.body}</p>
      <p className="text-sm font-semibold text-slate-900 mb-3">{formWords.subject}</p>
      <div className="grid gap-2 max-w-md">
        <label className="text-xs font-semibold text-slate-600">Shirt size
          <select value={form.shirt_size ?? ''} onChange={e => setForm({ ...form, shirt_size: e.target.value })} className={`${input} mt-1 block w-full font-normal`}><option value="">Pick a size…</option>{(data.sizes ?? []).map(s => <option key={s} value={s}>{SIZE_LABEL[s] ?? s}</option>)}</select>
        </label>
        {f('full_name', 'Name')}{f('address1', 'Address')}
        <div className="flex gap-2">{f('city', 'City', 'flex-1')}{f('zip', 'ZIP', 'w-28')}</div>
        <div className="flex items-center gap-3">
          <button onClick={submit} className="px-4 py-2 text-sm font-bold text-white" style={{ background: '#d4192a' }}>Submit</button>
          {/* waive the prize (Kyle 2026-12-07: "give them an option to say no thanks") */}
          <button onClick={decline} className="border border-slate-400 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">No thanks, waive my prize</button>
        </div>
        {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
      </div>
      </div>
    </div>
  )
}
