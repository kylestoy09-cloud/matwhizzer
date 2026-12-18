'use client'

// Daily Challenge (Kyle 2026-11-12), under Articles. One contest across boys and girls trivia, so both
// sides show the same list. Questions: one per date (12:00 AM – 11:59 PM Eastern), multiple choice or a
// ranking of four, with a time limit (30 s default); past dates are the archive. Winners: each week's two
// winners and their prize details. The research tabs hold the NJ boys wrestling history to write from.
// (The Challenge Sandbox was removed 2026-12-07: Kyle — the Daily Challenge page does everything; the looks are tested
// in the Aesthetic Tool's "View as".)
import { weekName, CHALLENGE_MESSAGES, RECEIPT_ASK_DAYS, DETAILS_KEPT_DAYS, type ChallengeMessageKey } from '@/lib/challenge'
import { ClaimForm } from '@/components/challenge/ChallengeExtras'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { PinsTab, LowSeedTab, SeedsTab } from './BoutsTabs'
import { NjwhLink } from '@/components/site/NjwhLink'
import { useHistory, ExplorerTab, SchoolsTab, MedalTableTab, WrestlersTab, TeamTitlesTab, AllFinishesTab, matchWeights, MATCHED_FROM } from './HistoryTabs'

type Q = { id: number; challenge_date: string; topic: 'boys' | 'girls' | 'general'; kind: 'choice' | 'rank'; question: string; options: string[]; correct: number[]; time_limit_sec: number; notes: string | null; plays: number; correct_count?: number; option_details?: string[] | null }
const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
const TABS = ['Questions', 'Leaderboard', 'Explorer', 'Schools', 'Medal Table', 'Wrestlers', 'Team titles', 'All finishes', 'Pins & Techs', 'Low-Seed Champs', 'Seeds'] as const
type Tab = typeof TABS[number]
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const TOPIC: Record<string, string> = { boys: 'Boys', girls: 'Girls', general: 'General' }

export function DailyChallengeClient() {
  const { loaded, gender } = useAdminGender()
  const [tab, setTab] = useState<Tab>('Questions')
  const sandbox = false   // the real game only (the sandbox was removed 2026-12-07)
  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <p className="text-xs text-slate-400 uppercase tracking-wide font-semibold mb-1">Articles · one contest for boys and girls</p>
      <div className="flex items-center gap-4 mb-4">
        <h1 className="text-lg font-bold text-slate-900">Daily Challenge</h1>
      </div>
      <div className="flex gap-1 border-b border-slate-200 mb-5 items-end">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-sm -mb-px border-b-2 ${tab === t ? 'border-black font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>
        ))}
      </div>
      {!loaded ? <p className="text-sm text-slate-400">Loading…</p>
        : tab === 'Questions' ? <QuestionsTab key={String(sandbox)} sandbox={sandbox} />
        : tab === 'Leaderboard' ? <LeaderboardArea key={String(sandbox)} sandbox={sandbox} />
        : tab === 'Pins & Techs' ? <PinsTab gender={gender === 'F' ? 'F' : 'M'} />
        : tab === 'Low-Seed Champs' ? <LowSeedTab gender={gender === 'F' ? 'F' : 'M'} />
        : tab === 'Seeds' ? <SeedsTab gender={gender === 'F' ? 'F' : 'M'} />
        : <Research tab={tab} />}
    </div>
  )
}

