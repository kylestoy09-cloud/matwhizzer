'use client'
// How to score: the course (Kyle 2026-12-14: "the mouse walks through the steps ... show the 4 different options, show
// how to score a match by actually scoring it ... then have them score a fake match - they will have to sit through
// this entire mini course once before being allowed to score").
//
// CLICK-THROUGH (Kyle 2026-12-14: "the person clicks each step themselves ... in the box that opens showing them the
// step they can click next or previous and go both ways"). Each step lights up one button on THE score tool itself
// (ScoreModeBar + the pad, not a copy) and opens a box beside it saying what to press and why. The person presses the
// lit button (nothing else on the pad answers), or Next to have it pressed for them; Previous goes back a step (the
// bout is rebuilt up to that step). Buttons are found by their words, so a change to the tool shows here too, and a
// renamed button stops a lesson with a plain "couldn't find" line: after changing the tool, click through each lesson
// once (scripts/check-one-score-tool.mjs lists the words used).
//
// Lessons: 1 opening the match (Score this dual, then the first weight: Kyle 2026-12-15 "you never go over setting the
// first weight - that should be step one since that opens the match") · 2 the four ways · 3 running clock to a decision · 4 fixing a mistake (undo, a score's time, switching out of
// the clock mid-bout) · 5 time estimates to a pin · 6 stats only to a tech fall · 7 final score only · then your turn
// (score a practice bout). Finishing them all marks the account (api/score-course).
import { useCallback, useEffect, useRef, useState } from 'react'
import { JOIN_FLAG } from '@/components/site/LiveScoringJoin'
import { LiveScoringPanel, type BoutExtra } from '@/components/matchcard/LiveScoringPanel'
import { ScoreModeBar } from '@/components/matchcard/ScoreTool'
import type { ScoreMode } from '@/lib/scoreModes'

const A = { name: 'Alex Carter', school: 'Away High', logo: null, bg_color: '#1d4ed8' }
const B = { name: 'Ben Rivera', school: 'Home High', logo: null, bg_color: '#b91c1c' }
const RESULT: Record<string, string> = { DEC: 'a decision', MD: 'a major decision', TF: 'a tech fall', FALL: 'a fall' }

// one step of a lesson: a line to read, or a button to press (by its words; side = that wrestler's half of the pad)
type Step =
  | { say: string; hold?: number }
  | { click: string; side?: 'a' | 'b'; nth?: number; say?: string; hold?: number; wait?: boolean }   // wait: until the button shows (the clock running out)
  | { firstAttack: 'a' | 'b'; say?: string; hold?: number }
  | { row: number; say?: string }   // a line of the Score Record (0 = the newest)
  | { choose: string; say?: string }   // the Start at list: pick this weight
type Lesson = { key: string; title: string; mode: ScoreMode; intro: string; steps: Step[] }

