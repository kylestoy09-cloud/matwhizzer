'use client'

// The Daily Challenge for one day (Kyle 2026-11-12). Signed out: the button asks the fan to set up a
// profile. Signed in: "Today's Challenge" asks the server to start the clock and shows the question with a
// countdown (30 s unless the question says otherwise); one attempt; the right answer shows after. The
// server keeps the time, so refreshing doesn't reset it. Used on the admin sandbox page (sandbox prop) and the home
// pages (Kyle 2026-12-07, the Aesthetic Tool mock first): one contest for boys and girls, a light blue card with a red
// stencil header (Stardos Stencil, as the social graphics) and plain text (Roboto Condensed); the explanation; signed
// out, "Create login"; signed in, this week's and all-time records (right–wrong; time only breaks ties) and, after the
// answer, where the player ranks today and this week ("#12 of 87"), checked again every 30 seconds.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { fontsCss } from '@/lib/siteLook'

export type SandboxOpts = { asOf: string; player: string }
type State = {
  signedIn: boolean; available?: boolean; status?: 'ready' | 'playing' | 'done'; topic?: string; kind?: 'choice' | 'rank'
  question?: string; options?: string[]; time_limit_sec?: number; ms_left?: number; picks?: number
  is_correct?: boolean | null; timed_out?: boolean; answer?: number[] | null; correct?: number[]; elapsed_ms?: number | null; error?: string; details?: string[] | null
  record?: { week: { right: number; wrong: number }; all: { right: number; wrong: number } }
  ranks?: { day: { rank: number; of: number } | null; week: { rank: number; of: number } | null; all: { rank: number; of: number } | null }
}

// Kyle 2026-12-07: a deeper light blue body, "almost like the chargers powder blue", and the header letters in it
const RED = '#d4192a', SKY = '#b3d8f2', SKY_LINE = '#7fb2da', POWDER = '#8cc8f2', NAVY = '#0b1f3f'   // the record-and-rank bar: navy, light blue letters (Kyle 2026-12-07)
const HEAD = "'Stardos Stencil', sans-serif", TEXT = "'Roboto Condensed', sans-serif"
const ABOUT = 'The Daily Challenge tests your knowledge of NJSIAA wrestling. Log in each day and take the Daily Challenge for chances to win prizes. At the end of the week, the player with the best score (most correct answers in the fastest time) and one random player win Mat Whizzer merch!'

export const sandboxQuery = (s?: SandboxOpts) => s ? `?sandbox=1&asOf=${s.asOf}&player=${encodeURIComponent(s.player)}` : ''
export const sandboxBody = (s?: SandboxOpts) => s ? { sandbox: true, asOf: s.asOf, player: s.player } : {}