// The history behind the questions. Boys or girls (the side's own to start; the one contest uses both — Kyle
// 2026-11-13), and a year range: all years, since 1996 with today's 14 weights lined up (boys), or since any year.
function Research({ tab }: { tab: Tab }) {
  const { gender } = useAdminGender()
  const [who, setWho] = useState<'M' | 'F'>(gender === 'F' ? 'F' : 'M')
  const girls = who === 'F'
  const { data, error } = useHistory(who)
  const [matched, setMatched] = useState(false)
  const [since, setSince] = useState('')     // a year typed in: only finishes from then on
  const from = /^\d{4}$/.test(since) ? Number(since) : null
  const finishes = useMemo(() => {
    if (!data) return []
    const f = matched && !girls ? matchWeights(data.finishes) : data.finishes
    return from ? f.filter(x => x.year >= from) : f
  }, [data, matched, girls, from])
  const titles = useMemo(() => (data ? data.titles.filter(t => !from || t.year >= from) : []), [data, from])
  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!data) return <p className="text-sm text-slate-400">Loading the history…</p>
  const btn = (on: boolean) => `px-3 py-1 border ${on ? 'bg-black text-white border-black' : 'border-slate-300 hover:border-black'}`
  const switches = (
    <div className="flex items-center gap-2 mb-3 text-sm flex-wrap">
      <div className="flex">
        {(['M', 'F'] as const).map(g => <button key={g} onClick={() => { setWho(g); if (g === 'F') setMatched(false) }} className={btn(who === g)}>{g === 'M' ? 'Boys' : 'Girls'}</button>)}
      </div>
      <span className="text-slate-500 ml-3">Years</span>
      <button onClick={() => { setMatched(false); setSince('') }} className={btn(!matched && !since)}>All years</button>
      {!girls && tab !== 'Team titles' && <button onClick={() => { setMatched(true); setSince('') }} className={btn(matched)}>Since {MATCHED_FROM} (today&apos;s weights)</button>}
      <label className="flex items-center gap-1 text-slate-600">Since
        <input value={since} onChange={e => { setSince(e.target.value.replace(/\D/g, '').slice(0, 4)); setMatched(false) }} placeholder="2020" inputMode="numeric"
          className={`border px-2 py-1 w-20 ${since ? 'border-black' : 'border-slate-300'}`} />
      </label>
      {girls && <span className="text-xs text-slate-500">Girls: region and state podiums since 2019.</span>}
      {!girls && <span className="text-xs text-slate-500">Source: <NjwhLink /></span>}
      {matched && <span className="text-xs text-slate-500">Today&apos;s 14 weights only; each stands for the weights in brackets from earlier years (1996–2011, 2012–21), lined up by position.</span>}
    </div>
  )
  const key = `${who}${matched}${from ?? ''}`
  return <>
    {switches}
    {tab === 'Explorer' ? <ExplorerTab key={key} finishes={finishes} />
      : tab === 'Schools' ? <SchoolsTab key={key} finishes={finishes} titles={titles} />
      : tab === 'Medal Table' ? <MedalTableTab key={key} finishes={finishes} titles={titles} />
      : tab === 'Wrestlers' ? <WrestlersTab key={key} finishes={finishes} />
      : tab === 'Team titles' ? (girls ? <p className="text-sm text-slate-400">No girls team titles on file.</p> : <TeamTitlesTab titles={titles} />)
      : <AllFinishesTab key={key} finishes={finishes} />}
  </>
}

// ── Questions: one per date ──────────────────────────────────────────────────

function QuestionsTab({ sandbox }: { sandbox: boolean }) {
  const [rows, setRows] = useState<Q[] | null>(null)
  const [today, setToday] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [days, setDays] = useState(30)
  const [showPast, setShowPast] = useState(false)
  // the opener: the wording players see at the top of the challenge card, above the question (Kyle 2026-12-17)
  const [about, setAbout] = useState(''), [aboutSaved, setAboutSaved] = useState(''), [aboutDefault, setAboutDefault] = useState(''), [aboutMsg, setAboutMsg] = useState('')
  const saveAbout = async (text: string) => {
    setAboutMsg('Saving…')
    const d = await fetch('/api/admin/daily-challenge', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ about: text }) }).then(r => r.json()).catch(() => ({ error: 'Could not save' }))
    if (d.error) { setAboutMsg(d.error); return }
    setAbout(d.about); setAboutSaved(d.about); setAboutMsg('Saved. Players see it the next time the card loads.')
  }

  const load = useCallback(() => {
    fetch(`/api/admin/daily-challenge${sandbox ? '?sandbox=1' : ''}`).then(r => r.json())
      .then(d => { if (d.error) setError(d.error); else { setRows(d.rows); setToday(d.today); if (typeof d.about === 'string') { setAbout(d.about); setAboutSaved(d.about); setAboutDefault(d.aboutDefault ?? '') } } })
      .catch(() => setError('Could not load the questions'))
  }, [sandbox])
  useEffect(() => { load() }, [load])

  const byDate = useMemo(() => new Map((rows ?? []).map(r => [r.challenge_date, r])), [rows])
  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!rows || !today) return <p className="text-sm text-slate-400">Loading…</p>
  // Sandbox: any date can be set up (the sandbox picks its own "today")
  const start = sandbox ? addDays(today, -7) : today
  const upcoming = [...new Set([...Array.from({ length: days + 1 }, (_, i) => addDays(start, i)), ...rows.map(r => r.challenge_date).filter(d => sandbox || d >= today)])].sort()
  const past = sandbox ? [] : rows.filter(r => r.challenge_date < today)
  const filled = upcoming.filter(d => byDate.has(d)).length

  return (
    <div>
      {!sandbox && (
        <div className="mb-5 border border-slate-300 bg-slate-50 p-3">
          <label htmlFor="challenge-about" className="text-sm font-semibold text-slate-900">Opener message</label>
          <p className="mb-2 text-xs text-slate-500">The wording at the top of the Daily Challenge card, above the question, on the home pages and Insight. Everyone sees it, signed in or not.</p>
          <textarea id="challenge-about" value={about} onChange={e => { setAbout(e.target.value); setAboutMsg('') }} rows={4} maxLength={1200} className="w-full border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <button onClick={() => saveAbout(about)} disabled={!about.trim() || about.trim() === aboutSaved} className="bg-black px-3 py-1 font-semibold text-white disabled:opacity-40">Save</button>
            {about !== aboutSaved && <button onClick={() => { setAbout(aboutSaved); setAboutMsg('') }} className="text-slate-600 underline">Undo changes</button>}
            {aboutDefault && aboutSaved !== aboutDefault && <button onClick={() => { if (confirm('Put the original wording back?')) saveAbout('') }} className="text-slate-600 underline">Back to the original wording</button>}
            <span className="text-xs text-slate-500">{about.length} of 1,200 characters{aboutMsg ? ` · ${aboutMsg}` : ''}</span>
          </div>
        </div>
      )}
      <p className="text-sm text-slate-600 mb-3">
        {sandbox ? 'Sandbox questions: set them on any dates, then play them on the sandbox page. ' : 'One question per day, shown 12:00 AM – 11:59 PM Eastern. '}
        {filled} of {upcoming.length} days listed have one.
        {!sandbox && upcoming.length - filled > 0 && <span className="text-amber-700"> First open day: {dayLabel(upcoming.find(d => !byDate.has(d))!)}.</span>}
      </p>
      <div className="border border-slate-200 divide-y divide-slate-100">
        {upcoming.map(d => (
          <DayRow key={d} date={d} today={today} q={byDate.get(d) ?? null} sandbox={sandbox} editing={editing === d}
            onEdit={() => setEditing(d)} onDone={() => { setEditing(null); load() }} />
        ))}
      </div>
      <button onClick={() => setDays(days + 30)} className="mt-2 text-sm underline text-slate-500 hover:text-black">Show 30 more days</button>

      {!sandbox && (
        <div className="mt-8">
          <button onClick={() => setShowPast(v => !v)} className="text-sm font-semibold text-slate-800">{showPast ? '▾' : '▸'} Archive ({past.length})</button>
          {showPast && (past.length === 0 ? <p className="text-sm text-slate-400 mt-2">Nothing has run yet.</p> : (
            <div className="border border-slate-200 divide-y divide-slate-100 mt-2">{past.map(q => <QuestionLine key={q.id} q={q} />)}</div>
          ))}
        </div>
      )}
    </div>
  )
}

