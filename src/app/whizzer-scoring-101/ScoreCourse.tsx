'use client'
// How to score: the course (Kyle 2026-12-14: "the mouse walks through the steps ... show the 4 different options, show
// how to score a match by actually scoring it ... then have them score a fake match - they will have to sit through
// this entire mini course once before being allowed to score").
//
// It works THE score tool itself (ScoreModeBar + the pad), not a copy: a pointer clicks the real buttons, found by
// their words. So a change to the tool shows here too, and a renamed button stops a lesson with a plain "couldn't
// find" line: after changing the tool, play each lesson once (scripts/check-one-score-tool.mjs lists the words used).
//
// Lessons: 1 the four ways · 2 running clock to a decision · 3 time estimates to a pin · 4 stats only to a tech fall ·
// 5 final score only · 6 your turn (score a practice bout). Finishing all six marks the account (api/score-course).
import { useCallback, useEffect, useRef, useState } from 'react'
import { JOIN_FLAG } from '@/components/site/LiveScoringJoin'
import { LiveScoringPanel, type BoutExtra } from '@/components/matchcard/LiveScoringPanel'
import { ScoreModeBar } from '@/components/matchcard/ScoreTool'
import type { ScoreMode } from '@/lib/scoreModes'

const A = { name: 'Alex Carter', school: 'Away High', logo: null, bg_color: '#1d4ed8' }
const B = { name: 'Ben Rivera', school: 'Home High', logo: null, bg_color: '#b91c1c' }
const RESULT: Record<string, string> = { DEC: 'a decision', MD: 'a major decision', TF: 'a tech fall', FALL: 'a fall' }

// one step of a lesson: say a line, click a button (by its words; side = that wrestler's half of the pad), or wait
type Step =
  | { say: string; hold?: number }
  | { click: string; side?: 'a' | 'b'; nth?: number; say?: string; hold?: number; wait?: boolean }   // wait: until the button shows (the clock running out)
  | { firstAttack: 'a' | 'b'; say?: string; hold?: number }
type Lesson = { key: string; title: string; mode: ScoreMode; intro: string; steps: Step[] }

