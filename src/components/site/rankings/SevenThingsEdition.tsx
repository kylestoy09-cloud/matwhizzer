'use client'
import { DEFAULT_AUTHOR, ordinals, reportTitle } from '@/lib/sevenThingsShared'
import { RankHover } from '@/components/site/RankHover'
// A 7 Things edition as a reader sees it (Kyle 2026-12-07, 7 Things Hub): the approved 7 Things header with the
// edition's title where "Preseason Rankings" was (From Yesterday, or a blank edition's own title), the day it posts and
// its No.; then a tab per section / group; each tab's 7 things, numbered in Kyle's order; then that tab's Daily Report
// (the Snap Shot rows he checked, under their table names and column headers). In week 1 a small button in the header,
// under the No. box, leads to the Preseason Rankings (Insight → Rankings). Mock first (the Aesthetic Tool) until Kyle approves.
import Link from 'next/link'
import { useEffect, useState, type CSSProperties } from 'react'
import { SevenThingsHeader, type DatePick } from './SevenThingsCard'
import { RANK_NAVY, RANK_RED, Tabs } from './RankingLists'
import type { PublicEdition, Report } from '@/lib/sevenThingsShared'
import { SevenListButton } from '@/components/site/SevenThingsList'
import { TournamentReportView } from '@/components/insight/TournamentReportView'
import type { DayTournaments } from '@/lib/tournamentReportShared'

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