function QuestionLine({ q }: { q: Q }) {
  const ans = q.kind === 'rank' ? q.correct.map(i => q.options[i]).join(' → ') : q.correct.map(i => q.options[i]).join(' + ')
  return (
    <div className="px-4 py-2 text-sm flex gap-3">
      <span className="text-xs text-slate-400 w-36 shrink-0 pt-0.5">{dayLabel(q.challenge_date)}</span>
      <div className="flex-1">
        <span className="text-[11px] uppercase text-slate-400 mr-2">{TOPIC[q.topic]} · {q.kind === 'rank' ? 'ranking' : 'choice'} · {q.time_limit_sec}s</span>
        <span className="font-medium">{q.question}</span> <span className="text-slate-500">— {ans}</span>
        {q.plays > 0 && <span className="text-xs text-slate-400"> · {q.plays} played, {q.correct_count ?? 0} right</span>}
        {/* everything kept (Kyle 2026-12-07: "archive everything from all answers to all additional answers"): each of the
            four answers, the right one(s) or the right order marked, and each answer's added detail */}
        <ol className="mt-1 space-y-0.5 text-xs">
          {q.options.map((o, i) => {
            const at = q.correct.indexOf(i), right = q.kind === 'rank' ? true : at >= 0
            return <li key={i} className={right && q.kind !== 'rank' ? 'font-semibold text-emerald-700' : 'text-slate-600'}>
              <span className="inline-block w-5 text-slate-400">{q.kind === 'rank' ? `${at + 1}.` : right ? '✓' : '·'}</span>{o}{q.option_details?.[i] ? <span className="font-normal text-slate-500"> — {q.option_details[i]}</span> : null}
            </li>
          })}
        </ol>
        {q.notes && <div className="text-xs text-slate-400">{q.notes}</div>}
      </div>
    </div>
  )
}

