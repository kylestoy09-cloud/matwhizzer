'use client'
// Live dual scoring on the match card (match card Part 2, Kyle 2026-12-02/03). Everyone: once an admin starts scoring,
// the card shows the live team score and each weight's result, refreshed every 5 seconds. Admins: "Score this dual"
// (or "Take over" when someone else is scoring), then the lineup at each weight (the projected wrestler, any can be
// changed or left open) and each bout scored with the scoring panel; Finalize writes the official dual.
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LiveScoringPanel, type BoutExtra } from './LiveScoringPanel'
import { ScoreModeBar, useScoreUser } from './ScoreTool'
import { type ScoreMode, DEFAULT_SCORE_MODE, COURSE_PATH } from '@/lib/scoreModes'
import { WrestlerSearch } from './WrestlerSearch'
import { DeductionPanel } from '@/components/coach/DeductionPanel'
import { PublicLink } from '@/components/coach/CoachContext'
import type { LiveState } from '@/lib/liveDual'

type ViewState = (Omit<LiveState, 'scorer'> & { live: true; checking?: boolean; scorer: { holding: boolean; email?: string | null; seenAgo?: number | null } }) | { live: false }
const RESULT_LABEL: Record<string, string> = { FALL: 'Fall', TF: 'TF', MD: 'MD', DEC: 'Dec', FORFEIT: 'For.', INJ: 'Inj.', DQ: 'DQ', DFF: 'Dbl For.' }
const fmt = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const detail = (b: { result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null }) =>
  b.result_type === 'FALL' ? fmt(b.fall_time_seconds) : b.winner_score != null ? `${b.winner_score}-${b.loser_score ?? ''}` : ''

/** a coach scoring a card of their own school (coach area → Score, 2026-12-11): the coach routes, with school + program */
export type CoachScoring = { school: number; program: 'M' | 'F'; parent?: boolean }   // parent: a parent scorer (Submit, not Finalize; Kyle 2026-12-11)

/** the card's live state, polled every 5 s (admins and the coach get the scorer's details) */
export function useLive(card: string, admin: boolean, coach?: CoachScoring) {
  const [s, setS] = useState<ViewState | null>(null)
  const url = coach ? `/api/coach/live?school=${coach.school}&program=${coach.program}&card=${card}` : admin ? `/api/admin/live?card=${card}` : `/api/live/${card}`
  const load = useCallback(() => fetch(url, { cache: 'no-store' }).then(r => r.json()).then(d => setS(d.card_id ? { live: true, ...d } : { live: false })).catch(() => {}), [url])
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t) }, [load])
  return { s, reload: load, set: setS }
}

/** the team score after each weight, in the order the dual is wrestled (Kyle 2026-12-08); a weight not scored yet has none */
export function runningScore(bouts: { weight: number; order_index: number; winner: string | null; result_type: string | null; away_points: number; home_points: number }[]) {
  const out = new Map<number, string>()
  let a = 0, h = 0
  for (const b of [...bouts].sort((x, y) => x.order_index - y.order_index)) {
    a += Number(b.away_points) || 0; h += Number(b.home_points) || 0
    if (b.winner || b.result_type === 'DFF') out.set(b.weight, `${a}–${h}`)
  }
  return out
}

