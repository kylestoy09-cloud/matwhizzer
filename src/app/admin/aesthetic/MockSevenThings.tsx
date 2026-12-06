'use client'
// 7 Things (Kyle 2026-12-05): the article column, mock only. A thick navy header built on concept B — a giant 7 with
// THINGS stacked beside it — mixed with the homepage test's Concept A card (its navy masthead, red issue badge, red
// numbered items with Read more). Two editions: "Preseason Rankings" (the 7 preseason lists) and "From Yesterday" (the
// daily article). The subtitle sits under the 7 Things title; the number, date and the article's title are all shown.
// Sample text; the county averages are the real top-49 averages from the Rankings Hub (2026-12-05).
import { useState } from 'react'

type Item = { headline: string; preview: string; full: string; stats?: string[] }
type Edition = { key: 'preseason' | 'daily'; label: string; issue: number; date: string; title: string; items: Item[] }

const NAVY = '#0c1729', RED = '#d4192a'

const COUNTIES: [string, number][] = [['Monmouth', 55.78], ['Morris', 49.95], ['Bergen', 49.45], ['Ocean', 37.46], ['Somerset', 31.21], ['Essex', 30.51], ['Gloucester', 28.54]]

const EDITIONS: Edition[] = [
  {
    key: 'preseason', label: 'Preseason Rankings', issue: 1, date: 'Sunday, December 6, 2026', title: 'The Top 7 Counties Heading Into the Season',
    items: COUNTIES.map(([c, avg], i) => ({
      headline: `${c} County`,
      stats: [`Avg WRR ${avg.toFixed(2)}`, `#${i + 1} by WRR`],
      preview: `Why ${c} sits at No. ${i + 1}: the depth of its returning lineups and who carries the county into the season. (Sample text.)`,
      full: `The full writeup on ${c} goes here: the programs that drive the average, the returning state placers, and the weights to watch. (Sample text.)`,
    })),
  },
  {
    key: 'daily', label: 'From Yesterday', issue: 2, date: 'Tuesday, December 8, 2026', title: 'A Late Pin Decides It, and Six More From Monday',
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

export function MockSevenThings() {
  const [key, setKey] = useState<Edition['key']>('preseason')
  const [open, setOpen] = useState<number | null>(null)
  const ed = EDITIONS.find(e => e.key === key)!
  return (
    <div>
      <div className="mb-3 flex gap-1 text-xs">
        {EDITIONS.map(e => (
          <button key={e.key} onClick={() => { setKey(e.key); setOpen(null) }}
            className={`border px-2.5 py-1 font-semibold ${e.key === key ? 'border-black bg-black text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{e.label}</button>
        ))}
      </div>

      <article className="border border-slate-200 bg-white">
        {/* thick navy header: giant 7 + THINGS (concept B), the edition under it, Concept A's red issue badge */}
        <header style={{ background: NAVY }} className="px-6 py-6">
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-end gap-3">
              <span className="font-black leading-[0.8] text-white" style={{ fontSize: 104, letterSpacing: '-0.04em' }}>7</span>
              <div className="pb-1">
                <p className="text-4xl font-black uppercase leading-none tracking-tight text-white">Things</p>
                <div className="mt-2 h-[3px] w-full" style={{ background: RED }} />
                <p className="mt-2 text-xs font-bold uppercase tracking-[0.25em] text-slate-300">{ed.label}</p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div style={{ background: RED }} className="ml-auto w-fit px-3 py-2 text-center text-white">
                <p className="text-[9px] font-bold uppercase tracking-widest leading-tight">No.</p>
                <p className="text-3xl font-black leading-none tabular-nums">{ed.issue}</p>
              </div>
              <p className="mt-2 text-[11px] font-medium text-slate-400">{ed.date}</p>
            </div>
          </div>
        </header>

        {/* the article's title */}
        <h2 className="border-b border-slate-200 px-6 py-4 text-xl font-black leading-snug text-slate-900">{ed.title}</h2>

        {/* the 7 things: Concept A's red numbered items with Read more */}
        <ol className="divide-y divide-slate-100">
          {ed.items.map((it, i) => {
            const isOpen = open === i
            return (
              <li key={i} className="flex gap-4 px-6 py-4">
                <span style={{ background: RED }} className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center text-sm font-black text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold leading-snug text-slate-900">{it.headline}</p>
                  {it.stats && <p className="mt-1 flex flex-wrap gap-1.5">{it.stats.map(s => <span key={s} className="bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{s}</span>)}</p>}
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{it.preview}</p>
                  {isOpen && <p className="mt-2 border-l-2 pl-3 text-sm leading-relaxed text-slate-700" style={{ borderColor: RED }}>{it.full}</p>}
                  <button onClick={() => setOpen(isOpen ? null : i)} className="mt-1.5 text-xs font-semibold" style={{ color: RED }}>{isOpen ? '▲ Less' : '▼ Read more'}</button>
                </div>
              </li>
            )
          })}
        </ol>
      </article>
    </div>
  )
}