function DayRow({ date, today, q, sandbox, editing, onEdit, onDone }: { date: string; today: string; q: Q | null; sandbox: boolean; editing: boolean; onEdit: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    topic: q?.topic ?? 'boys', kind: q?.kind ?? 'choice', question: q?.question ?? '', options: q?.options ?? ['', '', '', ''],
    correct: q?.correct ?? [] as number[], time: String(q?.time_limit_sec ?? 30), notes: q?.notes ?? '',
    details: [0, 1, 2, 3].map(i => q?.option_details?.[i] ?? ''),
  })
  const [err, setErr] = useState<string | null>(null)
  const isToday = date === today
  const locked = !sandbox && !!q && q.plays > 0
  async function save() {
    const res = await fetch('/api/admin/daily-challenge', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sandbox, challenge_date: date, topic: f.topic, kind: f.kind, question: f.question, options: f.options, option_details: f.details, correct: f.correct, time_limit_sec: Number(f.time), notes: f.notes }) })
    const d = await res.json()
    if (!res.ok) return setErr(d.error)
    onDone()
  }
  async function remove() {
    if (!confirm(`Remove the ${dayLabel(date)} question?`)) return
    const res = await fetch(`/api/admin/daily-challenge?date=${date}${sandbox ? '&sandbox=1' : ''}`, { method: 'DELETE' })
    const d = await res.json()
    if (!res.ok) return setErr(d.error)
    onDone()
  }
  const setOpt = (i: number, v: string) => setF({ ...f, options: f.options.map((o, j) => (j === i ? v : o)) })
  const rankOf = (i: number) => f.correct.indexOf(i)
  const toggleRank = (i: number) => setF({ ...f, correct: rankOf(i) >= 0 ? f.correct.filter(x => x !== i) : [...f.correct, i] })

  if (editing) return (
    <div className="px-4 py-3 bg-slate-50 space-y-2">
      <p className="text-xs font-semibold text-slate-700">{dayLabel(date)}{isToday ? ' · today' : ''}</p>
      {locked && <p className="text-xs text-amber-800 bg-amber-50 px-2 py-1">{q!.plays} people have played this one — fix the wording only; the answer, type, topic and time stay as they were.</p>}
      <div className={`flex gap-2 flex-wrap text-sm items-center ${locked ? 'pointer-events-none opacity-50' : ''}`}>
        <select value={f.topic} onChange={e => setF({ ...f, topic: e.target.value as Q['topic'] })} className={input}><option value="boys">Boys</option><option value="girls">Girls</option><option value="general">General</option></select>
        <select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as Q['kind'], correct: [] })} className={input}><option value="choice">Multiple choice</option><option value="rank">Ranking (order all four)</option></select>
        <label className="text-xs text-slate-500 flex items-center gap-1">Seconds <input value={f.time} onChange={e => setF({ ...f, time: e.target.value.replace(/\D/g, '') })} className={`${input} w-16`} /></label>
      </div>
      <textarea value={f.question} onChange={e => setF({ ...f, question: e.target.value })} placeholder="Question" rows={2} className={`${input} w-full`} />
      <p className="text-xs text-slate-500">{f.kind === 'choice' ? 'Tick the right answer — or two, when two are right (the player then picks two).' : 'Click the numbers in the right order, first to last.'}</p>
      {f.options.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          {f.kind === 'choice'
            ? <input type="checkbox" disabled={locked} checked={f.correct.includes(i)} onChange={() => setF({ ...f, correct: f.correct.includes(i) ? f.correct.filter(x => x !== i) : [...f.correct, i].slice(-2) })} title="Right answer (up to two)" />
            : <button disabled={locked} onClick={() => toggleRank(i)} className={`w-7 h-7 text-xs border ${rankOf(i) >= 0 ? 'bg-black text-white border-black' : 'border-slate-300'}`}>{rankOf(i) >= 0 ? rankOf(i) + 1 : '–'}</button>}
          <input value={o} onChange={e => setOpt(i, e.target.value)} placeholder={`Option ${i + 1}`} className={`${input} flex-1`} />
          <input value={f.details[i]} onChange={e => setF({ ...f, details: f.details.map((d, j) => (j === i ? e.target.value : d)) })} placeholder="Shown with the answer (e.g. 34 state titles)" className={`${input} w-64`} />
        </div>
      ))}
      <input value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="Notes (how you got it, for later)" className={`${input} w-full`} />
      <div className="flex gap-2 items-center">
        <button onClick={save} className="px-3 py-1 text-sm bg-black text-white">Save</button>
        <button onClick={onDone} className="px-3 py-1 text-sm border border-slate-300">Cancel</button>
        {q && (sandbox || !isToday) && <button onClick={remove} className="ml-auto text-xs text-slate-400 hover:text-red-600">Remove</button>}
        {err && <span className="text-xs text-red-600">{err}</span>}
      </div>
    </div>
  )
  return (
    <div className={`flex items-start ${isToday ? 'bg-amber-50/60' : ''}`}>
      {q ? <div className="flex-1"><QuestionLine q={q} /></div> : (
        <div className="flex-1 px-4 py-2 text-sm flex gap-3"><span className="text-xs text-slate-400 w-36 shrink-0 pt-0.5">{dayLabel(date)}{isToday ? ' · today' : ''}</span><span className="text-slate-300">No question yet</span></div>
      )}
      <button onClick={onEdit} className="text-xs underline text-slate-500 hover:text-black shrink-0 px-4 py-2">{locked ? 'Fix wording' : q ? 'Edit' : 'Add'}</button>
    </div>
  )
}

// ── Winners ──────────────────────────────────────────────────────────────────

type Claim = { declined_at?: string | null; id: number; week_start: string; kind: 'top' | 'random'; name: string; email: string | null; notified_at: string | null; notify_error: string | null; full_name: string | null; shirt_size: string | null; address1: string | null; address2: string | null; city: string | null; state: string | null; zip: string | null; submitted_at: string | null; mailed_at: string | null; received_at?: string | null; receipt_no_at?: string | null }
type Week = { week_start: string; top_correct: number | null; top_ms: number | null; entrants: number }