// demo: a sample state (the Aesthetic Tool's views); Start and Submit step through it without touching the game
export function ChallengeCard({ sandbox, onAnswered, demo }: { sandbox?: SandboxOpts; onAnswered?: () => void; demo?: State | null }) {
  const [s, setS] = useState<State | null>(demo ?? null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<number[]>([])   // a choice: one, or two when two are right
  const [order, setOrder] = useState<number[]>([])
  const [left, setLeft] = useState(demo?.ms_left ?? 0)
  const deadline = useRef(0)

  const apply = useCallback((d: State) => {
    setS(d)
    if (d.status === 'playing') { deadline.current = Date.now() + (d.ms_left ?? 0); setLeft(d.ms_left ?? 0) }
  }, [])
  const load = useCallback(() => {
    if (demo) return   // the sample state is set from the start
    fetch(`/api/challenge${sandboxQuery(sandbox)}`).then(r => r.json()).then(apply).catch(() => setS({ signedIn: true, error: 'Could not load the challenge' }))
  }, [sandbox, apply, demo])
  useEffect(() => { load() }, [load])
  // the ranks move as more people play: check again every 30 seconds once answered
  useEffect(() => { if (s?.status !== 'done' || demo) return; const t = setInterval(load, 30_000); return () => clearInterval(t) }, [s?.status, load, demo])

  // The countdown the player sees; the server has the real clock
  useEffect(() => {
    if (s?.status !== 'playing') return
    if (!deadline.current) deadline.current = Date.now() + (s.ms_left ?? 0)   // a sample that starts mid-question
    const t = setInterval(() => {
      const ms = Math.max(0, deadline.current - Date.now())
      setLeft(ms)
      if (ms === 0) { clearInterval(t); setTimeout(load, 1600) }   // past the grace: the server marks it out of time
    }, 100)
    return () => clearInterval(t)
  }, [s?.status, s?.ms_left, load])

  async function post(body: Record<string, unknown>) {
    if (demo) {   // the sample: Start shows the question, Submit the answered view
      if (body.action === 'start') apply({ ...demo, status: 'playing', ms_left: 30_000 })
      else apply({ ...demo, status: 'done', is_correct: true, elapsed_ms: 7420, answer: body.answer as number[], correct: demo.options?.map((_, i) => i) ?? [], ranks: { day: { rank: 12, of: 87 }, week: { rank: 8, of: 140 }, all: { rank: 31, of: 412 } } })
      return
    }
    setBusy(true)
    const r = await fetch('/api/challenge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...sandboxBody(sandbox), ...body }) })
    const d = await r.json()
    setBusy(false)
    if (!r.ok) return setS(prev => ({ ...(prev ?? { signedIn: true }), error: d.error }))
    apply(d)
    if (d.status === 'done') onAnswered?.()
  }

  const btn = 'px-4 py-2 text-sm font-bold text-white disabled:opacity-40'
  const fontLink = fontsCss(['Roboto Condensed'])
  const shell = (body: React.ReactNode, right?: React.ReactNode) => (
    <section className="border" style={{ borderColor: SKY_LINE, background: SKY, fontFamily: TEXT }}>
      {fontLink && <link rel="stylesheet" href={fontLink} precedence="default" />}
      {/* the title centered (Kyle 2026-12-07); the clock sits at the right */}
      {/* as big as it fits on one line (Kyle 2026-12-08): sized to the bar's width (the card is narrow beside 7 Things on the
          home page, wide on Insight) — "DAILY CHALLENGE" runs ~9.4 of its letters' heights wide; room kept for the clock */}
      <div className="relative px-4 py-2.5 text-center" style={{ background: RED, containerType: 'inline-size' }}>
        <p className="whitespace-nowrap font-bold uppercase leading-none tracking-wide" style={{ fontFamily: HEAD, color: POWDER, fontSize: `clamp(16px, calc((100cqw - ${right ? 130 : 36}px) / 9.6), 56px)` }}>Daily Challenge</p>
        {right && <div className="absolute right-3 top-1/2 -translate-y-1/2">{right}</div>}
      </div>
      {/* the sponsor, above the question (Kyle 2026-12-08) */}
      <div className="px-4 pt-3 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-600">Brought to you in part thanks to</p>
        <a href="http://njwrestlinghistory.info" target="_blank" rel="noopener noreferrer" className="mx-auto mt-1.5 block w-fit" title="NJ Wrestling History (njwrestlinghistory.info)">
          <img src="/sponsors/nj-wrestling-history.png" alt="NJ Wrestling History" width={1328} height={160} className="h-auto w-[260px] max-w-full border-4 sm:w-[320px]" style={{ borderColor: NAVY }} />   {/* navy, twice the question box's 2px (Kyle 2026-12-08) */}
        </a>
      </div>
      <div className="px-4 py-3">{body}</div>
    </section>
  )
  const about = <p className="mb-3 text-[13px] leading-snug text-slate-800">{ABOUT}</p>
  const rec = s?.record && (
    <div className="grid grid-cols-2 border-b bg-white text-center" style={{ borderColor: SKY_LINE }}>
      {([['This week', s.record.week], ['All time', s.record.all]] as const).map(([l, r], k) => (
        <div key={l} className={`px-2 py-1.5 ${k ? 'border-l' : ''}`} style={{ borderColor: SKY_LINE }}>
          <p className="text-lg font-bold tabular-nums text-slate-900">{r.right}–{r.wrong}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{l}</p>
        </div>
      ))}
    </div>
  )
  // where the player ranks — today, this week, all time — only their own rank and how many played (Kyle 2026-12-07)
  const rk = s?.ranks && (s.ranks.day || s.ranks.week || s.ranks.all) && (
    <div className="grid grid-cols-3 border-b bg-white text-center" style={{ borderColor: SKY_LINE }}>
      {([['Today', s.ranks.day], ['This week', s.ranks.week], ['All time', s.ranks.all]] as const).map(([l, r], k) => (
        <div key={l} className={`px-1 py-1.5 ${k ? 'border-l' : ''}`} style={{ borderColor: SKY_LINE }}>
          <p className="text-sm font-bold tabular-nums text-slate-900">{r ? <><span style={{ color: RED }}>#{r.rank}</span> <span className="text-xs font-semibold text-slate-500">of {r.of.toLocaleString()}</span></> : '—'}</p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{l}</p>
        </div>
      ))}
    </div>
  )
  // the question and answer box stands out on top; the records and ranks sit under it (Kyle 2026-12-07: "have the
  // question and answer box standout and then the ranking table underneath")
  const qbox = (c: React.ReactNode) => <div className="mb-3 border-2 bg-white p-4 shadow-md" style={{ borderColor: RED }}>{c}</div>
  // the record and rank tables run the card's full width, joined into one block (Kyle 2026-12-07)
  const stats = (rec || rk) ? <div className="-mx-4 -mb-3 mt-1"><p className="px-4 py-1.5 text-center text-xs font-bold uppercase tracking-widest" style={{ background: NAVY, color: POWDER, fontFamily: HEAD }}>Your record and rank</p>{rec}{rk}</div> : null
  if (!s) return shell(<p className="text-sm text-slate-400">Loading…</p>)
  if (!s.signedIn) return shell(<>
    {about}
    <div className="text-center">
      <p className="mb-2 text-sm font-semibold text-slate-800">You must be signed in to play.</p>
      <Link href="/signup" className={`inline-block ${btn}`} style={{ background: RED }}>Create login</Link>
      <p className="mt-2 text-xs text-slate-500">Already have one? <Link href="/signin" className="font-semibold underline">Sign in</Link></p>
    </div>
  </>)
  if (!s.available) return shell(<>{about}{qbox(<p className="text-sm text-slate-700">No challenge today. Check back tomorrow.</p>)}{stats}</>)

  const opts = s.options ?? []
  const clock = s.status === 'playing' ? <p className={`rounded bg-white px-2 text-sm font-bold tabular-nums ${left < 10000 ? 'text-red-600' : 'text-slate-800'}`}>{Math.ceil(left / 1000)}s</p> : undefined
  return shell(
    <>
      {s.status === 'ready' && (
        <>
          {about}
          {qbox(<>
            <div className="text-center">
              <p className="mb-3 text-sm text-slate-700">You get one try and {s.time_limit_sec} seconds once the question shows.</p>
              <button onClick={() => post({ action: 'start' })} disabled={busy} className={btn} style={{ background: RED }}>Start Daily Challenge</button>
            </div>
          </>)}
          {stats}
        </>
      )}

      {s.status === 'playing' && qbox(
        <>
          <p className="font-semibold text-slate-900 mb-3">{s.question}</p>
          {s.kind === 'rank' ? (
            <>
              <p className="text-xs text-slate-500 mb-2">Tap them in order, first to last.{order.length > 0 && <button onClick={() => setOrder([])} className="ml-2 underline">start over</button>}</p>
              <div className="grid gap-2">
                {opts.map((o, i) => {
                  const n = order.indexOf(i)
                  return <button key={i} disabled={n >= 0 || busy} onClick={() => setOrder([...order, i])} className={`text-left px-3 py-2 border text-sm ${n >= 0 ? 'border-black bg-white' : 'border-slate-300 bg-white hover:border-black'}`}>{n >= 0 && <b className="mr-2">{n + 1}.</b>}{o}</button>
                })}
              </div>
              <button onClick={() => post({ action: 'answer', answer: order })} disabled={order.length !== 4 || busy} className={`mx-auto mt-3 block ${btn}`} style={{ background: RED }}>Submit</button>
            </>
          ) : (
            <>
              {(s.picks ?? 1) > 1 && <p className="text-xs font-semibold text-slate-600 mb-2">Pick {s.picks}.</p>}
              <div className="grid gap-2">
                {opts.map((o, i) => { const on = picked.includes(i); return <button key={i} disabled={busy} onClick={() => setPicked(p => on ? p.filter(x => x !== i) : (s.picks ?? 1) > 1 ? [...p, i].slice(-(s.picks ?? 1)) : [i])} className={`text-left px-3 py-2 border text-sm ${on ? 'border-black bg-white font-semibold' : 'border-slate-300 bg-white hover:border-black'}`}>{o}</button> })}
              </div>
              <button onClick={() => picked.length === (s.picks ?? 1) && post({ action: 'answer', answer: picked })} disabled={picked.length !== (s.picks ?? 1) || busy} className={`mx-auto mt-3 block ${btn}`} style={{ background: RED }}>Submit</button>
            </>
          )}
        </>
      )}

      {s.status === 'done' && (
        <>
          {qbox(<>
          <p className="font-semibold text-slate-900 mb-2">{s.question}</p>
          <p className={`text-sm font-semibold mb-2 ${s.is_correct ? 'text-emerald-700' : 'text-red-600'}`}>
            {s.is_correct ? `Correct! ${((s.elapsed_ms ?? 0) / 1000).toFixed(2)} seconds.` : s.timed_out ? 'Out of time.' : 'Not this time.'}
          </p>
          <p className="text-xs text-slate-500 mb-1">{s.kind === 'rank' ? 'The right order:' : (s.correct?.length ?? 1) > 1 ? 'The answers:' : 'The answer:'}</p>
          <ol className="text-sm list-decimal ml-5">
            {(s.correct ?? []).map(i => <li key={i} className={s.kind === 'choice' ? 'list-none -ml-5 font-semibold' : ''}>{opts[i]}{s.details?.[i] ? <span className="font-normal text-slate-500"> — {s.details[i]}</span> : null}</li>)}
          </ol>
          {/* the other options' details, with the answer (Kyle 2026-12-06: "reveal the total as well") */}
          {s.kind === 'choice' && opts.some((_, i) => !s.correct?.includes(i) && s.details?.[i]) && (
            <ul className="mt-2 text-xs text-slate-500 space-y-0.5">
              {opts.map((o, i) => s.correct?.includes(i) || !s.details?.[i] ? null : <li key={i}>{o} — {s.details[i]}</li>)}
            </ul>
          )}
          </>)}
          {stats}
        </>
      )}
      {s.error && <p className="text-xs text-red-600 mt-2">{s.error}</p>}
    </>, clock)
}
