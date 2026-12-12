'use client'
// The demo's scoring walk-through (Kyle 2026-12-11: "when they score a match open the score card for 106 - show a little
// demo clicking running clock, time estimates, stats only, final score only so that they can see the functionality of
// each"). Once they start scoring: the 106 bout opens, then a pointer clicks each way of scoring with a line on what it
// does. It works the real scorer on the page (the buttons by their words), so it shows exactly what a coach gets.
import { useCallback, useEffect, useRef, useState } from 'react'

const STEPS: { button: string; title: string; text: string }[] = [
  { button: 'Running clock', title: 'Running clock', text: 'Run the match clock. Every takedown, escape and near fall is stamped with the time on the clock: the most complete stats.' },
  { button: 'Time estimates', title: 'Time estimates', text: 'No clock to run. Tap the move, then pick about when it happened (0:00–0:30, 0:30–1:00 …). You still get first-takedown times.' },
  { button: 'Stats only', title: 'Stats only', text: 'Just tap the moves: takedowns, escapes, reversals, back points. No times.' },
  { button: 'Final score only', title: 'Final score only', text: 'Who won, how, and the score. The fastest way to get a result up.' },
]
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
/** how far down the bars stuck to the top reach (demo bar, school bar, and on a phone the page tabs) */
const barsBottom = () => {
  let b = 0
  for (const el of document.querySelectorAll('header, nav, .sticky')) {
    const r = el.getBoundingClientRect(), pos = getComputedStyle(el).position
    if ((pos === 'sticky' || pos === 'fixed') && r.top < 200 && r.width > r.height) b = Math.max(b, r.bottom)
  }
  return b
}
const buttonByText = (t: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === t) as HTMLButtonElement | undefined

export function DemoTour() {
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [card, setCard] = useState<{ title: string; text: string; last?: boolean } | null>(null)
  const run = useRef(0)
  const started = useRef(false)

  const point = useCallback(async (el: HTMLElement, id: number) => {
    // the scorer near the top (under the bars), so what changes below shows
    const top = el.getBoundingClientRect().top + window.scrollY - barsBottom() - 24
    if (Math.abs(window.scrollY - top) > 40) { window.scrollTo({ top, behavior: 'smooth' }); await wait(500) }
    if (run.current !== id) return false
    const r = el.getBoundingClientRect()
    setCursor({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
    await wait(750)
    if (run.current !== id) return false
    el.click()
    return true
  }, [])

  const tour = useCallback(async () => {
    const id = ++run.current
    setCard(null)
    // the 106 bout (the first weight's Score button)
    const open = buttonByText('Score')
    if (open) { if (!(await point(open, id))) return; setCard({ title: 'The 106 bout', text: 'Every weight opens its own scorer. Here’s 106.' }); await wait(2400) }
    for (const st of STEPS) {
      if (run.current !== id) return
      const b = buttonByText(st.button)
      if (!b) continue
      if (!(await point(b, id))) return
      setCard({ title: st.title, text: st.text })
      await wait(3800)
    }
    if (run.current !== id) return
    setCursor(null)
    setCard({ title: 'Your turn', text: 'Pick a way to score and wrestle the 106 bout. Score every weight, then Finalize saves the dual.', last: true })
  }, [point])

  // starts once they're scoring (the Stop scoring button shows)
  useEffect(() => {
    const t = setInterval(() => {
      if (started.current || !buttonByText('Stop scoring')) return
      started.current = true
      clearInterval(t)
      setTimeout(tour, 600)
    }, 300)
    const cur = run
    return () => { clearInterval(t); cur.current++ }
  }, [tour])

  // a coach clicking a way of scoring: the box explains that one (Kyle 2026-12-11)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!e.isTrusted) return   // the walk-through's own clicks
      const t = (e.target as HTMLElement | null)?.closest?.('button')?.textContent?.trim()
      const st = STEPS.find(x => x.button === t)
      if (!st) return
      run.current++; setCursor(null)
      setCard({ title: st.title, text: st.text, last: true })
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  const stop = () => { run.current++; setCursor(null); setCard(null) }
  return (
    <>
      {cursor && (
        <div className="pointer-events-none fixed z-[60] transition-all duration-700 ease-in-out" style={{ left: cursor.x - 4, top: cursor.y - 2 }}>
          <svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l16 10-7 1.5L16 21l-3 1.5-3.5-7.5L4 19z" fill="#111" stroke="#fff" strokeWidth="1.5" /></svg>
          <span className="absolute -left-2 -top-2 h-9 w-9 animate-ping rounded-full bg-amber-400/40" />
        </div>
      )}
      {card && (
        <div data-demo-tour className="fixed bottom-4 left-1/2 z-[60] w-[min(92vw,30rem)] -translate-x-1/2 border-2 border-black bg-amber-50 p-4 shadow-xl xl:bottom-auto xl:left-auto xl:right-4 xl:top-40 xl:w-72 xl:translate-x-0">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-700">How scoring works</div>
          <div className="mt-1 text-lg font-bold">{card.title}</div>
          <p className="mt-1 text-sm">{card.text}</p>
          <div className="mt-3 flex gap-3 text-sm">
            {card.last ? <button onClick={stop} className="bg-black px-3 py-1 font-semibold text-white">Got it</button> : <button onClick={stop} className="underline">Skip</button>}
            <button onClick={tour} className="underline">Show me again</button>
          </div>
        </div>
      )}
    </>
  )
}