const LESSONS: Lesson[] = [
  { key: 'ways', title: 'Four ways to score', mode: 'clock', intro: 'There are four ways to score a bout. Pick the one that fits how much you can keep up with. You can switch any time before a bout starts.', steps: [
    { click: 'Running clock', say: 'Running clock: you run the match clock. Every score is stamped with the time on it. The most complete stats.', hold: 4200 },
    { click: 'Time estimates', say: 'Time estimates: no clock to run. Tap the score, then pick about when it happened.', hold: 4200 },
    { click: 'Stats only', say: 'Stats only: just tap the moves. Takedowns, escapes, back points. No times.', hold: 3800 },
    { click: 'Final score only', say: 'Final score only: who won, how, and the score. The fastest way to get a result up.', hold: 3800 },
    { click: 'Running clock', say: 'Next: a full bout on the running clock.', hold: 2200 },
  ] },
  { key: 'clock', title: 'Running clock', mode: 'clock', intro: 'A full bout on the running clock, ending in a decision. The clock here runs fast so you don’t wait.', steps: [
    { click: 'Start', say: 'Start the clock when the referee blows the whistle.', hold: 1200 },
    { firstAttack: 'a', say: 'First attack: tap it the first time a wrestler shoots. It stamps the time. One per wrestler, each bout.', hold: 1800 },
    { click: '+3', side: 'a', say: 'Carter finishes. +3 from neutral is a takedown. He’s on top now, so his buttons change.', hold: 1800 },
    { click: '+2', side: 'a', say: 'On top, +2, +3 and +4 are back points.', hold: 1500 },
    { click: '+1', side: 'b', say: 'Rivera gets out. +1 asks what it was...' , hold: 900 },
    { click: 'Escape', side: 'b', say: '...an escape. Both are back to neutral.', hold: 1200 },
    { click: 'Rivera', wait: true, say: 'The period ran out. Period 2 starts with the coin flip: tap who won it.', hold: 1500 },
    { click: 'Bottom', say: 'Then his choice: top, bottom, neutral, or defer to period 3.', hold: 1500 },
    { click: 'Start', say: 'Start the clock again.', hold: 900 },
    { click: '+1', side: 'b', hold: 700 },
    { click: 'Escape', side: 'b', say: 'Rivera escapes.', hold: 1000 },
    { firstAttack: 'b', say: 'Rivera’s first attack of the bout.', hold: 1000 },
    { click: '+3', side: 'b', say: 'And his takedown. 5–5.', hold: 1200 },
    { click: 'neutral', wait: true, say: 'Period 3: Carter has the choice this time. He takes neutral.', hold: 1500 },
    { click: 'Start', hold: 900 },
    { click: '+3', side: 'a', say: 'Carter’s takedown: 8–5.', hold: 1200 },
    { click: 'Mark as Final', wait: true, say: 'Time is up. The tool works out the result, a decision. Mark as Final saves it.', hold: 2500 },
  ] },
  { key: 'estimate', title: 'Time estimates', mode: 'estimate', intro: 'The same bout without running a clock, ending in a pin. Each score asks about when it happened.', steps: [
    { firstAttack: 'a', say: 'First attack: tap it...', hold: 900 },
    { click: '0:00–0:30', side: 'a', say: '...then pick the time frame it came in.', hold: 1500 },
    { click: '+3', side: 'a', say: 'A takedown...', hold: 900 },
    { click: '0:30–1:00', side: 'a', say: '...and when.', hold: 1300 },
    { click: '+3', side: 'a', say: 'Back points, the same way.', hold: 900 },
    { click: '1:01–1:30', side: 'a', hold: 1200 },
    { click: 'Period 2', say: 'No clock, so you change the period yourself.', hold: 1500 },
    { click: 'Carter', say: 'The coin flip...', hold: 1100 },
    { click: 'Top', say: '...and the choice.', hold: 1300 },
    { click: 'PIN', side: 'a', say: 'Carter is on top. PIN is lit for the wrestler on top.', hold: 1500 },
    { click: '▲', side: 'a', nth: 0, say: 'Set the time of the fall in the period.', hold: 1100 },
    { click: 'Confirm Pin', side: 'a', say: 'Confirm it.', hold: 1300 },
    { click: 'Mark as Final', wait: true, say: 'A fall ends the bout. Mark as Final saves it.', hold: 2500 },
  ] },
  { key: 'stats', title: 'Stats only', mode: 'stats', intro: 'Just the moves, no times. This one ends in a tech fall.', steps: [
    { click: '+3', side: 'a', say: 'Takedown. Nothing else to answer.', hold: 1200 },
    { click: '+4', side: 'a', say: 'Four back points.', hold: 1100 },
    { click: '+4', side: 'a', hold: 1000 },
    { click: '+4', side: 'a', say: 'That’s 15–0. A 15-point lead ends the bout as a tech fall on its own.', hold: 2200 },
    { click: 'Mark as Final', wait: true, say: 'Mark as Final saves it.', hold: 2500 },
  ] },
  { key: 'final', title: 'Final score only', mode: 'final', intro: 'Only the result. Use it when you can’t follow the bout.', steps: [
    { click: 'Decision', say: 'Pick how it ended.', hold: 1300 },
    { click: '7', say: 'The away wrestler’s score...', hold: 800 },
    { click: '✓', hold: 1000 },
    { click: '4', say: '...then the home wrestler’s.', hold: 800 },
    { click: '✓', hold: 1000 },
    { click: 'Confirm →', say: 'Check it and confirm.', hold: 2500 },
  ] },
]
const PRACTICE = LESSONS.length

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

