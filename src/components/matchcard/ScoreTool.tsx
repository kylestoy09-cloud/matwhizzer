'use client'
// THE score tool (Kyle 2026-12-14: "there will always be one version of the score tool and we should build and modify
// it there"). Every page that scores a bout gets it from here, so a change shows up everywhere at once:
//   · ScoreModeBar: the four ways to score, the "How to score" link and the Help button
//   · ScoreTool:    the bar + the scoring pad, for one bout on its own (the match card's Scorecard tab)
//   · LiveScorer (LiveDual.tsx): a whole dual; it uses the same bar and the same pad
// The pad itself (LiveScoringPanel) is never put on a page directly: scripts/check-one-score-tool.mjs fails the build.
import { useEffect, useState } from 'react'
import { LiveScoringPanel, type BoutExtra } from './LiveScoringPanel'
import { type ScoreMode, SCORE_MODE_INFO, DEFAULT_SCORE_MODE, asScoreMode, COURSE_LIVE, COURSE_PATH } from '@/lib/scoreModes'

type Side = { name: string | null; school: string; logo: string | null; school_id?: number | null; bg_color?: string | null; logo_direction?: string | null }
const KEY = 'mw-score-mode'

/** who is using the tool: signed in (may send Help), and whether the course still has to be taken */
export type ScoreUser = { signedIn: boolean; courseDone: boolean; mustTakeCourse: boolean }
export function useScoreUser(): ScoreUser | null {
  const [u, setU] = useState<ScoreUser | null>(null)
  useEffect(() => { fetch('/api/score-course', { cache: 'no-store' }).then(r => r.json()).then(d => setU({ signedIn: !!d.signedIn, courseDone: !!d.done, mustTakeCourse: !!d.mustTake })).catch(() => setU({ signedIn: false, courseDone: false, mustTakeCourse: false })) }, [])
  return u
}

/** the row above the pad: Score bouts with [4 modes] · How to score · Help */
export function ScoreModeBar({ mode, onMode, dark, user, noHelp }: { mode: ScoreMode; onMode: (m: ScoreMode) => void; dark?: boolean; user?: ScoreUser | null; noHelp?: boolean }) {
  const [helpOpen, setHelpOpen] = useState(false)
  const [text, setText] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (text.trim().length < 5) return
    setBusy(true)
    const r = await fetch('/api/score-help', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, page: location.pathname, mode }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t send it' }))
    setBusy(false)
    if (r.error) { setSent(r.error); return }
    setText(''); setHelpOpen(false); setSent('Sent. Mat Whizzer will see it.')
  }
  const on = dark ? 'bg-amber-400 font-semibold text-black' : 'bg-slate-900 font-semibold text-white'
  const off = dark ? 'border border-zinc-600 text-zinc-200' : 'border border-slate-300 text-slate-700'
  const link = dark ? 'text-amber-300 underline' : 'text-blue-700 underline'
  return (
    <div data-score-bar className={`px-3 py-1.5 text-[11px] ${dark ? 'bg-zinc-900 text-zinc-300' : 'border-b border-slate-200'}`}>
      {/* Kyle 2026-12-14: "Score bouts with" on top, then the four ways across one row under it, all four on the same row */}
      <div className="flex items-center gap-3">
        <span className={`font-semibold ${dark ? 'text-zinc-300' : 'text-slate-600'}`}>Score bouts with:</span>
        <span className="ml-auto flex items-center gap-3">
          {COURSE_LIVE && <a href={COURSE_PATH} target="_blank" rel="noreferrer" className={link}>Whizzer Scoring 101</a>}
          {!noHelp && user?.signedIn && <button onClick={() => { setHelpOpen(o => !o); setSent(null) }} className={link}>Help</button>}
        </span>
      </div>
      <div className="mt-1 grid grid-cols-4 gap-1">
        {SCORE_MODE_INFO.map(([m, l]) => <button key={m} onClick={() => onMode(m)} className={`px-1 py-1 text-center leading-tight ${mode === m ? on : off}`}>{l}</button>)}
      </div>
      {helpOpen && (
        <div className="mt-2 space-y-1">
          <p className={dark ? 'text-zinc-300' : 'text-slate-600'}>Tell us what went wrong or what you couldn’t do. It goes straight to Mat Whizzer.</p>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={2000} className="w-full border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900" placeholder="What happened?" />
          <div className="flex gap-2">
            <button disabled={busy || text.trim().length < 5} onClick={send} className="bg-emerald-700 px-3 py-1 font-semibold text-white disabled:opacity-40">Send</button>
            <button onClick={() => setHelpOpen(false)} className="px-2 py-1 underline">Cancel</button>
          </div>
        </div>
      )}
      {sent && <p className={`mt-1 ${dark ? 'text-emerald-300' : 'text-emerald-700'}`}>{sent}</p>}
    </div>
  )
}

/** one bout, scored on its own: the bar and the pad. The mode picked is remembered on this device. */
export function ScoreTool({ matchId, weightClass, sideA, sideB, onComplete, defaultMode }: {
  matchId: string; weightClass?: string; sideA?: Side; sideB?: Side
  onComplete?: (winner: 'a' | 'b', resultType: string, extra?: BoutExtra) => void
  defaultMode?: ScoreMode
}) {
  const [mode, setMode] = useState<ScoreMode>(defaultMode ?? DEFAULT_SCORE_MODE)
  const user = useScoreUser()
  useEffect(() => { if (!defaultMode) { const m = localStorage.getItem(KEY); if (m) setMode(asScoreMode(m)) } }, [defaultMode])
  const pick = (m: ScoreMode) => { setMode(m); try { localStorage.setItem(KEY, m) } catch { /* private mode */ } }
  return (
    <div>
      <ScoreModeBar mode={mode} onMode={pick} dark user={user} />
      {/* a new mode keeps the bout (Kyle 2026-12-14): every score stays, only how the next ones are entered changes */}
      <LiveScoringPanel key={matchId} matchId={matchId} weightClass={weightClass} sideA={sideA} sideB={sideB} onComplete={onComplete} mode={mode} />
    </div>
  )
}