// Winners (the challenge winners: most correct, least time) and Random Winners (drawn from everyone who played), each
// its own tab (Kyle 2026-12-07: "the leaderboard, winners tab and random winners tab so we could track both"): every
// picked week, the winner, their prize (size and address, no thanks, Mailed), and who has won more than once
function WinnersTab({ sandbox, kind }: { sandbox: boolean; kind: 'top' | 'random' }) {
  const [d, setD] = useState<{ weeks: Week[]; claims: Claim[] } | null>(null)
  const load = useCallback(() => { fetch(`/api/admin/challenge-winners${sandbox ? '?sandbox=1' : ''}`).then(r => r.json()).then(setD) }, [sandbox])
  useEffect(() => { load() }, [load])
  async function mailed(c: Claim) {
    if (!confirm(c.mailed_at ? 'Mark this prize NOT mailed?' : `Confirm the prize for ${c.full_name ?? c.name} was mailed? A week from now they are asked if it arrived.`)) return
    await fetch('/api/admin/challenge-winners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id, mailed: !c.mailed_at }) })
    load()
  }
  // winners are chosen by hand from the leaderboard (Kyle 2026-12-14: "remove the pick last week's winners - i need to
  // pick and do these manually"): Message first place, or Send random winner message on any player
  if (!d) return <p className="text-sm text-slate-400">Loading…</p>
  const pickBar = <p className="text-xs text-slate-500">Winners are chosen by hand on the Leaderboard tab: {kind === 'top' ? 'Message first place on a finished week.' : 'Send random winner message on any player’s row.'} They show here once messaged.</p>
  // every week with a prize
  const weeks: Week[] = [...d.weeks.filter(w => d.claims.some(c => c.week_start === w.week_start)), ...[...new Set(d.claims.map(c => c.week_start))].filter(w => !d.weeks.some(x => x.week_start === w)).map(w => ({ week_start: w, top_correct: null, top_ms: null, entrants: -1 }))].sort((a, b) => b.week_start.localeCompare(a.week_start))
  if (!weeks.length) return <div className="space-y-3">{pickBar}<p className="text-sm text-slate-400">Nobody has been messaged yet.</p></div>
  return (
    <div className="space-y-4">
      {pickBar}
      {weeks.map(w => {
        const cs = d.claims.filter(c => c.week_start === w.week_start && c.kind === kind)
        return (
          <div key={w.week_start} className="border border-slate-200">
            <p className="px-4 py-2 bg-slate-50 text-sm font-semibold border-b border-slate-200">{weekName(w.week_start)} · week of {dayLabel(w.week_start)} · {w.entrants > 0 ? `${w.entrants} players` : ''}</p>
            {!cs.length && <p className="px-4 py-2 text-sm text-slate-400">{kind === 'top' ? 'No first-place winner messaged for this week.' : 'No random winner messaged for this week.'}</p>}
            {cs.map(c => (
              <div key={c.id} className="px-4 py-2 text-sm border-b border-slate-100 last:border-0 flex gap-4 flex-wrap">
                <div className="w-56"><b>{c.name}</b>{c.kind === 'top' && w.top_correct != null && <span className="text-slate-500"> ({w.top_correct} correct, {((w.top_ms ?? 0) / 1000).toFixed(2)}s)</span>}<div className="text-xs text-slate-400">{c.email ?? (sandbox ? 'sandbox player' : 'no email')}</div></div>
                <div className="w-40 text-xs">{sandbox ? 'not emailed (sandbox)' : c.notified_at ? `emailed ${new Date(c.notified_at).toLocaleDateString()}` : <span className="text-red-600">email failed: {c.notify_error}</span>}</div>
                <div className="flex-1 text-xs">{c.mailed_at && !c.received_at && !c.address1 ? <span className="text-slate-500">never answered · name, size and address deleted automatically ({DETAILS_KEPT_DAYS} days after mailing)</span> : c.received_at ? <span className="text-green-700">got it {new Date(c.received_at).toLocaleDateString()} · name, size and address deleted</span> : c.submitted_at ? <>{c.full_name} · size {c.shirt_size}<br />{c.address1}{c.address2 ? `, ${c.address2}` : ''}, {c.city}{c.state ? `, ${c.state}` : ''} {c.zip}</> : c.declined_at ? <span className="text-slate-500">said no thanks</span> : <span className="text-amber-700">waiting for size and address</span>}</div>
                <label className="text-xs flex items-center gap-1"><input type="checkbox" checked={!!c.mailed_at} onChange={() => mailed(c)} disabled={!c.submitted_at || !!c.received_at || (!!c.mailed_at && !c.address1)} /> Mailed{c.mailed_at ? ` ${new Date(c.mailed_at).toLocaleDateString()}` : ''}</label>
                {c.mailed_at && !c.received_at && !!c.address1 && <div className="w-full text-xs text-slate-500">{c.receipt_no_at ? <span className="font-semibold text-red-700">Said “not yet” on {new Date(c.receipt_no_at).toLocaleDateString()}. They are asked again each time they sign in.</span> : `They are asked if it arrived from ${new Date(Date.parse(c.mailed_at) + RECEIPT_ASK_DAYS * 864e5).toLocaleDateString()}; on yes, their name, size and address are deleted. With no answer they are deleted ${new Date(Date.parse(c.mailed_at) + DETAILS_KEPT_DAYS * 864e5).toLocaleDateString()}.`}</div>}
              </div>
            ))}
          </div>
        )
      })}
      {(() => {
        const n = new Map<string, number>(); for (const c of d.claims) if (c.kind === kind) n.set(c.name, (n.get(c.name) ?? 0) + 1)
        const many = [...n].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1])
        return many.length ? <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">More than one win</p><ul className="text-sm">{many.map(([nm, k]) => <li key={nm}>{nm}: {k}</li>)}</ul></div> : null
      })()}
    </div>
  )
}

