'use client'
// 7 Things (Kyle 2026-12-05): the article column, mock only. A thick navy header built on concept B — a giant 7 with
// THINGS stacked beside it — mixed with the homepage test's Concept A card (its navy masthead, red issue badge, red
// numbered items with Read more). Each edition gets its title under 7 Things: "Preseason Rankings" (the 7 preseason lists),
// "From Yesterday" (the daily article); with its number and date. Stencil type (Kyle 2026-12-05); mobile = phone width.
// Sample text; the county averages are the real top-49 averages from the Rankings Hub (2026-12-05).
import { useState } from 'react'
import type { OffseasonBoardData } from '@/lib/offseasonPublic'
import { MockPreseasonTabs } from './MockPreseasonTabs'

type Item = { headline: string; preview: string; full: string; stats?: string[] }
type Edition = { key: 'preseason' | 'daily'; label: string; issue: number; date: string; items: Item[] }

const NAVY = '#0c1729', RED = '#d4192a'
// the stencil type: the Aesthetic Tool's "Stencil font" (Numbers and tiles) when given (Kyle 2026-12-05), else Stardos Stencil
const DEFAULT_STENCIL = "'Stardos Stencil', serif"

const COUNTIES: [string, number][] = [['Monmouth', 55.78], ['Morris', 49.95], ['Bergen', 49.45], ['Ocean', 37.46], ['Somerset', 31.21], ['Essex', 30.51], ['Gloucester', 28.54]]

const EDITIONS: Edition[] = [
  {
    key: 'preseason', label: 'Preseason Rankings', issue: 1, date: 'Dec 6, 2026',
    items: COUNTIES.map(([c, avg], i) => ({
      headline: `${c} County`,
      stats: [`Avg WRR ${avg.toFixed(2)}`, `#${i + 1} by WRR`],
      preview: `Why ${c} sits at No. ${i + 1}: the depth of its returning lineups and who carries the county into the season. (Sample text.)`,
      full: `The full writeup on ${c} goes here: the programs that drive the average, the returning state placers, and the weights to watch. (Sample text.)`,
    })),
  },
  {
    key: 'daily', label: 'From Yesterday', issue: 2, date: 'Dec 8, 2026',
    items: [
      { headline: 'Don Bosco dismantles Bergen Catholic 42-21 behind five bonus-point wins', preview: "The depth from 132 to 165 proved too much, even with falls from the Crusaders' top two.", full: 'The difference was a three-bout bonus run in the middle of the lineup. (Sample text.)' },
      { headline: 'St. Augustine edges Delbarton 36-30', preview: 'A third-period fall broke a 30-30 tie with two bouts left.', full: 'The dual was tied four times before the match-winning pin. (Sample text.)' },
      { headline: 'Pope John and DePaul tie 33-33', preview: 'Seven bouts apiece, decided on bonus points.', full: 'Both teams take the split for the record. (Sample text.)' },
      { headline: 'Phillipsburg rolls 48-12', preview: 'Eleven of fourteen bouts and eight bonus-point wins.', full: 'Sample text.' },
      { headline: 'Kingsway rallies past Clearview 39-27', preview: 'Falls at 175 and 190 broke a 27-27 tie.', full: 'Sample text.' },
      { headline: 'Seton Hall Prep wins its eighth straight dual', preview: 'Five of five in the middle of the lineup, four with bonus points.', full: 'Sample text.' },
      { headline: 'Hunterdon Central beats Montgomery 38-28', preview: 'A 1:04 fall at 106 set the tone.', full: 'Sample text.' },
    ],
  },
]

