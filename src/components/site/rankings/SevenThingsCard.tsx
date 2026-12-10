'use client'
// 7 Things (approved by Kyle 2026-12-06, from the Aesthetic Tool mock): a thick navy header — a giant stencil 7 with
// THINGS beside it, a red rule, the edition's title under it — the date (white) above a small red number box; then the
// edition. The stencil type is the site look's Stencil font. Live: the Preseason Rankings edition (its 7 categories,
// src/components/site/rankings/RankingLists.tsx). mobile: the phone-width sizes (the mock's Mobile view); unset =
// sizes follow the screen.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { useSiteLook } from '@/components/site/SiteLookProvider'
import { fontStack } from '@/lib/siteLook'
import { PreseasonLists, RANK_NAVY, RANK_RED, useRankMeta } from './RankingLists'
import { SevenThingsEdition } from './SevenThingsEdition'
import { RANKINGS_AUTHOR, type PublicEdition } from '@/lib/sevenThingsShared'
import { easternDate, weekNumber, weekStart } from '@/lib/challenge'

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

// under: a small extra under the No. box (Kyle 2026-12-07: the week-1 Preseason Rankings button sits there)
// datePick: the date becomes the way to change editions (Kyle 2026-12-08, Insight: "make the date about the edition number
// clickable … that will be how you look at old days"; "it should be a date selecter") — clicking it opens a calendar;
// the day picked shows the article published that day
export type DatePick = { value: string; min?: string; max?: string; onPick: (date: string) => void }