// The leaderboards (Kyle 2026-12-07): today, this week (Monday–Sunday; it starts over each Monday when the week's winners
// are picked) and all time — most correct, then least time on the correct ones. Admins only: players see just their rank.
type LbRow = { rank: number; player: string; prize: 'top' | 'random' | null; name: string; correct: number; ms: number; answered: number }
type Msgs = Record<ChallengeMessageKey, { subject: string; body: string; saved: boolean }>
type Box = { kind: 'top' | 'random'; row: LbRow; subject: string; body: string }
type Lb = { rows: LbRow[]; week: string; today: string; allWeeks?: string[]; over?: boolean; prize?: { first: boolean; notified_at: string | null; notify_error: string | null; submitted_at: string | null } | null; error?: string }
// Kyle 2026-12-14: This week, Last week, All time, then any week of the season from the picker. On a finished week,
// first place has a Message button: the words go to that player as an email and in the prize pop-up when they sign in.
function LeaderboardTab({ sandbox }: { sandbox: boolean }) {
  const [scope, setScope] = useState<'week' | 'last' | 'all' | 'pick'>('week')
  const [pick, setPick] = useState('')
  const [d, setD] = useState<Lb | null>(null)
  const [n, setN] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  // the saved first-place and random-winner messages (set on the Prize form & messages tab)
  const [msgs, setMsgs] = useState<Msgs | null>(null)
  useEffect(() => { fetch('/api/admin/challenge-winners').then(r => r.json()).then(x => setMsgs(x.messages ?? null)).catch(() => {}) }, [])
  const open = (kind: 'top' | 'random', row: LbRow) => { const t = (msgs ?? CHALLENGE_MESSAGES)[kind === 'top' ? 'first' : 'random']; setNote(null); setBox(box && box.kind === kind && box.row.player === row.player ? null : { kind, row, subject: t.subject, body: t.body }) }
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    const q = scope === 'pick' ? `scope=week&week=${pick}` : `scope=${scope}`
    fetch(`/api/challenge/leaderboard?${q}${sandbox ? `&sandbox=1&asOf=${new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })}&player=admin` : ''}`).then(r => r.json()).then(setD).catch(() => setD({ rows: [], week: '', today: '', error: 'Could not load' }))
  }, [scope, pick, sandbox, n])
  const go = (k: typeof scope, w = '') => { setD(null); setBox(null); setNote(null); setPick(w); setScope(k) }
  const label = scope === 'all' ? 'All time' : d?.week ? `${weekName(d.week)} · Monday ${dayLabel(d.week)} to Sunday` : ''
  const btn = (on: boolean) => `border px-3 py-1 text-xs font-medium ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`
  const canMessage = !sandbox && scope !== 'all' && !!d?.over && !!d.rows.length && d.rows[0].correct > 0 && (!d.prize || d.prize.first)
  async function send(force = false) {
    if (!box || !d) return
    if (!force && !confirm(`Send this to ${box.row.name}? It goes by email, and pops up with the prize form the next time they sign in.`)) return
    setBusy(true); setNote(null)
    const res = await fetch('/api/admin/challenge-winners', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'notify', kind: box.kind, week: d.week, player: box.row.player, subject: box.subject, body: box.body, force }) })
    const r = await res.json().catch(() => ({ error: 'Could not send it' }))
    setBusy(false)
    if (r.ask) { if (confirm(r.ask)) return send(true); return }
    if (r.error) return setNote({ ok: false, text: r.error })
    setNote({ ok: r.emailed, text: `${r.emailed ? `Emailed ${r.name}.` : `The email to ${r.name} did not go (${r.mailError}).`} The prize form pops up the next time they sign in, with your message.` })
    setBox(null); setN(x => x + 1)
  }
  const input = 'w-full border border-slate-300 px-2 py-1 text-sm'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button onClick={() => go('week')} className={btn(scope === 'week')}>This week</button>
        <button onClick={() => go('last')} className={btn(scope === 'last')}>Last week</button>
        <button onClick={() => go('all')} className={btn(scope === 'all')}>All time</button>
        <select value={scope === 'pick' ? pick : ''} onChange={e => (e.target.value ? go('pick', e.target.value) : go('week'))} className={`${btn(scope === 'pick')} bg-white !text-slate-700`} aria-label="Pick a week">
          <option value="">Pick a week…</option>
          {(d?.allWeeks ?? (pick ? [pick] : [])).map(w => <option key={w} value={w}>{weekName(w)} · {dayLabel(w)}</option>)}
        </select>
        <span className="ml-3 text-xs text-slate-500">{label}</span>
      </div>
      {!d ? <p className="text-sm text-slate-400">Loading…</p> : d.error ? <p className="text-sm text-red-600">{d.error}</p> : !d.rows.length ? <p className="text-sm text-slate-500">Nobody played.</p> : (
        <table className="text-sm">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="px-3 py-1">#</th><th className="px-3 py-1">Player</th><th className="px-3 py-1">Right–wrong</th><th className="px-3 py-1">Time on right answers</th><th className="px-3 py-1"></th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.rows.map(r => (
              <tr key={r.rank}><td className="px-3 py-1 tabular-nums font-semibold">{r.rank}</td><td className="px-3 py-1">{r.name}</td><td className="px-3 py-1 tabular-nums">{r.correct}–{r.answered - r.correct}</td><td className="px-3 py-1 tabular-nums text-slate-600">{(r.ms / 1000).toFixed(2)}s</td>
                <td className="px-3 py-1 text-xs">
                  {r.rank === 1 && canMessage && <button onClick={() => open('top', r)} className="mr-2 bg-red-700 px-2.5 py-0.5 font-semibold text-white">{d.prize?.notified_at ? 'Message first place again' : 'Message first place'}</button>}
                  {/* the random-winner message, to anyone who played that week (Kyle 2026-12-14) */}
                  {!sandbox && scope !== 'all' && r.prize !== 'top' && !(r.rank === 1 && canMessage) && <button onClick={() => open('random', r)} className="border border-sky-700 px-2.5 py-0.5 font-semibold text-sky-800">{r.prize === 'random' ? 'Random winner · message again' : 'Send random winner message'}</button>}
                  {r.rank === 1 && d.prize?.first && <span className="ml-2 text-slate-500">{d.prize.submitted_at ? 'sent their size and address' : d.prize.notified_at ? `messaged ${new Date(d.prize.notified_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · waiting for size and address` : d.prize.notify_error ? `email failed: ${d.prize.notify_error}` : ''}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {d && !sandbox && scope !== 'all' && !d.over && !!d.rows.length && <p className="text-xs text-slate-500">This week is still being played: first place can be messaged once it ends Sunday night. The random-winner message can go to anyone now.</p>}
      {d && !sandbox && scope === 'all' && !!d.rows.length && <p className="text-xs text-slate-500">To send a prize message, pick a week: a prize belongs to the week it was won.</p>}
      {d?.prize && !d.prize.first && <p className="text-xs text-amber-700">This week’s winner was already picked and is not the first-place player (first place had already won this season). See the Winners tab.</p>}
      {box && d && (
        <div className="max-w-2xl space-y-2 border-2 border-slate-300 bg-white p-4">
          <p className="text-sm font-bold text-slate-900">{box.kind === 'top' ? 'First-place message' : 'Random-winner message'} to {box.row.name} · {weekName(d.week)}</p>
          <p className="text-xs text-slate-500">Goes by email with a “Sign in to claim your prize” button. The next time they sign in, these words pop up with the form for shirt size, name and mailing address. {'{name}'} and {'{week}'} are filled in.</p>
          <input className={input} value={box.subject} onChange={e => setBox({ ...box, subject: e.target.value })} aria-label="Subject" />
          <textarea className={`${input} h-56`} value={box.body} onChange={e => setBox({ ...box, body: e.target.value })} aria-label="Message" />
          <div className="flex items-center gap-3">
            <button disabled={busy || !box.subject.trim() || !box.body.trim()} onClick={() => send()} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Sending…' : 'Send'}</button>
            <button onClick={() => setBox(null)} className="text-sm text-slate-500 underline">Cancel</button>
          </div>
        </div>
      )}
      {note && <p className={`text-sm ${note.ok ? 'text-green-700' : 'text-red-700'}`}>{note.text}</p>}
    </div>
  )
}


// Prize form & messages (Kyle 2026-12-14: "i need to see the form, i need to set the message on the form, i need to set
// the message for first place and the message for the random winner"). Three sets of words, each saved on its own, and
// on the right exactly what the winner sees when they sign in: the message, then the form.
const WORDS: [ChallengeMessageKey, string, string, string][] = [
  ['first', 'First-place message', 'Subject', 'Emailed to the first-place player and shown above the form when they sign in. {name} and {week} are filled in.'],
  ['random', 'Random-winner message', 'Subject', 'The same, for a random winner: whoever is drawn, or anyone you send it to from the leaderboard.'],
  ['form', 'Message on the form', 'Line above the boxes', 'The words on the prize form itself, for every winner.'],
]
function PrizeWordsTab() {
  const [m, setM] = useState<Msgs | null>(null)
  const [show, setShow] = useState<'first' | 'random'>('first')
  const [note, setNote] = useState<Partial<Record<ChallengeMessageKey, { ok: boolean; text: string }>>>({})
  useEffect(() => { fetch('/api/admin/challenge-winners').then(r => r.json()).then(x => setM(x.messages ?? { first: { ...CHALLENGE_MESSAGES.first, saved: false }, random: { ...CHALLENGE_MESSAGES.random, saved: false }, form: { ...CHALLENGE_MESSAGES.form, saved: false } })) }, [])
  if (!m) return <p className="text-sm text-slate-400">Loading…</p>
  const set = (k: ChallengeMessageKey, f: 'subject' | 'body', v: string) => setM({ ...m, [k]: { ...m[k], [f]: v } })
  async function save(k: ChallengeMessageKey) {
    const r = await (await fetch('/api/admin/challenge-winners', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: k, subject: m![k].subject, body: m![k].body }) })).json().catch(() => ({ error: 'Could not save it' }))
    setNote(n => ({ ...n, [k]: r.error ? { ok: false, text: r.error } : { ok: true, text: 'Saved.' } }))
    if (!r.error) setM(x => (x ? { ...x, [k]: { ...x[k], saved: true } } : x))
  }
  const box = 'w-full border border-slate-300 px-2 py-1 text-sm'
  const fill = (t: string) => t.replace(/\{name\}/g, 'Sample Player').replace(/\{week\}/g, 'Week 1')
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-5">
        {WORDS.map(([k, title, subj, help]) => (
          <div key={k} className="space-y-1.5 border border-slate-200 bg-white p-3">
            <p className="text-sm font-bold text-slate-900">{title}{m[k].saved ? '' : <span className="ml-2 text-xs font-normal text-amber-700">starting words, not saved yet</span>}</p>
            <p className="text-xs text-slate-500">{help}</p>
            <label className="block text-xs font-semibold text-slate-600">{subj}<input className={`${box} mt-0.5 font-normal`} value={m[k].subject} onChange={e => set(k, 'subject', e.target.value)} onFocus={() => { if (k !== 'form') setShow(k) }} /></label>
            <label className="block text-xs font-semibold text-slate-600">Message<textarea className={`${box} mt-0.5 font-normal ${k === 'form' ? 'h-28' : 'h-44'}`} value={m[k].body} onChange={e => set(k, 'body', e.target.value)} onFocus={() => { if (k !== 'form') setShow(k) }} /></label>
            <div className="flex items-center gap-3">
              <button onClick={() => save(k)} disabled={!m[k].subject.trim() || !m[k].body.trim()} className="bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">Save</button>
              {note[k] && <span className={`text-xs ${note[k]!.ok ? 'text-green-700' : 'text-red-700'}`}>{note[k]!.text}</span>}
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs">
          <b className="text-slate-700">What the winner sees when they sign in:</b>
          {(['first', 'random'] as const).map(k => <button key={k} onClick={() => setShow(k)} className={`border px-2.5 py-0.5 font-medium ${show === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600'}`}>{k === 'first' ? 'First place' : 'Random winner'}</button>)}
        </div>
        <div className="bg-slate-300 p-4">
          <div className="mx-auto w-full max-w-lg border border-slate-300 bg-white shadow-xl">
            <div className="flex items-center bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer<span className="ml-auto normal-case font-normal underline">Later</span></div>
            <div className="border-b border-slate-200 px-4 py-3"><h2 className="text-lg font-bold text-slate-900">{fill(m[show].subject)}</h2><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{fill(m[show].body)}</p></div>
            <ClaimForm key={show} demo={show === 'first' ? 'top' : 'random'} words={m.form} />
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">This is a working copy: you can fill it in and press Submit to see what they see next. Nothing is saved from here. The email carries the same message with a “Sign in to claim your prize” button.</p>
      </div>
    </div>
  )
}

// The Leaderboard tab (Kyle 2026-12-07): Leaderboard (Today / This week / All time), Winners (the challenge winners) and
// Random Winners, each week listed
function LeaderboardArea({ sandbox }: { sandbox: boolean }) {
  const [sub, setSub] = useState<'board' | 'top' | 'random' | 'words'>('board')
  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-slate-200">
        {([['board', 'Leaderboard'], ['top', 'Winners'], ['random', 'Random Winners'], ['words', 'Prize form & messages']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setSub(k)} className={`px-3 py-1.5 text-sm -mb-px border-b-2 ${sub === k ? 'border-black font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      {sub === 'board' ? <LeaderboardTab sandbox={sandbox} /> : sub === 'words' ? <PrizeWordsTab /> : <WinnersTab key={sub} sandbox={sandbox} kind={sub} />}
    </div>
  )
}