// onPick (the 7 Things Hub only, Kyle 2026-12-10): a line, or a whole table, clicked — its people go to the chosen box
export function DailyReport({ report, mobile, bare, onPick }: { report: Report; mobile?: boolean; bare?: boolean; onPick?: (rows: { headers: string[]; cells: string[] }[], what: string) => void }) {   // bare: on its own tab, no heading
  if (!report.tables.length) return null
  return (
    <section className={mobile ? 'px-4 pb-4' : 'px-6 pb-6'}>
      {!bare && <div className="mb-3 flex items-center gap-2">
        <span className="h-[3px] w-6" style={{ background: RANK_RED }} />
        <h3 className="text-sm font-black uppercase tracking-[0.2em]" style={{ color: RANK_NAVY }}>Daily Report</h3>
      </div>}
      <div className="space-y-4">
        {report.tables.map(t => (
          <div key={t.panel} className="border border-slate-200">
            <p className="flex items-center px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white" style={{ background: RANK_NAVY }}>{reportTitle(t.panel)}
              {onPick && <button onClick={() => onPick(t.rows.map(cells => ({ headers: t.headers, cells })), reportTitle(t.panel))} title="Everyone in this table → the chosen box" className="ml-auto border border-white/60 px-1.5 py-0.5 text-[10px] font-bold normal-case tracking-normal hover:bg-white hover:text-slate-900">+ all</button>}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    {t.headers.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r, i) => (
                    <tr key={i} onClick={onPick ? () => onPick([{ headers: t.headers, cells: r }], `${reportTitle(t.panel)} line`) : undefined} title={onPick ? 'This line\'s people → the chosen box' : undefined}
                      className={`border-b border-slate-100 last:border-0 ${onPick ? 'cursor-pointer hover:bg-amber-50' : ''}`}>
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

// tournamentData: the hub's preview hands the Tournament Report over; on the site it is loaded when the tab is opened
export function SevenThingsEdition({ edition, gender, mobile, font, preseasonButton, datePick, byline, tournamentData }: {
  edition: PublicEdition; gender: 'M' | 'F'; mobile?: boolean; font: string; preseasonButton?: boolean; datePick?: DatePick; byline?: string; tournamentData?: DayTournaments | null
}) {
  const tabs = edition.tabs
  const [active, setActive] = useState(tabs[0]?.key ?? '')
  const tab = tabs.find(t => t.key === active) ?? tabs[0]
  // under the header: Article (always, first) | Daily Report; with sections, each section tab has its own pair (Kyle 2026-12-08)
  const [view, setView] = useState<'article' | 'report' | 'tournaments'>('article')
  const pickSection = (k: string) => { setActive(k); setView('article') }
  // the match day's Tournament Report (Kyle 2026-12-16: "if a day has duals and tournaments - that daily report should
  // have the regular report and the tournament report inside that article"): a third tab, on the edition's first
  // section (the whole state's); read when it is first opened
  const hasT = !!edition.tournaments && tab?.key === tabs[0]?.key
  const [tData, setTData] = useState<DayTournaments | null | 'failed'>(tournamentData ?? null)
  useEffect(() => {
    if (view !== 'tournaments' || !hasT || tData || !edition.covers) return
    let stop = false
    fetch(`/api/seven-things/tournaments?g=${gender}&date=${edition.covers}`).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(j => { if (!stop) setTData(j as DayTournaments) }).catch(() => { if (!stop) setTData('failed') })
    return () => { stop = true }
  }, [view, hasT, tData, edition.covers, gender])
  const shownView = view === 'tournaments' && hasT ? 'tournaments' : view === 'report' && tab?.report?.tables.length ? 'report' : 'article'
  const num: CSSProperties = { fontFamily: font, background: RANK_RED }
  const pad = mobile ? 'px-4' : 'px-6'
  // the rankings hover on every tagged name (Kyle 2026-12-10, approved from the mock: "ship it")
  return (
    <RankHover gender={gender}>
    <article className="min-w-0 max-w-full overflow-hidden border border-slate-200 bg-white">
      {/* week 1: a small Preseason Rankings button in the header, under the No. box (Kyle 2026-12-07) */}
      <SevenThingsHeader label={edition.title} issue={edition.issue ?? 0} date={fmtDate(edition.date)} font={font} mobile={mobile} datePick={datePick} byline={byline ?? `- ${edition.author || DEFAULT_AUTHOR}`}
        under={preseasonButton ? (
          <Link href={`/${gender === 'F' ? 'girls' : 'boys'}/insight/rankings`} className="inline-block whitespace-nowrap border border-white/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white hover:bg-white hover:text-slate-900">
            Preseason Rankings →
          </Link>
        ) : undefined} />
      {tabs.length > 1 && (
        <div className={`border-b border-slate-200 ${mobile ? 'px-3 py-3' : 'px-6 py-4'}`}>
          <Tabs items={tabs.map(t => ({ key: t.key, label: t.label }))} active={tab?.key ?? ''} onPick={pickSection} />
        </div>
      )}
      {tab && (
        <div className={`border-b border-slate-200 ${mobile ? 'px-3 py-2' : 'px-6 py-3'}`}>
          <Tabs small items={[{ key: 'article', label: 'Article' }, ...(tab.report?.tables.length ? [{ key: 'report', label: 'Daily Report' }] : []), ...(hasT ? [{ key: 'tournaments', label: 'Tournament Report' }] : [])]} active={shownView} onPick={k => setView(k as 'article' | 'report' | 'tournaments')} />
        </div>
      )}
      {!tab ? <p className={`${pad} py-6 text-sm text-slate-400`}>Nothing here yet.</p> : shownView === 'tournaments' ? (
        tData && tData !== 'failed' ? <TournamentReportView g={gender} data={tData.data} settings={tData.settings} />
          : <p className={`${pad} py-6 text-sm text-slate-400`}>{tData === 'failed' ? 'The Tournament Report could not be loaded. Try again in a minute.' : 'Loading the Tournament Report…'}</p>
      ) : shownView === 'report' && tab.report ? (
        <div className="pt-4"><DailyReport report={tab.report} mobile={mobile} bare /></div>
      ) : <>
        {tab.things.length ? (
          <ol className="divide-y divide-slate-100">
            {tab.things.map((html, i) => (
              <li key={i} className={`flex ${mobile ? 'gap-3 px-4 py-3' : 'gap-4 px-6 py-3'}`}>
                <span style={num} className={`mt-0.5 flex ${mobile ? 'h-7 w-7 text-sm' : 'h-8 w-8 text-base'} shrink-0 items-center justify-center text-white`}>{i + 1}</span>
                {/* the hub saves only bold / underline / strike-through / highlight tags (cleanHtml in src/lib/sevenThings.ts); publicShape adds the #tag profile links */}
                <div className="min-w-0 flex-1">
                  {html && <div className={`seven-thing ${mobile ? 'text-sm' : 'text-base'} leading-snug text-slate-900`} dangerouslySetInnerHTML={{ __html: ordinals(html) }} />}
                  {/* the box's pictures (Kyle 2026-12-18): one runs the column's width, more sit two across; each opens full size */}
                  {(tab.photos?.[i]?.length ?? 0) > 0 && (
                    <div className={`${html ? 'mt-2' : ''} grid gap-2 ${tab.photos![i].length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      {tab.photos![i].map(p => (
                        <figure key={p.url} className="min-w-0">
                          <a href={p.url} target="_blank" rel="noopener noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.url} alt={p.caption ?? ''} loading="lazy" className={`w-full border border-slate-200 object-cover ${tab.photos![i].length > 1 ? 'aspect-[4/3]' : 'max-h-[460px]'}`} />
                          </a>
                          {p.caption && <figcaption className="mt-0.5 text-xs leading-snug text-slate-500">{p.caption}</figcaption>}
                        </figure>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : <p className={`${pad} py-6 text-sm text-slate-400`}>Nothing here yet.</p>}
      </>}
      {/* the 7 Things List (Kyle 2026-12-09): "Sign up for the 7 Things List" */}
      <SevenListButton gender={gender} />
      <style>{`.seven-thing mark{background:#fde047;padding:0 2px}.seven-thing sup.ord{font-size:.6em;vertical-align:super;line-height:0;margin-left:1px}.seven-thing s{text-decoration-thickness:2px}.seven-thing a.tag-link{color:inherit;font-weight:700;text-decoration:underline;text-decoration-color:#94a3b8;text-underline-offset:2px}.seven-thing a.tag-link:hover{text-decoration-color:currentColor}.seven-thing a.meet-link{color:#1d4ed8;text-decoration:underline;text-underline-offset:2px}`}</style>
    </article>
    </RankHover>
  )
}