function DateButton({ date, pick, className }: { date: string; pick: DatePick; className: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const open = () => { const el = ref.current; if (!el) return; try { el.showPicker() } catch { el.focus(); el.click() } }
  return (
    <span className="relative inline-block">
      <button type="button" onClick={open} title="Pick a day" className={`inline-flex items-center gap-1 underline decoration-white/50 decoration-dotted underline-offset-4 hover:decoration-white ${className}`}>
        {date}<span aria-hidden className="text-[10px]">📅</span>
      </button>
      <input ref={ref} type="date" aria-label="Pick a day" value={pick.value} min={pick.min} max={pick.max} tabIndex={-1}
        onChange={e => e.target.value && pick.onPick(e.target.value)} className="pointer-events-none absolute bottom-0 right-0 h-0 w-0 opacity-0" />
    </span>
  )
}
/** the 7 with an author line (Kyle 2026-12-10: "the top of the 7 should be in line with the top of things, the bottom of
 *  7 should be in line with the bottom of k. stoy"): the 7's ink runs from the top of the THINGS capitals down to the
 *  author line's baseline. Measured in the browser from the fonts themselves (canvas), so it holds for any Stencil font
 *  and screen width; until measured it draws at its usual size. */
function FittedSeven({ font, colRef, thingsRef, bylineRef, fallback }: {
  font: string; colRef: RefObject<HTMLDivElement | null>; thingsRef: RefObject<HTMLParagraphElement | null>; bylineRef: RefObject<HTMLParagraphElement | null>; fallback: CSSProperties
}) {
  const [fit, setFit] = useState<{ size: number; width: number; height: number; below: number } | null>(null)
  // after the commit (a layout effect here ran before the THINGS column's refs were set, so it never measured — 2026-12-10)
  useEffect(() => {
    const col = colRef.current, things = thingsRef.current, by = bylineRef.current
    if (!col || !things || !by) return
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return
    // where a line's baseline sits in its box (line-height = its font size: leading-none)
    const baseline = (el: HTMLElement, text: string) => {
      const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs
      ctx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`
      const m = ctx.measureText(text)
      return { y: el.getBoundingClientRect().top + (lh - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent, cap: m.actualBoundingBoxAscent }
    }
    const measure = () => {
      const t = baseline(things, 'THINGS'), b = baseline(by, by.textContent || 'K')
      const top = t.y - t.cap, bottom = b.y
      const height = bottom - top
      if (!(height > 0)) return
      ctx.font = `100px ${font}`
      const s = ctx.measureText('7')
      const ink = s.actualBoundingBoxAscent / 100
      if (!(ink > 0)) return
      const size = height / ink
      // drawn as SVG text sitting on the box's bottom edge (its baseline), so its ink fills the box exactly — no line-box
      // guesswork (2026-12-10: the first version drew the right height but sat low). The box sits on the row's bottom,
      // raised by the room under the author line's baseline
      setFit({ size, width: Math.ceil((s.width / 100) * size), height, below: col.getBoundingClientRect().bottom - bottom })
    }
    let alive = true
    measure()
    document.fonts.ready.then(() => { if (alive) measure() })
    const ro = new ResizeObserver(measure)
    ro.observe(col)
    return () => { alive = false; ro.disconnect() }
  }, [font, colRef, thingsRef, bylineRef])
  if (!fit) return <span className="leading-[0.8] text-white" style={fallback}>7</span>
  return (
    <><span className="sr-only">7</span><svg aria-hidden width={fit.width} height={fit.height} overflow="visible" className="block shrink-0" style={{ marginBottom: fit.below }}>
      <text x={0} y={fit.height} fill="#fff" style={{ fontFamily: font, fontSize: fit.size }}>7</text>
    </svg></>
  )
}

// byline: the author line under the title, much smaller (Kyle 2026-12-10: "under from yesterday and in much smaller type, put - K. Stoy"; mock first)
export function SevenThingsHeader({ label, date, issue, font, mobile, under, datePick, byline }: { label: string; date: string; issue: number; font: string; mobile?: boolean; under?: ReactNode; datePick?: DatePick; byline?: string }) {
  const S: CSSProperties = { fontFamily: font }
  // phone / wide / follows the screen (written out whole so Tailwind sees every class)
  const r = (phone: string, wide: string, both: string) => (mobile === undefined ? both : mobile ? phone : wide)
  const colRef = useRef<HTMLDivElement>(null), thingsRef = useRef<HTMLParagraphElement>(null), bylineRef = useRef<HTMLParagraphElement>(null)
  const sevenStyle: CSSProperties = { ...S, fontSize: mobile === undefined ? 'clamp(76px, 14vw, 112px)' : mobile ? 76 : 112 }
  return (
    <header style={{ background: RANK_NAVY }} className={`${r('px-4 py-4', 'px-6 py-6', 'px-4 py-4 sm:px-6 sm:py-6')}`}>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-end gap-2.5">
          {byline ? <FittedSeven font={font} colRef={colRef} thingsRef={thingsRef} bylineRef={bylineRef} fallback={sevenStyle} /> : <span className="leading-[0.8] text-white" style={sevenStyle}>7</span>}
          <div ref={colRef} className="pb-1">
            <p ref={thingsRef} className={`${r('text-3xl', 'text-5xl', 'text-3xl sm:text-5xl')} uppercase leading-none text-white`} style={S}>Things</p>
            <div className="mt-2 h-[3px] w-full" style={{ background: RANK_RED }} />
            <p className={`mt-2 ${r('text-[10px] tracking-[0.18em]', 'text-xs tracking-[0.25em]', 'text-[10px] tracking-[0.18em] sm:text-xs sm:tracking-[0.25em]')} font-bold uppercase text-slate-300`}>{label}</p>
            {/* the author line, much smaller (Kyle 2026-12-10); the 7 runs down to its baseline */}
            {byline && <p ref={bylineRef} className={`mt-1.5 whitespace-nowrap leading-none ${r('text-[8px]', 'text-[9px]', 'text-[8px] sm:text-[9px]')} text-slate-400`}>{byline}</p>}
          </div>
        </div>
        <div className="shrink-0 text-right">
          {datePick ? <DateButton date={date} pick={datePick} className={`${r('text-xs', 'text-sm', 'text-xs sm:text-sm')} font-semibold text-white`} /> : <p className={`${r('text-xs', 'text-sm', 'text-xs sm:text-sm')} font-semibold text-white`}>{date}</p>}
          <div style={{ background: RANK_RED }} className={`ml-auto mt-2 w-fit ${r('px-1.5 py-1', 'px-2 py-1.5', 'px-1.5 py-1 sm:px-2 sm:py-1.5')} text-center text-white`}>
            <p className="text-[8px] font-bold uppercase tracking-widest leading-tight">No.</p>
            <p className={`${r('text-lg', 'text-2xl', 'text-lg sm:text-2xl')} leading-none tabular-nums`} style={S}>{issue}</p>
          </div>
          {under && <div className="mt-2">{under}</div>}
        </div>
      </div>
    </header>
  )
}

/** the live card: the Preseason Rankings edition (No. 1, dated with the preseason ranking week).
 *  edition (the Aesthetic Tool mock, Kyle 2026-12-07): the newest 7 Things Hub edition in its place, with a Preseason
 *  Rankings button during week 1 */
export function SevenThingsCard({ gender, mobile, font: fontOverride, children, edition, datePick }: { gender: 'M' | 'F'; mobile?: boolean; font?: string; children?: ReactNode; edition?: PublicEdition | null; datePick?: DatePick }) {
  const look = useSiteLook()
  const font = fontOverride ?? fontStack(look.font) ?? "'Stardos Stencil', serif"
  const meta = useRankMeta(gender)
  if (edition) return <SevenThingsEdition edition={edition} gender={gender} mobile={mobile} font={font} preseasonButton={weekNumber(weekStart(easternDate())) === 1} datePick={datePick} />
  return (
    <article className="min-w-0 max-w-full overflow-hidden border border-slate-200 bg-white">
      <SevenThingsHeader label="Preseason Rankings" issue={1} date={meta?.preseason ? fmtDate(meta.preseason.date) : ''} font={font} mobile={mobile} datePick={datePick} byline={`- ${RANKINGS_AUTHOR}`} />
      {children ?? <PreseasonLists gender={gender} mobile={mobile} numberStyle={{ fontFamily: font }} />}
    </article>
  )
}
