'use client'
// A 7 Things edition as a reader sees it (Kyle 2026-12-07, 7 Things Hub): the approved 7 Things header with the
// edition's title where "Preseason Rankings" was (From Yesterday, or a blank edition's own title), the day it posts and
// its No.; then a tab per section / group; each tab's 7 things, numbered in Kyle's order; then that tab's Daily Report
// (the Snap Shot rows he checked, under their table names and column headers). In week 1 a small button in the header,
// under the No. box, leads to the Preseason Rankings (Insight → Rankings). Mock first (the Aesthetic Tool) until Kyle approves.
import Link from 'next/link'
import { useState, type CSSProperties } from 'react'
import { SevenThingsHeader } from './SevenThingsCard'
import { RANK_NAVY, RANK_RED, Tabs } from './RankingLists'
import type { PublicEdition, Report } from '@/lib/sevenThingsShared'

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function DailyReport({ report, mobile }: { report: Report; mobile?: boolean }) {
  if (!report.tables.length) return null
  return (
    <section className={mobile ? 'px-4 pb-4' : 'px-6 pb-6'}>
      <div className="mb-3 flex items-center gap-2">
        <span className="h-[3px] w-6" style={{ background: RANK_RED }} />
        <h3 className="text-sm font-black uppercase tracking-[0.2em]" style={{ color: RANK_NAVY }}>Daily Report</h3>
      </div>
      <div className="space-y-4">
        {report.tables.map(t => (
          <div key={t.panel} className="border border-slate-200">
            <p className="px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white" style={{ background: RANK_NAVY }}>{t.panel}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    {t.headers.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-0">
                      {r.map((c, j) => <td key={j} className="whitespace-nowrap px-3 py-1 text-slate-800">{c || '—'}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function SevenThingsEdition({ edition, gender, mobile, font, preseasonButton }: {
  edition: PublicEdition; gender: 'M' | 'F'; mobile?: boolean; font: string; preseasonButton?: boolean
}) {
  const tabs = edition.tabs
  const [active, setActive] = useState(tabs[0]?.key ?? '')
  const tab = tabs.find(t => t.key === active) ?? tabs[0]
  const num: CSSProperties = { fontFamily: font, background: RANK_RED }
  const pad = mobile ? 'px-4' : 'px-6'
  return (
    <article className="min-w-0 max-w-full overflow-hidden border border-slate-200 bg-white">
      {/* week 1: a small Preseason Rankings button in the header, under the No. box (Kyle 2026-12-07) */}
      <SevenThingsHeader label={edition.title} issue={edition.issue ?? 0} date={fmtDate(edition.date)} font={font} mobile={mobile}
        under={preseasonButton ? (
          <Link href={`/${gender === 'F' ? 'girls' : 'boys'}/insight/rankings`} className="inline-block whitespace-nowrap border border-white/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white hover:bg-white hover:text-slate-900">
            Preseason Rankings →
          </Link>
        ) : undefined} />
      {tabs.length > 1 && (
        <div className={`border-b border-slate-200 ${mobile ? 'px-3 py-3' : 'px-6 py-4'}`}>
          <Tabs items={tabs.map(t => ({ key: t.key, label: t.label }))} active={tab?.key ?? ''} onPick={setActive} />
        </div>
      )}
      {!tab ? <p className={`${pad} py-6 text-sm text-slate-400`}>Nothing here yet.</p> : <>
        {tab.things.length ? (
          <ol className="divide-y divide-slate-100">
            {tab.things.map((html, i) => (
              <li key={i} className={`flex ${mobile ? 'gap-3 px-4 py-3' : 'gap-4 px-6 py-3'}`}>
                <span style={num} className={`mt-0.5 flex ${mobile ? 'h-7 w-7 text-sm' : 'h-8 w-8 text-base'} shrink-0 items-center justify-center text-white`}>{i + 1}</span>
                {/* the hub saves only bold / underline / strike-through / highlight tags (cleanHtml in src/lib/sevenThings.ts) */}
                <div className={`seven-thing min-w-0 flex-1 ${mobile ? 'text-sm' : 'text-base'} leading-snug text-slate-900`} dangerouslySetInnerHTML={{ __html: html }} />
              </li>
            ))}
          </ol>
        ) : <p className={`${pad} py-6 text-sm text-slate-400`}>Nothing here yet.</p>}
        {tab.report && <div className="border-t border-slate-200 pt-4"><DailyReport report={tab.report} mobile={mobile} /></div>}
      </>}
      <style>{`.seven-thing mark{background:#fde047;padding:0 2px}.seven-thing s{text-decoration-thickness:2px}`}</style>
    </article>
  )
}