const LESSONS: Lesson[] = [
  { key: 'open', title: 'Opening the match', mode: 'clock', intro: 'Before any bout is scored, you open the match on its card and tell it which weight goes first. Do this first, every match.', steps: [
    { click: 'Score this dual', say: 'On the match’s card, Score this dual opens it for you. From here it’s live for everyone following along.' },
    { choose: '126', say: 'A dual doesn’t always start at the lightest weight. Ask the table which weight is first, then set Start at. This one starts at 126: pick 126.' },
    { click: 'Score', nth: 0, say: 'The card now runs in order from 126. Score opens that weight’s pad. The next lessons show how to use it.' },
  ] },
  { key: 'ways', title: 'Four ways to score', mode: 'clock', intro: 'There are four ways to score a bout. Pick the one that fits how much you can keep up with. You can switch any time, even in the middle of a bout: the score stays.', steps: [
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
  { key: 'fix', title: 'Fixing a mistake', mode: 'clock', intro: 'Everyone taps the wrong thing sometimes. Nothing is locked until you press Mark as Final. Here are the three ways out.', steps: [
    { click: 'Start', say: 'Start the clock.' },
    { click: '+3', side: 'b', say: 'Carter gets a takedown, but tap Rivera’s +3 by mistake. Go ahead, get it wrong.' },
    { click: '← Undo', say: 'Made a mistake? Rivera has 3 points he didn’t earn. Undo, on the Score Record bar, takes back the last thing you tapped.' },
    { click: '+3', side: 'a', say: 'Now give the takedown to the right wrestler.' },
    { row: 0, say: 'The takedown is right now, but all that took a while, so its time is late. Tap the score in the Score Record to fix it.' },
    { click: '2', say: 'Type the time it really happened on the keypad. 2...' },
    { click: '5', say: '...5 is 0:25 into the period.' },
    { click: '✓', say: 'The check saves the new time. Remove this score is here too, for a score that should not be there at all.' },
    { click: 'Stats only', say: 'Falling behind the clock? Don’t panic. Switch to Stats only, or any other way, right in the middle of the bout. Every score stays; you just stop running the clock.' },
    { click: '+2', side: 'a', say: 'Keep scoring. No clock to run, no times to answer. You can switch back whenever you like.' },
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
    { click: '1', side: 'a', say: 'Type the time of the fall in the period on the keypad. 1...', hold: 700 },
    { click: '1', side: 'a', say: '...1...', hold: 700 },
    { click: '5', side: 'a', say: '...5 is 1:15.', hold: 900 },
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

// Lesson 1's match card: the strip a scorer sees on a real match (LiveDual.tsx: "Score this dual", "Start at", a Score
// button per weight), with made-up wrestlers and nothing saved. Its words are the real card's.
const CARD_WEIGHTS = [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285]
function PracticeCard() {
  const [on, setOn] = useState(false)
  const [first, setFirst] = useState(106)
  const [opened, setOpened] = useState<number | null>(null)
  const at = CARD_WEIGHTS.indexOf(first), order = [...CARD_WEIGHTS.slice(at), ...CARD_WEIGHTS.slice(0, at)]
  if (!on) return (
    <div className="bg-white p-3 text-xs text-slate-900">
      <div className="mb-2 flex items-center justify-between bg-slate-900 px-3 py-2 text-white"><b>Away High</b><span className="text-[10px] uppercase tracking-wider text-slate-300">Today · 6:00 PM</span><b>Home High</b></div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
        <span className="font-semibold text-amber-900">Live scoring</span><span className="text-slate-600">Not started.</span>
        <button onClick={() => setOn(true)} className="ml-auto bg-slate-900 px-3 py-1 font-semibold text-white">Score this dual</button>
      </div>
    </div>
  )
  return (
    <div className="bg-white p-3 text-xs text-slate-900">
      <div className="rounded-lg border border-green-600">
        <div className="flex flex-wrap items-center gap-2 border-b border-green-200 bg-green-50 px-3 py-2">
          <span className="font-semibold text-green-900">● You’re scoring this dual — it’s live for everyone</span>
          <label className="flex items-center gap-1 text-slate-600">Start at
            <select data-start-at value={first} onChange={e => { setFirst(Number(e.target.value)); setOpened(null) }} className="border border-slate-300 bg-white px-1 py-0.5 text-[11px]">
              {CARD_WEIGHTS.map(w => <option key={w} value={w}>{w}</option>)}
            </select>
          </label>
          <span className="text-slate-600">14 weights to go</span>
        </div>
        <table className="w-full table-fixed">
          <tbody className="divide-y divide-slate-100">
            {order.slice(0, 4).map((w, n) => (
              <tr key={w}>
                <td className="px-2 py-1.5">Away wrestler {n + 1}</td>
                <td className="w-24 px-1 py-1.5 text-center"><div className="font-semibold tabular-nums">{w}</div>
                  <button onClick={() => setOpened(w)} className="bg-black px-2 py-0.5 text-[10px] font-bold text-amber-300">{opened === w ? 'close' : 'Score'}</button></td>
                <td className="px-2 py-1.5 text-right">Home wrestler {n + 1}</td>
              </tr>
            ))}
            <tr><td colSpan={3} className="px-2 py-1 text-center text-[10px] text-slate-400">…then {order.slice(4, 7).join(', ')} and on, back around to {order[order.length - 1]}</td></tr>
          </tbody>
        </table>
        {opened != null && <p className="border-t border-slate-200 bg-zinc-900 px-3 py-3 text-center text-[11px] text-amber-300">The {opened} lb pad opens here.</p>}
      </div>
    </div>
  )
}

const FROZEN = 1_000_000_000   // the clock stands still while a step waits for the person
const who = (side?: 'a' | 'b') => (side === 'a' ? ' on Carter’s side' : side === 'b' ? ' on Rivera’s side' : '')
/** what to press, in a few words */
const nameOf = (st: Step) => ('click' in st ? st.click : 'row' in st ? 'the score in the Score Record' : 'choose' in st ? 'Start at' : 'First attack')
const ask = (st: Step) => ('choose' in st ? `Set Start at to ${st.choose}` : 'row' in st ? 'Tap the lit score in the Score Record' : 'firstAttack' in st ? `Press First Attack for ${st.firstAttack === 'a' ? 'Carter' : 'Rivera'}` : 'click' in st ? `Press ${st.click}${who(st.side)}` : '')

// preview: run inside the Aesthetic Tool's click-through (nothing saved; Accept calls onAccept instead of going home)
export function ScoreCourse({ preview }: { preview?: { onAccept: () => void } } = {}) {
  const [at, setAt] = useState(0)                       // lesson shown (PRACTICE = your turn)
  const [idx, setIdx] = useState(-1)                    // step within the lesson: -1 = its intro, steps.length = done
  const [seen, setSeen] = useState<Set<number>>(new Set())
  const [mode, setMode] = useState<ScoreMode>('clock')
  const [boutKey, setBoutKey] = useState(0)
  const [busy, setBusy] = useState(false)               // a press is settling, or the bout is being rebuilt (Previous)
  const [stuck, setStuck] = useState<string | null>(null)
  const [spot, setSpot] = useState<{ x: number; y: number; w: number; h: number } | null>(null)   // the lit button, within the stage
  const [result, setResult] = useState<string | null>(null)
  const [practiced, setPracticed] = useState(false)
  const [saved, setSaved] = useState(false)
  const [back, setBack] = useState<string | null>(null)
  // leaving (Kyle 2026-12-14): someone approved to score who hasn't graduated is told they can't score yet, Stay or
  // Leave; anyone just looking goes straight back to the site
  const [owes, setOwes] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [speed, setSpeed] = useState(FROZEN)            // ms a clock second takes: frozen, a short run after a press, or flying to the period's end
  const stage = useRef<HTMLDivElement>(null)
  const run = useRef(0)
  const live = useRef({ idx: -1, busy: false, at: 0 })
  live.current = { idx, busy, at }

  useEffect(() => { const b = new URLSearchParams(location.search).get('back'); if (b && b.startsWith('/') && !b.startsWith('//')) setBack(b) }, [])
  useEffect(() => { if (preview) return; fetch('/api/score-course', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.done) { setSeen(new Set(LESSONS.map((_, i) => i))); setPracticed(true); setSaved(true) } }).catch(() => {}) }, [preview])
  useEffect(() => { if (preview) return; fetch('/api/score/mine', { cache: 'no-store' }).then(r => r.json()).then(d => setOwes(!!d.needsCourse)).catch(() => {}) }, [preview])

  const find = useCallback((st: Step): HTMLElement | null => {
    const root = stage.current
    if (!root) return null
    if ('firstAttack' in st) return root.querySelector<HTMLButtonElement>(`[data-first-attack="${st.firstAttack}"]:not(:disabled)`)
    if ('row' in st) return root.querySelector<HTMLElement>(`[data-record-row="${st.row}"]`)
    if ('choose' in st) return root.querySelector<HTMLElement>('[data-start-at]')
    if (!('click' in st)) return null
    const scope = st.side ? root.querySelector(`[data-side="${st.side}"]`) : root
    const hits = [...(scope?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])].filter(b => !b.closest('[data-step-box]') && norm(b.textContent) === norm(st.click))
    return hits[st.nth ?? 0] ?? null
  }, [])

  const open = useCallback((i: number) => {
    run.current++
    setBusy(false); setSpot(null); setStuck(null); setResult(null); setSpeed(FROZEN)
    setAt(i); setIdx(-1)
    setMode(i < PRACTICE ? LESSONS[i].mode : 'estimate')
    setBoutKey(k => k + 1)
  }, [])

  const lesson = LESSONS[at]
  const isPractice = at === PRACTICE
  const steps = lesson?.steps ?? []
  const step = idx >= 0 && idx < steps.length ? steps[idx] : null
  const isPress = !!step && ('click' in step || 'firstAttack' in step || 'row' in step || 'choose' in step)
  const waits = !!step && 'wait' in step && !!step.wait

  /** after a step's button was pressed (by the person, or by Next): let the tool settle, run the clock a little so the
   *  next score gets its own time, then on to the next step */
  const settle = useCallback(async (from: number) => {
    const id = run.current
    setBusy(true); setSpot(null); setSpeed(45)
    await wait(480)
    if (run.current !== id) return
    setSpeed(FROZEN); setBusy(false)
    const n = LESSONS[live.current.at]?.steps.length ?? 0
    setIdx(from + 1)
    if (from + 1 >= n) setSeen(prev => new Set(prev).add(live.current.at))
  }, [])

  /** presses a step's button for them, waiting for it (the clock flying) when it comes with the period's end */
  const press = useCallback(async (st: Step, id: number): Promise<boolean> => {
    let el = find(st)
    const w = 'wait' in st && !!st.wait
    if (!el && w) setSpeed(12)
    for (let n = 0; !el && n < (w ? 400 : 25); n++) { await wait(80); if (run.current !== id) return false; el = find(st) }
    if (!el) { setSpeed(FROZEN); setStuck(`This lesson couldn’t find “${nameOf(st)}”. Use Help on the score tool to tell us.`); return false }
    setSpeed(FROZEN)
    if ('choose' in st) {
      // set the list the way a person would, so the page hears it
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, st.choose)
      el.dispatchEvent(new Event('change', { bubbles: true }))
    } else el.click()
    return true
  }, [find])

  // Next: the intro and reading steps just move on; a press step is pressed for them
  const next = useCallback(async () => {
    if (live.current.busy) return
    const i = live.current.idx, st = LESSONS[live.current.at]?.steps[i]
    if (i < 0 || !st || !('click' in st || 'firstAttack' in st || 'row' in st || 'choose' in st)) { setIdx(i + 1); return }
    const id = run.current
    setBusy(true)
    if (await press(st, id)) await settle(i); else setBusy(false)
  }, [press, settle])

  // Previous: the bout is started over and pressed back up to the step before (the tool has no "un-press")
  const prev = useCallback(async () => {
    if (live.current.busy) return
    const to = live.current.idx - 1, l = LESSONS[live.current.at]
    if (!l || to < -1) return
    const id = ++run.current
    setBusy(true); setSpot(null); setStuck(null); setResult(null); setSpeed(FROZEN)
    setMode(l.mode); setBoutKey(k => k + 1)
    await wait(260)
    for (let n = 0; n < to; n++) {
      if (run.current !== id) return
      const st = l.steps[n]
      if (!('click' in st || 'firstAttack' in st || 'row' in st || 'choose' in st)) continue
      if (!(await press(st, id))) { setBusy(false); return }
      setSpeed(45); await wait(160); setSpeed(FROZEN)
    }
    if (run.current !== id) return
    setIdx(to); setBusy(false)
  }, [press])

  // the step's button: found, lit up, and followed as the pad redraws; one that comes with the end of a period is
  // waited for with the clock flying
  useEffect(() => {
    if (!step || !isPress || busy) { setSpot(null); return }
    let stop = false, missed = 0, shown = false
    const look = () => {
      if (stop) return
      const el = find(step), root = stage.current
      if (el && root) {
        missed = 0
        // on a phone the button can be below the screen: bring it (and room for the box) into view, once a step
        if (!shown) { shown = true; el.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
        setSpeed(v => (v === 12 ? FROZEN : v))
        const s = root.getBoundingClientRect(), r = el.getBoundingClientRect()
        setSpot(o => (o && Math.abs(o.x - (r.left - s.left)) < 1 && Math.abs(o.y - (r.top - s.top)) < 1 && Math.abs(o.w - r.width) < 1 ? o : { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }))
      } else {
        setSpot(null)
        if (waits) setSpeed(12)
        else if (++missed > 40) setStuck(`This lesson couldn’t find “${nameOf(step)}”. Press Previous, or use Help on the score tool to tell us.`)
      }
    }
    look()
    const t = setInterval(look, 120)
    return () => { stop = true; clearInterval(t) }
  }, [step, isPress, busy, waits, find, boutKey])

  // in a lesson only the lit button answers a press (and the step box); everything else on the tool is held still.
  // A press the course makes itself (Next, Previous) isn't a person's, so it goes through.
  useEffect(() => {
    const root = stage.current
    if (!root || isPractice) return
    const guard = (e: MouseEvent) => {
      if (!e.isTrusted) return
      const t = e.target as Node
      if ((t as Element).closest?.('[data-step-box]')) return
      const { idx: i, busy: b, at: a } = live.current
      const st = LESSONS[a]?.steps[i]
      const el = !b && st ? find(st) : null
      // the tool takes the press first; the step moves on right after (moving on inside this same press made the pad
      // redraw before it heard the press, and the score was lost)
      if (el && el.contains(t) && st && 'choose' in st) return
      if (el && el.contains(t)) { live.current.busy = true; setTimeout(() => void settle(i), 0); return }
      e.stopPropagation(); e.preventDefault()
    }
    const picked = (e: Event) => {
      if (!e.isTrusted) return
      const { idx: i, busy: b, at: a } = live.current
      const st = LESSONS[a]?.steps[i]
      if (!b && st && 'choose' in st && (e.target as HTMLSelectElement).value === st.choose) { live.current.busy = true; setTimeout(() => void settle(i), 0) }
    }
    root.addEventListener('click', guard, true)
    root.addEventListener('change', picked, true)
    return () => { root.removeEventListener('click', guard, true); root.removeEventListener('change', picked, true) }
  }, [isPractice, find, settle])

  // every lesson clicked through and the practice bout scored: the graduate pop-up; Accept scoring access marks the account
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
    const name = w === 'a' ? A.name : B.name
    setResult(`${name} wins by ${RESULT[rt] ?? rt}${x?.winnerScore != null ? `, ${x.winnerScore}–${x.loserScore ?? 0}` : ''}${x?.fallTimeSeconds ? ` at ${Math.floor(x.fallTimeSeconds / 60)}:${String(x.fallTimeSeconds % 60).padStart(2, '0')}` : ''}. In a real dual this is saved to the weight and the team score.`)
    if (at === PRACTICE) setPracticed(true)
  }

  // the step box: beside the lit button (under it, or over it low on the pad); with nothing lit, at the top of the pad
  const finished = !isPractice && idx >= steps.length
  const stageH = stage.current?.offsetHeight ?? 600, stageW = stage.current?.offsetWidth ?? 448
  const BOX = Math.min(280, stageW - 12)
  const boxStyle: React.CSSProperties = spot
    ? { width: BOX, left: Math.max(6, Math.min(spot.x + spot.w / 2 - BOX / 2, stageW - BOX - 6)), ...(spot.y > stageH * 0.55 ? { bottom: stageH - spot.y + 12 } : { top: spot.y + spot.h + 12 }) }
    : { width: BOX, left: Math.max(6, (stageW - BOX) / 2), top: 64 }
  const nextLabel = idx < 0 ? 'Start →' : 'Next →'
  return (
    <div className="mx-auto max-w-5xl px-3 py-5">
      {!preview && <a href="/" onClick={e => { if ((owes || !!back) && !saved) { e.preventDefault(); setLeaving(true) } }} className="text-sm font-semibold text-blue-700 underline">← Back to Mat Whizzer</a>}
      {leaving && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
            <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-amber-300">Whizzer Scoring 101</div>
            <div className="px-5 py-4">
              <h2 className="text-lg font-bold text-slate-900">You haven’t graduated yet</h2>
              <p className="mt-2 text-sm text-slate-700">You can’t score a match until you finish every lesson and the practice bout. If you leave now, the lessons start over when you come back.</p>
              <div className="mt-4 flex gap-3">
                <button onClick={() => setLeaving(false)} className="bg-emerald-700 px-5 py-2 text-sm font-bold text-white">Stay</button>
                <a href="/" className="border border-slate-400 px-5 py-2 text-sm font-semibold text-slate-700">Leave</a>
              </div>
            </div>
          </div>
        </div>
      )}
      <h1 className="mt-1 text-2xl font-bold">Whizzer Scoring 101</h1>
      {preview && !saved && <button onClick={() => { setSeen(new Set(LESSONS.map((_, i) => i))); setPracticed(true) }} className="mt-1 border border-amber-500 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">Preview only: skip to the end (a real parent has to finish every lesson and the practice bout)</button>}
      <p className="mt-1 text-sm text-slate-600">How to score a match on Mat Whizzer: seven short lessons on the real score tool, then you score a practice bout. Each step lights up a button: press it, or use Next and Previous in the box. You do this once before your first match.</p>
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
          {isPractice && (
            <div className="mb-2 flex min-h-[60px] flex-wrap items-center gap-3 border border-slate-200 bg-white px-3 py-2">
              <p className="min-w-0 flex-1 text-sm">{result ?? 'Your turn. Pick a way to score above the pad and score this bout however you like. Undo, fixing a time and switching ways all work. It isn’t saved anywhere.'}</p>
              {result && <button onClick={() => { setResult(null); setBoutKey(k => k + 1) }} className="border border-slate-400 bg-white px-3 py-1.5 text-sm font-semibold">Score another</button>}
            </div>
          )}

          <div ref={stage} className="relative mx-auto max-w-md bg-zinc-900">
            {lesson?.key === 'open' ? <PracticeCard key={boutKey} /> : (<>
            <ScoreModeBar mode={mode} onMode={setMode} dark noHelp />
            <div className="relative">
              <LiveScoringPanel key={`${at}-${boutKey}`} matchId={`course-${at}-${boutKey}`} weightClass="132" sideA={A} sideB={B} mode={mode} clockSpeed={isPractice ? 1000 : speed} onComplete={done} />
            </div>
            </>)}
            {/* the lit button */}
            {!isPractice && spot && <div data-step-spot className="pointer-events-none absolute z-[60] animate-pulse rounded ring-4 ring-amber-300 ring-offset-2 ring-offset-zinc-900" style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h }} />}
            {/* the step box */}
            {!isPractice && lesson && (
              <div data-step-box className="absolute z-[70] border-2 border-amber-400 bg-white p-3 text-left text-slate-900 shadow-2xl" style={boxStyle}>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{lesson.title} · {idx < 0 ? 'start' : finished ? 'done' : `step ${idx + 1} of ${steps.length}`}</p>
                {stuck ? <p className="mt-1 text-sm text-red-700">{stuck}</p>
                  : idx < 0 ? <p className="mt-1 text-sm">{lesson.intro}</p>
                  : finished ? <p className="mt-1 text-sm">{result ?? 'That’s this lesson.'}</p>
                  : (<>
                    {isPress && <p className="mt-1 text-sm font-bold">{busy ? 'One moment…' : !spot && waits ? 'The clock is running out the period…' : `${ask(step!)}.`}</p>}
                    {step && 'say' in step && step.say && <p className="mt-1 text-sm">{step.say}</p>}
                  </>)}
                <div className="mt-2 flex items-center gap-2">
                  <button disabled={busy || idx < 0} onClick={prev} className="border border-slate-400 px-3 py-1 text-xs font-semibold disabled:opacity-40">← Previous</button>
                  {finished
                    ? <button onClick={() => open(at + 1 < PRACTICE ? at + 1 : PRACTICE)} className="ml-auto bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">{at + 1 < PRACTICE ? 'Next lesson →' : 'Your turn →'}</button>
                    : <button disabled={busy || !!stuck} onClick={next} className="ml-auto bg-slate-900 px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{nextLabel}</button>}
                </div>
              </div>
            )}
          </div>
          {!isPractice && lesson && <p className="mt-2 text-center text-xs text-slate-500">Lesson {at + 1} of {LESSONS.length}: {lesson.title}. This is the same tool you score with. <button onClick={() => open(at)} className="underline">Start this lesson over</button></p>}
        </div>
      </div>
    </div>
  )
}