// preview: run inside the Aesthetic Tool's click-through (nothing saved; Accept calls onAccept instead of going home)
export function ScoreCourse({ preview }: { preview?: { onAccept: () => void } } = {}) {
  const [at, setAt] = useState(0)                       // lesson shown (PRACTICE = your turn)
  const [seen, setSeen] = useState<Set<number>>(new Set())
  const [mode, setMode] = useState<ScoreMode>('clock')
  const [boutKey, setBoutKey] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [say, setSay] = useState<string | null>(null)
  const [stuck, setStuck] = useState<string | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number; down: boolean } | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [practiced, setPracticed] = useState(false)
  const [saved, setSaved] = useState(false)
  const [back, setBack] = useState<string | null>(null)
  const [fast, setFast] = useState(false)               // running a period out: the clock flies
  const stage = useRef<HTMLDivElement>(null)
  const run = useRef(0)

  useEffect(() => { const b = new URLSearchParams(location.search).get('back'); if (b && b.startsWith('/') && !b.startsWith('//')) setBack(b) }, [])
  useEffect(() => { if (preview) return; fetch('/api/score-course', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.done) { setSeen(new Set(LESSONS.map((_, i) => i))); setPracticed(true); setSaved(true) } }).catch(() => {}) }, [preview])

  const find = useCallback((st: Step): HTMLButtonElement | null => {
    const root = stage.current
    if (!root) return null
    if ('firstAttack' in st) return root.querySelector<HTMLButtonElement>(`[data-first-attack="${st.firstAttack}"]:not(:disabled)`)
    if (!('click' in st)) return null
    const scope = st.side ? root.querySelector(`[data-side="${st.side}"]`) : root
    const hits = [...(scope?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])].filter(b => norm(b.textContent) === norm(st.click))
    return hits[st.nth ?? 0] ?? null
  }, [])

  const open = useCallback((i: number) => {
    run.current++
    setPlaying(false); setCursor(null); setStuck(null); setResult(null); setFast(false)
    setAt(i)
    setMode(i < PRACTICE ? LESSONS[i].mode : 'estimate')
    setSay(i < PRACTICE ? LESSONS[i].intro : null)
    setBoutKey(k => k + 1)
  }, [])

  const play = useCallback(async () => {
    const lesson = LESSONS[at]
    if (!lesson) return
    const id = ++run.current
    setMode(lesson.mode); setBoutKey(k => k + 1); setResult(null); setStuck(null); setSay(lesson.intro); setPlaying(true)
    await wait(2600)
    for (const st of lesson.steps) {
      if (run.current !== id) return
      if (!('click' in st) && !('firstAttack' in st)) { setSay(st.say); await wait(st.hold ?? 2500); continue }
      // the button: there now, or (wait) once the clock gets to it
      let el = find(st)
      const waits = 'wait' in st && !!st.wait
      if (!el && waits) { setFast(true); setCursor(null) }
      for (let n = 0; !el && n < (waits ? 300 : 20); n++) { await wait(100); if (run.current !== id) return; el = find(st) }
      setFast(false)
      if (!el) { setStuck(`This lesson couldn’t find “${'click' in st ? st.click : 'First attack'}”. Use Help on the score tool to tell us.`); setPlaying(false); setCursor(null); return }
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      await wait(120)
      const s = stage.current!.getBoundingClientRect(), r = el.getBoundingClientRect()
      if (st.say) setSay(st.say)
      setCursor({ x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2, down: false })
      await wait(700)
      if (run.current !== id) return
      setCursor(c => c && { ...c, down: true })
      // the pad redraws its buttons as the clock ticks: click the one on the page now, not the one pointed at
      const now = find(st)
      if (!now) { setStuck(`This lesson couldn’t press “${'click' in st ? st.click : 'First attack'}”. Use Help on the score tool to tell us.`); setPlaying(false); setCursor(null); return }
      now.click()
      await wait(180)
      setCursor(c => c && { ...c, down: false })
      await wait(st.hold ?? 1200)
    }
    if (run.current !== id) return
    setCursor(null); setPlaying(false)
    setSeen(prev => new Set(prev).add(at))
  }, [at, find])

  // every lesson watched and the practice bout scored: the account is marked
  // every lesson watched and the practice bout scored: the graduate pop-up; Accept scoring access marks the account
  const allSeen = seen.size >= LESSONS.length
  const [accepting, setAccepting] = useState(false)
  const [grad, setGrad] = useState(false)
  useEffect(() => { if (allSeen && practiced && !saved) setGrad(true) }, [allSeen, practiced, saved])
  const accept = async () => {
    // the Aesthetic Tool's click-through: nothing is saved, and it goes on to the next screen there
    if (preview) { setSaved(true); setGrad(false); preview.onAccept(); return }
    setAccepting(true)
    await fetch('/api/score-course', { method: 'POST' }).catch(() => {})
    setSaved(true)
    // the header plays Live Scoring joining the menu on the next page (src/components/site/LiveScoringJoin.tsx)
    try { sessionStorage.setItem(JOIN_FLAG, '1') } catch { /* private mode */ }
    location.href = back ?? '/'
  }

  const done = (w: 'a' | 'b', rt: string, x?: BoutExtra) => {
    const who = w === 'a' ? A.name : B.name
    setResult(`${who} wins by ${RESULT[rt] ?? rt}${x?.winnerScore != null ? `, ${x.winnerScore}–${x.loserScore ?? 0}` : ''}${x?.fallTimeSeconds ? ` at ${Math.floor(x.fallTimeSeconds / 60)}:${String(x.fallTimeSeconds % 60).padStart(2, '0')}` : ''}. In a real dual this is saved to the weight and the team score.`)
    if (at === PRACTICE) setPracticed(true)
  }

  const lesson = LESSONS[at]
  const isPractice = at === PRACTICE
  return (
    <div className="mx-auto max-w-5xl px-3 py-5">
      <h1 className="text-2xl font-bold">Whizzer Scoring 101</h1>
      {preview && !saved && <button onClick={() => { setSeen(new Set(LESSONS.map((_, i) => i))); setPracticed(true) }} className="mt-1 border border-amber-500 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">Preview only: skip to the end (a real parent has to finish every lesson and the practice bout)</button>}
      <p className="mt-1 text-sm text-slate-600">How to score a match on Mat Whizzer: five short lessons on the real score tool, then you score a practice bout. You do this once before your first match.</p>
      {grad && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
            <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-amber-300">Whizzer Scoring 101</div>
            <div className="px-5 py-5 text-center">
              <div className="text-4xl">🎓</div>
              <h2 className="mt-2 text-xl font-bold text-slate-900">Congrats, scoring grad!</h2>
              <p className="mt-2 text-sm text-slate-700">You finished every lesson and scored your practice bout. Accept scoring access and Live Scoring opens on your account.</p>
              <button disabled={accepting} onClick={accept} className="mt-4 bg-emerald-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{accepting ? 'One moment…' : 'Accept scoring access'}</button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-[240px_1fr]">
        {/* the lessons */}
        <ol className="space-y-1 text-sm">
          {LESSONS.map((l, i) => (
            <li key={l.key}>
              <button onClick={() => open(i)} className={`flex w-full items-center gap-2 border px-3 py-2 text-left ${at === i ? 'border-slate-900 bg-white font-semibold' : 'border-slate-200 bg-white/60'}`}>
                <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold ${seen.has(i) ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>{seen.has(i) ? '✓' : i + 1}</span>
                {l.title}
              </button>
            </li>
          ))}
          <li>
            <button disabled={!allSeen} onClick={() => open(PRACTICE)} className={`flex w-full items-center gap-2 border px-3 py-2 text-left disabled:opacity-50 ${isPractice ? 'border-slate-900 bg-white font-semibold' : 'border-slate-200 bg-white/60'}`}>
              <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold ${practiced ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>{practiced ? '✓' : LESSONS.length + 1}</span>
              Your turn{!allSeen && <span className="ml-auto text-[11px] font-normal text-slate-500">after the lessons</span>}
            </button>
          </li>
          {allSeen && practiced && (
            <li className="border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-900">
              <b>You’re a scoring grad.</b>
              {!saved ? <button onClick={() => setGrad(true)} className="mt-1 block font-semibold underline">Accept scoring access →</button>
                : back ? <a href={back} className="mt-1 block font-semibold underline">Go to your match →</a> : <span className="mt-1 block text-xs">You can come back here any time from the Whizzer Scoring 101 link on the tool.</span>}
            </li>
          )}
        </ol>

        {/* the tool */}
        <div>
          <div className="mb-2 flex min-h-[76px] flex-wrap items-center gap-3 border border-slate-200 bg-white px-3 py-2">
            <p className="min-w-0 flex-1 text-sm">{stuck ? <span className="text-red-700">{stuck}</span> : isPractice
              ? (result ?? 'Your turn. Pick a way to score above the pad and score this bout however you like. It isn’t saved anywhere.')
              : (result && !playing ? result : say)}</p>
            {!isPractice && (playing
              ? <button onClick={() => { run.current++; setPlaying(false); setCursor(null); setFast(false) }} className="border border-slate-400 bg-white px-3 py-1.5 text-sm font-semibold">Stop</button>
              : <button onClick={play} className="bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white">{seen.has(at) ? 'Play again' : 'Play lesson'}</button>)}
            {!isPractice && !playing && seen.has(at) && <button onClick={() => open(at + 1 < PRACTICE ? at + 1 : PRACTICE)} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">{at + 1 < PRACTICE ? 'Next lesson →' : 'Your turn →'}</button>}
            {isPractice && result && <button onClick={() => { setResult(null); setBoutKey(k => k + 1) }} className="border border-slate-400 bg-white px-3 py-1.5 text-sm font-semibold">Score another</button>}
          </div>

          <div ref={stage} className="relative mx-auto max-w-md bg-zinc-900">
            <ScoreModeBar mode={mode} onMode={m => { { setMode(m); if (isPractice) { setResult(null); setBoutKey(k => k + 1) } } }} dark noHelp />
            <div className="relative">
              <LiveScoringPanel key={`${at}-${boutKey}-${mode}`} matchId={`course-${at}-${boutKey}`} weightClass="132" sideA={A} sideB={B} mode={mode} clockSpeed={isPractice ? 1000 : fast ? 12 : 140} onComplete={done} />
            </div>
            {/* while a lesson plays, only the pointer clicks */}
            {playing && <div className="absolute inset-0 z-[60]" />}
            {cursor && (
              <div className="pointer-events-none absolute z-[70] transition-all duration-700 ease-in-out" style={{ left: cursor.x, top: cursor.y }}>
                <span className={`absolute -left-4 -top-4 h-8 w-8 rounded-full border-2 border-white bg-amber-400/40 transition-transform duration-150 ${cursor.down ? 'scale-75 bg-amber-300/80' : ''}`} />
                <svg width="22" height="22" viewBox="0 0 24 24" className="relative drop-shadow"><path d="M4 2l15 9-6.5 1.5L16 20l-3 1.5-3.5-7.5L5 18z" fill="#fff" stroke="#111" strokeWidth="1.5" /></svg>
              </div>
            )}
          </div>
          {!isPractice && lesson && <p className="mt-2 text-center text-xs text-slate-500">Lesson {at + 1} of {LESSONS.length}: {lesson.title}. This is the same tool you score with.</p>}
        </div>
      </div>
    </div>
  )
}