/** one edition: its own header (7 Things + the edition's title, number, date) and its 7 things */
type Body = { gender: 'M' | 'F'; offseason: OffseasonBoardData | null }
function SevenThings({ ed, mobile, font, body }: { ed: Edition; mobile: boolean; font: string; body: Body }) {
  const STENCIL = { fontFamily: font }
  const [open, setOpen] = useState<number | null>(null)
  const px = mobile ? 'px-4' : 'px-6'
  return (
    <article className="border border-slate-200 bg-white">
      {/* thick navy header: giant stencil 7 + THINGS (concept B), the edition's title under it, Concept A's red badge */}
      <header style={{ background: NAVY }} className={`${px} ${mobile ? 'py-4' : 'py-6'}`}>
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-end gap-2.5">
            <span className="leading-[0.8] text-white" style={{ ...STENCIL, fontSize: mobile ? 76 : 112 }}>7</span>
            <div className="pb-1">
              <p className={`${mobile ? 'text-3xl' : 'text-5xl'} uppercase leading-none text-white`} style={STENCIL}>Things</p>
              <div className="mt-2 h-[3px] w-full" style={{ background: RED }} />
              <p className={`mt-2 ${mobile ? 'text-[10px] tracking-[0.18em]' : 'text-xs tracking-[0.25em]'} font-bold uppercase text-slate-300`}>{ed.label}</p>
            </div>
          </div>
          {/* the date (white, abbreviated) above a smaller red number box (Kyle 2026-12-05) */}
          <div className="shrink-0 text-right">
            <p className={`${mobile ? 'text-xs' : 'text-sm'} font-semibold text-white`}>{ed.date}</p>
            <div style={{ background: RED }} className={`ml-auto mt-2 w-fit ${mobile ? 'px-1.5 py-1' : 'px-2 py-1.5'} text-center text-white`}>
              <p className="text-[8px] font-bold uppercase tracking-widest leading-tight">No.</p>
              <p className={`${mobile ? 'text-lg' : 'text-2xl'} leading-none tabular-nums`} style={STENCIL}>{ed.issue}</p>
            </div>
          </div>
        </div>
      </header>

      {/* Preseason Rankings: 7 tabs, one per list (Kyle 2026-12-05) */}
      {ed.key === 'preseason' ? <MockPreseasonTabs gender={body.gender} mobile={mobile} offseason={body.offseason} numberStyle={STENCIL} /> : (
      /* the 7 things: Concept A's red numbered items with Read more */
      <ol className="divide-y divide-slate-100">
        {ed.items.map((it, i) => {
          const isOpen = open === i
          return (
            <li key={i} className={`flex ${mobile ? 'gap-3 py-3' : 'gap-4 py-4'} ${px}`}>
              <span style={{ background: RED, ...STENCIL }} className={`mt-0.5 flex ${mobile ? 'h-7 w-7 text-sm' : 'h-8 w-8 text-base'} shrink-0 items-center justify-center text-white`}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className={`${mobile ? 'text-sm' : 'text-base'} font-bold leading-snug text-slate-900`}>{it.headline}</p>
                {it.stats && <p className="mt-1 flex flex-wrap gap-1.5">{it.stats.map(s => <span key={s} className="bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{s}</span>)}</p>}
                <p className={`mt-1.5 ${mobile ? 'text-[13px]' : 'text-sm'} leading-relaxed text-slate-600`}>{it.preview}</p>
                {isOpen && <p className="mt-2 border-l-2 pl-3 text-sm leading-relaxed text-slate-700" style={{ borderColor: RED }}>{it.full}</p>}
                <button onClick={() => setOpen(isOpen ? null : i)} className="mt-1.5 text-xs font-semibold" style={{ color: RED }}>{isOpen ? '▲ Less' : '▼ Read more'}</button>
              </div>
            </li>
          )
        })}
      </ol>)}
    </article>
  )
}

/** both editions, one after the other (each is its own article on the site) */
export function MockSevenThings({ mobile = false, font, gender = 'M', offseason = null }: { mobile?: boolean; font?: string; gender?: 'M' | 'F'; offseason?: OffseasonBoardData | null }) {
  return <div className="space-y-8">{EDITIONS.map(ed => <SevenThings key={ed.key} ed={ed} mobile={mobile} font={font || DEFAULT_STENCIL} body={{ gender, offseason }} />)}</div>
}