/** everyone: the live score and each weight */
export function LiveBouts({ s, awayName, homeName }: { s: Extract<ViewState, { live: true }>; awayName: string; homeName: string }) {
  return (
    <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
      <div className="flex items-center justify-between bg-slate-900 px-4 py-2 text-white">
        <span className="text-xs font-bold truncate max-w-[35%]">{awayName}</span>
        <div className="flex items-center gap-3">
          <span className="text-2xl font-black tabular-nums">{s.away_score}</span>
          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${s.status === 'final' ? 'bg-white text-slate-900' : s.checking ? 'bg-amber-400 text-slate-900' : 'bg-green-600 animate-pulse'}`}>{s.status === 'final' ? 'Final' : s.checking ? 'Final score being checked' : '● Live'}</span>
          <span className="text-2xl font-black tabular-nums">{s.home_score}</span>
        </div>
        <span className="text-xs font-bold truncate max-w-[35%] text-right">{homeName}</span>
      </div>
      <table className="w-full text-xs table-fixed">
        <tbody className="divide-y divide-slate-100">
          {s.bouts.map(b => (
            <tr key={b.weight} className={b.winner ? '' : 'text-slate-400'}>
              <td className={`px-3 py-1.5 text-center ${b.winner === 'a' ? 'font-bold text-slate-900' : ''}`}>{b.away_open ? <span className="italic text-slate-300">open</span> : b.away_name ?? 'TBD'}{b.winner === 'a' && <span className="ml-1 text-[9px] font-bold text-blue-700">{RESULT_LABEL[b.result_type ?? ''] ?? b.result_type} {detail(b)}</span>}</td>
              <td className="w-14 px-2 py-1.5 text-center font-semibold text-slate-400 tabular-nums">{b.weight}<div className="text-[9px] font-normal">{b.away_points || b.home_points ? `${b.away_points}–${b.home_points}` : ''}</div></td>
              <td className={`px-3 py-1.5 text-center ${b.winner === 'b' ? 'font-bold text-slate-900' : ''}`}>{b.home_open ? <span className="italic text-slate-300">open</span> : b.home_name ?? 'TBD'}{b.winner === 'b' && <span className="ml-1 text-[9px] font-bold text-blue-700">{RESULT_LABEL[b.result_type ?? ''] ?? b.result_type} {detail(b)}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}


type Opt = { id: string; first_name: string; last_name: string; weight?: number | null; new?: boolean }

/** admins: start / take over, and the scorer's controls */
export function LiveScorer({ card, gender, s, reload, me, awayId, homeId, awayName, homeName, coach, defaultMode = DEFAULT_SCORE_MODE }: {
  card: string; gender: 'M' | 'F'; s: ViewState | null; reload: () => void; me: string | null
  awayId: number | null; homeId: number | null; awayName: string; homeName: string; coach?: CoachScoring; defaultMode?: ScoreMode
}) {
  const router = useRouter()
  // how bouts are scored (Kyle 2026-12-11): running clock, time estimates, stats only, or the final score only
  const [mode, setMode] = useState<ScoreMode>(defaultMode)
  const scoreUser = useScoreUser()
  // stopping (Kyle 2026-12-11: "when you back out of the live score, ask to save scores or else they will be reset"):
  // the question, and where to go after it (a link clicked while scoring)
  const [stopAsk, setStopAsk] = useState<{ to: string | null } | null>(null)
  const liveApi = coach ? '/api/coach/live' : '/api/admin/live'
  const rosterApi = coach ? '/api/coach/wrestlers-at-weight' : '/api/admin/wrestlers-at-weight'
  const extra = coach ? { school: coach.school, program: coach.program, card } : {}
  const extraQ = coach ? `&school=${coach.school}&program=${coach.program}&card=${card}` : ''
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [opts, setOpts] = useState<Record<string, Opt[]>>({})
  const post = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true); setMsg(null)
    try {
      const r = await fetch(liveApi, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card, gender, ...extra, ...body }) })
      const d = await r.json()
      if (d.error === 'held') { setMsg(`${d.holder ?? 'Someone else'} is scoring this dual right now.`); return d }
      if (d.error) setMsg(d.error)
      reload(); return d
    } finally { setBusy(false) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, gender, reload, liveApi])
  const live = s && s.live ? s : null
  const mine = !!live && live.status === 'live' && !!me && live.scorer.email === me
  // the scorer is still here: every 30 s (a scorer not seen for 2 minutes can be taken over without asking)
  useEffect(() => { if (!mine) return; const t = setInterval(() => post({ action: 'heartbeat' }), 30000); return () => clearInterval(t) }, [mine, post])
  // while scoring: a link on the page asks save or reset first; closing the tab or reloading gets the browser's own warning
  useEffect(() => {
    if (!mine) return
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a')
      if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || !a.href || a.href.startsWith('javascript')) return
      const to = new URL(a.href, location.href)
      if (to.origin !== location.origin || (to.pathname === location.pathname && to.hash)) return
      e.preventDefault(); e.stopPropagation()
      setStopAsk({ to: to.pathname + to.search })
    }
    const onLeave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onLeave)
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('beforeunload', onLeave) }
  }, [mine])
  const stop = async (how: 'save' | 'reset') => {
    const to = stopAsk?.to ?? null
    const d = await post({ action: 'stop', how })
    if (d?.error) return
    setStopAsk(null); setOpen(null)
    if (to) router.push(to)
  }
  // each weight's choices: the school's wrestlers at that weight
  const loadOpts = (weight: number) => {
    for (const [side, sid] of [['a', awayId], ['b', homeId]] as const) {
      const k = `${side}${weight}`
      if (!sid || opts[k]) continue
      fetch(`${rosterApi}?school_id=${sid}&weight_class=${weight}&gender=${gender}${extraQ}`).then(r => r.json()).then(d => setOpts(o => ({ ...o, [k]: d.wrestlers ?? [] }))).catch(() => {})
    }
  }
  // a pick: a profile, open, or a Track roster kid with no profile yet ("r:<line>") — that one gets a profile first
  // New Wrestler (Kyle 2026-12-15): someone not on the list. The name is asked for (it can be left blank); no profile
  // is made: Mat Whizzer adds the wrestler off the official results
  const [newAsk, setNewAsk] = useState<{ weight: number; side: 'a' | 'b'; name: string } | null>(null)
  const addNew = () => { if (!newAsk) return; post({ action: 'lineup', weight: newAsk.weight, side: newAsk.side, wrestler_id: null, new_name: newAsk.name }); setNewAsk(null) }
  const pickWrestler = async (weight: number, side: 'a' | 'b', v: string) => {
    if (v === 'new') { setNewAsk({ weight, side, name: '' }); return }
    let id: string | null = v === 'open' || !v ? null : v
    if (id?.startsWith('r:')) {
      setBusy(true)
      const r = await fetch(rosterApi, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, line: id, ...extra }) }).then(x => x.json()).catch(e => ({ error: String(e) }))
      setBusy(false)
      if (!r.id) { setMsg(r.error ?? 'Could not add that wrestler'); return }
      id = r.id as string
      setOpts({})   // the lists reload with the new profile in place of the roster line
    }
    post({ action: 'lineup', weight, side, wrestler_id: id })
  }
  if (!s) return null
  if (live?.status === 'final') return <p className="text-xs text-emerald-700">Final — the official result is saved{live.dual_meet_id ? <> ({coach ? <PublicLink className="underline" href={`/meets/${live.dual_meet_id}`}>open it</PublicLink> : <a className="underline" href={`/meets/${live.dual_meet_id}`}>open it</a>})</> : null}.</p>
  // a parent's submitted dual waits for Mat Whizzer (Kyle 2026-12-11: "we will verify all parent input duals")
  if (live?.submitted_at) return <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900"><b>Submitted</b>{live.hidden ? '' : ` (${live.away_score}–${live.home_score})`}: Mat Whizzer checks a parent&apos;s dual before it&apos;s the official result.</p>
  // the How to score course, once, before a school or parent scorer may score (off until COURSE_REQUIRED)
  if (!mine && scoreUser?.mustTakeCourse) return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm">
      <p className="font-semibold text-amber-900">Before your first match: Whizzer Scoring 101</p>
      <p className="mt-0.5 text-xs text-slate-600">It takes a few minutes and shows every way to score. You only do it once.</p>
      <a href={`${COURSE_PATH}?back=${encodeURIComponent(typeof location === 'undefined' ? '' : location.pathname)}`} className="mt-2 inline-block bg-slate-900 px-3 py-1 text-xs font-semibold text-white">Start the course</a>
    </div>
  )
  if (!mine) {
    const held = live?.scorer.holding
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs">
        <span className="font-semibold text-amber-900">{coach ? 'Live scoring' : 'Admin · live scoring'}</span>
        {held ? <span>{live!.scorer.email ?? (coach ? 'Someone else' : 'Another admin')} is scoring{live!.scorer.seenAgo != null ? ` (seen ${Math.round(live!.scorer.seenAgo / 1000)}s ago)` : ''}.</span> : <span className="text-slate-600">{live ? 'Nobody is scoring right now.' : 'Not started.'}</span>}
        {/* a coach waits for whoever is scoring (2 minutes unseen frees it); an admin can take over */}
        {held && coach ? <span className="ml-auto text-slate-500">You can score once they stop (2 minutes).</span>
          : <button disabled={busy} onClick={() => post({ action: 'claim', takeover: !!held })} className="ml-auto bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40">{held ? 'Take over' : live ? 'Resume scoring' : 'Score this dual'}</button>}
        {msg && <span className="w-full text-red-700">{msg}</span>}
      </div>
    )
  }
  const unscored = live!.bouts.filter(b => !b.winner && b.result_type !== 'DFF').length
  const run = runningScore(live!.bouts)
  const result = (weight: number, winner: 'a' | 'b' | null, result_type?: string, extra?: BoutExtra) =>
    post({ action: 'bout', weight, winner, result_type, winner_score: extra?.winnerScore ?? null, loser_score: extra?.loserScore ?? null, fall_time_seconds: extra?.fallTimeSeconds ?? null,
      actions: extra?.actions ?? null, scoring_mode: extra?.mode ?? null }).then(() => setOpen(null))
  return (
    <div className="rounded-lg border border-green-600 bg-white text-xs">
      <div className="flex flex-wrap items-center gap-2 border-b border-green-200 bg-green-50 px-3 py-2">
        <span className="font-semibold text-green-900">{live!.hidden ? '● You’re scoring this dual. It isn’t live: it’s not on the schedule, so Mat Whizzer checks it first' : '● You’re scoring this dual — it’s live for everyone'}</span>
        {/* the weight the dual starts at (Kyle 2026-12-08): the card reorders from it, wrapping round */}
        <label className="flex items-center gap-1 text-slate-600">Start at
          <select disabled={busy} value={live!.bouts[0]?.weight ?? ''} onChange={e => post({ action: 'start', weight: Number(e.target.value) })} className="border border-slate-300 bg-white px-1 py-0.5 text-[11px]">
            {[...live!.bouts].map(b => b.weight).sort((x, y) => x - y).map(w => <option key={w} value={w}>{w}</option>)}
          </select>
        </label>
        <span className="text-slate-600">{unscored ? `${unscored} weight${unscored === 1 ? '' : 's'} to go` : 'every weight scored'}</span>
        <button disabled={busy} onClick={() => setStopAsk({ to: null })} className="ml-auto border border-slate-400 bg-white px-3 py-1 font-semibold text-slate-700">Stop scoring</button>
        <button disabled={busy || unscored > 0} onClick={() => { if (window.confirm(coach?.parent ? `Submit ${awayName} ${live!.away_score} – ${live!.home_score} ${homeName}? Mat Whizzer checks it, then it's the official result.` : `Finalize ${awayName} ${live!.away_score} – ${live!.home_score} ${homeName}? This saves the official result.`)) post({ action: 'finalize' }) }}
          className="bg-emerald-700 px-3 py-1 font-semibold text-white disabled:opacity-40">{coach?.parent ? 'Submit' : 'Finalize'}</button>
      </div>
      {stopAsk && (
        <div className="border-b border-amber-300 bg-amber-50 px-3 py-3 text-sm">
          <p className="font-semibold text-amber-900">Save the scores before you go?</p>
          <p className="mt-0.5 text-xs text-slate-600">Save keeps every weight scored so far ({live!.away_score}–{live!.home_score}); you or another scorer can pick it up later. Reset clears this dual back to not started.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => stop('save')} className="bg-emerald-700 px-3 py-1 font-semibold text-white disabled:opacity-40">Save scores</button>
            <button disabled={busy} onClick={() => { if (window.confirm('Reset this dual? Every weight scored so far is cleared.')) stop('reset') }} className="border border-red-500 bg-white px-3 py-1 font-semibold text-red-600 disabled:opacity-40">Reset scores</button>
            <button disabled={busy} onClick={() => setStopAsk(null)} className="px-3 py-1 text-slate-600 underline">Keep scoring</button>
          </div>
        </div>
      )}
      <ScoreModeBar mode={mode} onMode={setMode} user={scoreUser} />
      {msg && <p className="px-3 py-1 text-red-700">{msg}</p>}
      {/* team point deductions (Kyle 2026-12-11): counted in the team score, saved with the dual at finalize */}
      <div className="border-b border-slate-200 px-3 py-2">
        <DeductionPanel busy={busy} names={{ a: awayName, b: homeName }} weights={[...live!.bouts].map(b => b.weight).sort((x, y) => x - y)} deductions={live!.deductions ?? []}
          wrestlerAt={(side, w) => { const b = live!.bouts.find(x => x.weight === w); return { id: (side === 'a' ? b?.away_wrestler_id : b?.home_wrestler_id) ?? null, name: (side === 'a' ? b?.away_name : b?.home_name) ?? null } }}
          onAdd={async d => { const r = await post({ action: 'deduct', ...d }); return !r?.error }}
          onRemove={id => post({ action: 'undeduct', id })} />
      </div>
      <table className="w-full table-fixed">
        <tbody className="divide-y divide-slate-100">
          {live!.bouts.map(b => {
            const pick = (side: 'a' | 'b') => {
              const isNew = side === 'a' ? b.away_new : b.home_new
              const cur = side === 'a' ? (b.away_open ? 'open' : b.away_wrestler_id ?? (isNew ? 'new' : '')) : (b.home_open ? 'open' : b.home_wrestler_id ?? (isNew ? 'new' : ''))
              const curName = side === 'a' ? b.away_name : b.home_name
              const list = opts[`${side}${b.weight}`] ?? []
              return (
                <WrestlerSearch disabled={busy || !!b.winner} onOpen={() => loadOpts(b.weight)} align={side === 'b' ? 'right' : 'left'}
                  current={cur === 'open' ? 'Open (forfeit)' : cur === 'new' ? `${curName ?? 'New Wrestler'}${curName && curName !== 'New Wrestler' ? ' (new)' : ''}` : cur ? (curName ?? 'wrestler') : '— pick —'}
                  options={list.filter(w => w.id !== cur).map(w => ({ value: w.id, label: `${w.first_name} ${w.last_name}`, hint: `${w.weight ?? ''}${w.new ? ' · new' : ''}`.trim() || undefined }))}
                  extras={[{ value: 'new', label: '＋ New Wrestler (not on this list)' }, { value: 'open', label: 'Open (no one — forfeit)' }]}
                  onPick={v => pickWrestler(b.weight, side, v)} />
              )
            }
            return [
              <tr key={b.weight} className={b.winner || b.result_type === 'DFF' ? 'bg-slate-50' : ''}>
                <td className="px-2 py-1">{pick('a')}</td>
                <td className="w-24 px-1 py-1 text-center">
                  <div className="font-semibold tabular-nums">{b.weight}</div>
                  {b.winner || b.result_type === 'DFF'
                    ? <><div className="text-[10px]">{b.winner === 'a' ? '◀ ' : ''}{RESULT_LABEL[b.result_type ?? ''] ?? b.result_type} {detail(b)}{b.winner === 'b' ? ' ▶' : ''} <button disabled={busy} onClick={() => result(b.weight, null)} className="ml-1 text-slate-400 underline">undo</button></div>
                    {run.get(b.weight) && <div className="text-[10px] font-bold tabular-nums text-slate-700" title="Team score after this weight">{run.get(b.weight)}</div>}</>
                    : b.away_open && b.home_open ? <button disabled={busy} onClick={() => result(b.weight, null, 'DFF')} className="text-[10px] underline">double forfeit</button>
                    : b.away_open ? <button disabled={busy} onClick={() => result(b.weight, 'b', 'FORFEIT')} className="text-[10px] underline">forfeit ▶</button>
                    : b.home_open ? <button disabled={busy} onClick={() => result(b.weight, 'a', 'FORFEIT')} className="text-[10px] underline">◀ forfeit</button>
                    : <button disabled={busy} onClick={() => setOpen(o => (o === b.weight ? null : b.weight))} className="bg-black px-2 py-0.5 text-[10px] font-bold text-amber-300">{open === b.weight ? 'close' : 'Score'}</button>}
                </td>
                <td className="px-2 py-1">{pick('b')}</td>
              </tr>,
              newAsk?.weight === b.weight ? (
                <tr key={`${b.weight}-new`}><td colSpan={3} className="bg-amber-50 px-3 py-2">
                  <p className="font-semibold text-amber-900">New Wrestler at {b.weight} for {newAsk.side === 'a' ? awayName : homeName}</p>
                  <p className="text-slate-600">Type the name if you have it, or leave it as New Wrestler. Mat Whizzer adds the wrestler from the official results.</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <input autoFocus value={newAsk.name} onChange={e => setNewAsk({ ...newAsk, name: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') addNew() }} maxLength={60} placeholder="First and last name (optional)" aria-label="New wrestler's name" className="min-w-0 flex-1 border border-slate-300 bg-white px-2 py-1 text-sm" />
                    <button disabled={busy} onClick={addNew} className="bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40">{newAsk.name.trim() ? 'Add' : 'Add as New Wrestler'}</button>
                    <button onClick={() => setNewAsk(null)} className="text-slate-600 underline">Cancel</button>
                  </div>
                </td></tr>
              ) : null,
              open === b.weight ? (
                <tr key={`${b.weight}-panel`}><td colSpan={3} className="bg-zinc-900 p-2">
                  <LiveScoringPanel key={`${card}-${b.weight}`} matchId={`${card}-${b.weight}`} weightClass={String(b.weight)} mode={mode}
                    sideA={{ name: b.away_name, school: awayName, logo: null }} sideB={{ name: b.home_name, school: homeName, logo: null }}
                    onComplete={(w, rt, extra) => result(b.weight, w, rt === 'FALL' || rt === 'TF' || rt === 'MD' || rt === 'DEC' ? rt : 'DEC', extra)} />
                  <div className="mt-1 flex gap-2 text-[10px] text-zinc-300">
                    <span>Other result:</span>
                    {(['INJ', 'DQ'] as const).map(rt => <span key={rt}><button onClick={() => result(b.weight, 'a', rt)} className="underline">◀ {RESULT_LABEL[rt]}</button> <button onClick={() => result(b.weight, 'b', rt)} className="underline">{RESULT_LABEL[rt]} ▶</button></span>)}
                  </div>
                </td></tr>
              ) : null,
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}
