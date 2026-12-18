'use client'
import type { SnapshotTotals } from '@/lib/snapshot/totals'
// 7 Things Hub (Kyle 2026-12-07; replaces the Article Hub). Two tabs:
//   Article       two sub-tabs, one draft at a time ("using one turns off the other"):
//                   From Yesterday  standard: the match day, the sections (each on unless made silent), a State tab (off),
//                                   every tab with its Daily Report
//                   Blank           a title, any State / section / group / district / region / county / conference tabs,
//                                   each with its report on or off
//                 each tab: 7 text boxes (spell check; bold, underline, strike-through, highlight) ranked with ▲ ▼
//                 Save, Publish (live right away), Preview (as the page shows it)
//                 Autosave (Kyle 2026-12-10: "i need automatic saving"): a draft, or a published one not out yet, saves itself
//                 2 seconds after typing stops; a live edition still waits for Save (half-typed words would go public)
//   Daily Report  a tab for every article tab with its report on: that tab's Snap Shot with a checkbox on every line;
//                 Complete Report freezes the checked lines (with their tables' headers) and shows the live version
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { PickablePanels, PickableSection } from '@/app/admin/[side]/snapshot/SnapshotClient'
import { weekName } from '@/lib/challenge'
import { DualPredictionsClient } from '@/app/admin/[side]/hammer-scores/config/DualPredictionsClient'
import type { SeasonHighsBundle, TournamentsData } from '@/lib/snapshot/types'
import { DailyReport, SevenThingsEdition } from '@/components/site/rankings/SevenThingsEdition'
import { RankHover as SiteRankHover } from '@/components/site/RankHover'
import { useSiteLook } from '@/components/site/SiteLookProvider'
import { fontStack } from '@/lib/siteLook'
import type { SectionData } from '@/lib/snapshot/types'
import { applyRank, boxText, buildReport, DEFAULT_AUTHOR, fmtEastern, hashSpots, markTagHtml, markTags, meetMarkHtml, plain, rankKey, rankLabel, rankPhrases, statsLine, STATS_VERSIONS, tagForSpot, tagHref, tagRef, tagText, THINGS, withoutMarkTags, type BoxTag, type DayTotals, type TagRank, type Edition, type Pick, type PublicEdition, type Report, type Tab, type TabOptions, MAX_PHOTOS, type Photo } from '@/lib/sevenThingsShared'
import type { PeopleMatch, PeopleSchool, PeopleWrestler, TagHit } from '@/lib/sevenThings'

// the click-to-tag list under a box (Kyle 2026-12-10): the people in the Daily Report lines clicked for it
type People = { schools: PeopleSchool[]; wrestlers: PeopleWrestler[]; matches?: PeopleMatch[]; from: string[] }

import { TournamentReportView } from '@/components/insight/TournamentReportView'
import { TR_SECTIONS, type DayTournaments, type TournamentReportData, type TRSettings } from '@/lib/tournamentReportShared'
type Listed = { id: string; kind: string; title: string; covers_date: string | null; publish_at: string; issue: number | null; status: string }
type MatchDay = { date: string; duals: number; tournaments: number }
type HubData = { draft: Edition | null; editions: Listed[]; options: TabOptions; now: string; days?: MatchDay[] }

const API = '/api/admin/seven-things'
const todayEt = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
/** yesterday in Eastern time: From Yesterday's match day starts here (Kyle 2026-12-08) */
const yesterdayEt = () => new Date(Date.parse(`${todayEt()}T12:00:00Z`) - 864e5).toISOString().slice(0, 10)
const btn = 'px-3 py-1.5 text-sm font-semibold border transition-colors disabled:opacity-40'
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? `Failed (${r.status})`)
  return j as T
}

// matchDay: opened from the Season dashboard's "7 Things · From Yesterday" task (Kyle 2026-12-10): starts on From Yesterday
// with that match day filled in
export function SevenThingsHubClient({ gender, matchDay }: { gender: 'M' | 'F'; matchDay?: string }) {
  const [hub, setHub] = useState<HubData | null>(null)
  const [ed, setEd] = useState<Edition | null>(null)          // the edition open in the workspace
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [top, setTop] = useState<'article' | 'report' | 'weekly' | 'tournaments'>('article')
  const [sub, setSub] = useState<'from_yesterday' | 'custom'>('from_yesterday')
  const [preview, setPreview] = useState<PublicEdition | null>(null)
  const [previewT, setPreviewT] = useState<DayTournaments | null>(null)   // the previewed edition's Tournament Report
  const [emailPreview, setEmailPreview] = useState<EmailPreview | null>(null)   // the 7 Things List email (Kyle 2026-12-09, testing)
  const [articleTab, setArticleTab] = useState<string | null>(null)   // the Article tab open; kept while on the Daily Report (Kyle 2026-12-08: coming back looked like the boxes were gone)

  const refresh = useCallback(async (open?: Edition | null) => {
    const r = await fetch(`${API}?gender=${gender}`)
    const j = await r.json()
    if (!r.ok) { setErr(j.error ?? 'Load failed'); return }
    setHub(j)
    const next = open !== undefined ? open : j.draft
    setEd(next); setDirty(false)
    if (next) setSub(next.kind)
  }, [gender])
  useEffect(() => { refresh() }, [refresh])

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr(null); setMsg(null)
    try { await f() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
    setBusy(false)
  }
  const patchEd = (f: (e: Edition) => Edition) => { setEd(e => (e ? f(e) : e)); setDirty(true); verRef.current++ }
  // autosave: each edit bumps the version; a save that finishes with no newer edit clears "unsaved changes". The open
  // edition isn't replaced by the server's copy (the box being typed in would lose its cursor)
  const verRef = useRef(0)
  const savingRef = useRef(false)
  const [autoTick, setAutoTick] = useState(0)
  const [autoState, setAutoState] = useState<{ ok: boolean; at: string } | null>(null)
  const autoOk = !!ed && (ed.status === 'draft' || !(ed.publish_at && new Date(ed.publish_at) <= new Date()))
  useEffect(() => {
    if (!ed || !dirty || !autoOk || busy) return
    const t = setTimeout(async () => {
      if (savingRef.current) return
      savingRef.current = true
      const v = verRef.current, id = ed.id
      try {
        await call({ gender, action: 'save', id, title: ed.title, author: ed.author ?? DEFAULT_AUTHOR, photos: ed.photos ?? [], covers_date: ed.covers_date, tabs: ed.tabs })
        if (verRef.current === v) setEd(cur => { if (cur?.id === id) setDirty(false); return cur })
        setAutoState({ ok: true, at: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) })
      } catch {
        setAutoState({ ok: false, at: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })
      } finally {
        savingRef.current = false
        if (verRef.current !== v) setAutoTick(n => n + 1)   // typed while it saved: go again
      }
    }, 2000)
    return () => clearTimeout(t)
  }, [ed, dirty, autoOk, busy, gender, autoTick])
  // leaving with unsaved words: the browser asks first
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const patchTab = (key: string, f: (t: Tab) => Tab) => patchEd(e => ({ ...e, tabs: e.tabs.map(t => (t.key === key ? f(t) : t)) }))
  // a W box changed from This Week's Report (already saved there): the open edition follows, without "unsaved changes"
  const syncWeekly = (edition: string, pick: string, on: boolean) => setEd(e => (e && e.id === edition ? { ...e, tabs: e.tabs.map(t => ({ ...t, picks: t.picks.flatMap(p => {
    if (p.id !== pick) return [p]
    if (!on && p.daily === false) return []
    const { weekly: _w, ...rest } = p
    return [on ? { ...rest, weekly: true } : rest]
  }) })) } : e))

  /** save; `complete` = the tab whose checked lines become its report (true) or whose report is cleared (null) */
  const save = (complete?: { key: string; report: true | null }) => run(async () => {
    if (!ed) return
    const tabs = ed.tabs.map(t => (complete && t.key === complete.key ? { ...t, report: complete.report } : t))
    const { edition } = await call<{ edition: Edition }>({ gender, action: 'save', id: ed.id, title: ed.title, author: ed.author ?? DEFAULT_AUTHOR, photos: ed.photos ?? [], covers_date: ed.covers_date, tabs })
    setEd(edition); setDirty(false); setMsg(complete ? (complete.report ? 'Report completed.' : 'Report cleared.') : 'Saved.')
  })

  const start = (kind: 'from_yesterday' | 'custom', covers: string) => run(async () => {
    const { edition } = await call<{ edition: Edition }>({ gender, action: 'start', kind, covers_date: covers })
    await refresh(edition)
  })

  const publish = () => run(async () => {
    if (!ed) return
    if (dirty) await call({ gender, action: 'save', id: ed.id, title: ed.title, author: ed.author ?? DEFAULT_AUTHOR, photos: ed.photos ?? [], covers_date: ed.covers_date, tabs: ed.tabs })
    if (!confirm('Publish this 7 Things? It goes on the site right away.')) return
    const { edition } = await call<{ edition: Edition }>({ gender, action: 'publish', id: ed.id })
    await refresh(edition)
    setMsg(`Published — No. ${edition.issue} is live.`)
  })

  const openPreview = (id: string) => run(async () => {
    if (ed && id === ed.id && dirty) await save()
    const r = await fetch(`${API}?gender=${gender}&preview=${id}`)
    const j = await r.json()
    if (!r.ok) throw new Error(j.error ?? 'Preview failed')
    setPreviewT(j.tournaments ?? null); setPreview(j.edition)
  })

  // the 7 Things List (Kyle 2026-12-09, testing): the email as fans get it, a test to yourself, the edition to the list
  const openEmail = (id: string) => run(async () => {
    if (ed && id === ed.id && dirty) await save()
    const r = await fetch(`/api/admin/seven-things/email?gender=${gender}&id=${id}`)
    const j = await r.json()
    if (!r.ok) throw new Error(j.error ?? 'Email preview failed')
    setEmailPreview({ ...j, id })
  })
  const emailAction = (id: string, action: 'test' | 'send') => run(async () => {
    if (action === 'send' && !confirm('Send this edition to everyone on the list it goes to? Anyone already sent it is skipped.')) return
    const r = await fetch('/api/admin/seven-things/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, id, action }) })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error ?? 'Send failed')
    setMsg(action === 'test' ? `Test sent to ${j.to}.` : `Sent to ${j.sent}${j.failed ? `, ${j.failed} failed` : ''}${j.skipped ? ` (${j.skipped} already had it)` : ''}.`)
  })

  if (!hub) return <p className="text-sm text-slate-500">{err ?? 'Loading…'}</p>
  const draft = hub.draft
  const editingPublished = !!ed && ed.status === 'scheduled'
  const live = !!ed?.publish_at && new Date(ed.publish_at) <= new Date()

  return (
    <RankHover gender={gender}><SiteRankHover gender={gender}>
      {/* Article | Daily Report */}
      <div className="mb-4 flex border-b border-slate-200">
        {([['article', 'Article'], ['report', 'Daily Report'], ['weekly', 'Weekly Report'], ['tournaments', 'Tournament Report']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTop(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${top === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>

      {err && <p className="mb-3 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      {msg && <p className="mb-3 border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{msg}</p>}

      {/* what's open */}
      {ed && (
        <div className="mb-4 flex flex-wrap items-center gap-2 border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <span className="font-semibold text-slate-800">{ed.title || 'Untitled'}</span>
          <span className="text-slate-500">
            {ed.status === 'draft' ? 'Draft' : live ? `Live — No. ${ed.issue}` : `Published — No. ${ed.issue}, goes out ${fmtEastern(ed.publish_at!)}`}
            {dirty ? (autoOk ? ' · saving…' : ' · unsaved changes (live: click Save)') : autoState?.ok ? ` · saved ${autoState.at}` : ''}
            {autoState && !autoState.ok && dirty && <span className="ml-1 font-semibold text-red-700">autosave failed — click Save</span>}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button disabled={busy || !dirty} onClick={() => save()} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Save</button>
            <button disabled={busy} onClick={() => openPreview(ed.id)} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Preview</button>
            <button disabled={busy} onClick={() => openEmail(ed.id)} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Email</button>
            {ed.status === 'draft' && <button disabled={busy} onClick={publish} className={`${btn} border-blue-700 bg-blue-600 text-white hover:bg-blue-500`}>Publish</button>}
            {editingPublished && (
              <button disabled={busy} title={live ? 'Off the site and back to a draft you can fix and publish again' : undefined}
                onClick={() => { if (!live || confirm('Take this edition off the site? It becomes the open draft again, and the editions after it move up a number.')) run(async () => { const { edition } = await call<{ edition: Edition }>({ gender, action: 'unpublish', id: ed.id }); await refresh(edition) }) }}
                className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>{live ? 'Take down (back to draft)' : 'Unpublish'}</button>
            )}
            {editingPublished && (
              <button disabled={busy} onClick={() => { if (confirm(`Delete "${ed.title || 'From Yesterday'}"${ed.issue ? ` (No. ${ed.issue})` : ''}? It comes off the site and out of the hub. The editions after it move up a number.`)) run(async () => { await call({ gender, action: 'delete', id: ed.id }); await refresh(null) }) }}
                className={`${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`}>Delete</button>
            )}
            {editingPublished && <button disabled={busy} onClick={() => refresh(null)} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Close</button>}
            {ed.status === 'draft' && (
              <button disabled={busy} onClick={() => { if (confirm('Throw this draft away? Its boxes and report picks are deleted.')) run(async () => { await call({ gender, action: 'discard', id: ed.id }); await refresh(null) }) }}
                className={`${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`}>Discard draft</button>
            )}
          </div>
        </div>
      )}

      {top === 'article' ? (
        <>
          <MatchDays days={hub.days ?? []} editions={hub.editions} draft={draft} openDate={ed?.kind === 'from_yesterday' ? ed.covers_date : null} busy={busy} onStart={d => { setSub('from_yesterday'); start('from_yesterday', d) }} />
          {/* From Yesterday | Blank — one draft at a time */}
          <div className="mb-4 flex gap-1">
            {([['from_yesterday', 'From Yesterday'], ['custom', 'Blank']] as const).map(([k, l]) => {
              const locked = !!draft && draft.kind !== k && !editingPublished
              return (
                <button key={k} disabled={locked} onClick={() => setSub(k)} title={locked ? `The ${draft!.kind === 'custom' ? 'blank' : 'From Yesterday'} draft is open — publish or discard it first` : undefined}
                  className={`border px-3 py-1 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${sub === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{l}</button>
              )
            })}
          </div>
          {!ed || (ed.kind !== sub) ? (
            draft ? <p className="text-sm text-slate-500">The {draft.kind === 'custom' ? 'blank' : 'From Yesterday'} draft is open. Publish or discard it to start another.</p>
              : <StartPanel key={sub} kind={sub} busy={busy} onStart={start} day0={sub === 'from_yesterday' ? matchDay : undefined} />
          ) : (
            <Workspace gender={gender} ed={ed} options={hub.options} days={hub.days ?? []} patchEd={patchEd} patchTab={patchTab} active={articleTab} setActive={setArticleTab} />
          )}
          <Published editions={hub.editions} openId={ed?.id} onOpen={id => run(async () => {
            const r = await fetch(`${API}?gender=${gender}&id=${id}`); const j = await r.json()
            if (!r.ok) throw new Error(j.error); setEd(j.edition); setSub(j.edition.kind); setDirty(false)
          })} onPreview={openPreview} />
        </>
      ) : top === 'weekly' ? <WeeklyTab gender={gender} /> : top === 'tournaments' ? (
        ed ? <TournamentTab key={`${ed.id}-${ed.covers_date}`} gender={gender} ed={ed} />
          : <p className="text-sm text-slate-500">Open an edition first (start one, or Edit one from the Published list): its match day&apos;s Tournament Report shows up here.</p>
      ) : (
        ed ? <ReportTab ed={ed} gender={gender} patchTab={patchTab} onComplete={(key, report) => save({ key, report })} busy={busy} dirty={dirty} onSave={() => save()} onWeekly={syncWeekly} />
          : <p className="text-sm text-slate-500">Start an article first: its tabs with a report on show up here.</p>
      )}

      {preview && <PreviewModal edition={preview} tournaments={previewT} gender={gender} onClose={() => setPreview(null)} />}
      {emailPreview && <EmailModal email={emailPreview} busy={busy} canSend={ed?.id === emailPreview.id ? ed.status === 'scheduled' : true}
        onTest={() => emailAction(emailPreview.id, 'test')} onSend={() => emailAction(emailPreview.id, 'send')} onClose={() => setEmailPreview(null)} />}
    </SiteRankHover></RankHover>
  )
}

/** The match days (Kyle 2026-12-16: "im getting confused on what days matches are included since im late on reports — we
 *  need a way to differentiate"): every day with a dual or tournament on file, newest first, and where its From
 *  Yesterday stands: published (its No. and the day it went out), the open draft, or nothing yet with a Start button. */
function MatchDays({ days, editions, draft, openDate, busy, onStart }: { days: MatchDay[]; editions: Listed[]; draft: Edition | null; openDate: string | null; busy: boolean; onStart: (date: string) => void }) {
  const [all, setAll] = useState(false)
  if (!days.length) return null
  const fy = editions.filter(e => e.kind === 'from_yesterday')
  const missing = days.filter(d => !fy.some(e => e.covers_date === d.date) && !(draft?.kind === 'from_yesterday' && draft.covers_date === d.date)).length
  const shown = all ? days : days.slice(0, 10)
  return (
    <div className="mb-4 border border-slate-200">
      <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 text-xs">
        <b className="text-sm text-slate-800">Match days</b>
        <span className="text-slate-500">{missing ? `${missing} with no From Yesterday` : 'every match day has a From Yesterday'}</span>
        {days.length > 10 && <button className="ml-auto text-blue-700 underline" onClick={() => setAll(!all)}>{all ? 'Show the last 10' : `Show all ${days.length}`}</button>}
      </div>
      <table className="w-full text-sm">
        <tbody>
          {shown.map(d => {
            const pub = fy.find(e => e.covers_date === d.date)
            const isDraft = draft?.kind === 'from_yesterday' && draft.covers_date === d.date
            return (
              <tr key={d.date} className={`border-t border-slate-100 ${openDate === d.date ? 'bg-blue-50' : ''}`}>
                <td className="px-3 py-1 font-semibold text-slate-800 whitespace-nowrap">{fmtDay(d.date)}</td>
                <td className="px-3 py-1 text-slate-600 whitespace-nowrap">{d.duals} {d.duals === 1 ? 'dual' : 'duals'}{d.tournaments ? ` · ${d.tournaments} ${d.tournaments === 1 ? 'tournament' : 'tournaments'}` : ''}</td>
                <td className="px-3 py-1">
                  {pub ? <span className="text-slate-600"><span className="bg-green-100 px-1.5 text-xs font-semibold text-green-800">No. {pub.issue}</span> went out {fmtEastern(pub.publish_at)}</span>
                    : isDraft ? <span className="bg-amber-100 px-1.5 text-xs font-semibold text-amber-800">Draft open</span>
                    : <>
                        <span className="bg-red-100 px-1.5 text-xs font-semibold text-red-800">Not written</span>
                        <button disabled={busy || !!draft} onClick={() => onStart(d.date)} title={draft ? 'A draft is open: publish or discard it first' : undefined} className="ml-2 text-xs text-blue-700 underline disabled:text-slate-400 disabled:no-underline">Start From Yesterday for this day</button>
                      </>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function StartPanel({ kind, busy, onStart, day0 }: { kind: 'from_yesterday' | 'custom'; busy: boolean; onStart: (k: 'from_yesterday' | 'custom', covers: string) => void; day0?: string }) {
  const [day, setDay] = useState(day0 ?? (kind === 'from_yesterday' ? yesterdayEt() : todayEt()))
  return (
    <div className="border border-dashed border-slate-300 p-6 text-center">
      {kind === 'from_yesterday' ? <>
        <p className="mb-3 text-sm text-slate-600">From Yesterday covers one match day. It goes on the site as soon as you publish.</p>
        <label className="mr-2 text-sm font-semibold text-slate-700">Match day <input type="date" value={day} onChange={e => setDay(e.target.value)} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
        <span className="text-xs text-slate-500">posts {fmtDay(new Date(Date.parse(`${day}T12:00:00Z`) + 864e5).toISOString().slice(0, 10))} at noon</span>
      </> : <p className="mb-3 text-sm text-slate-600">A blank article: your title and any tabs. It goes on the site as soon as you publish.</p>}
      <div className="mt-4"><button disabled={busy} onClick={() => onStart(kind, day)} className={`${btn} border-blue-700 bg-blue-600 text-white hover:bg-blue-500`}>Start {kind === 'custom' ? 'a blank article' : 'From Yesterday'}</button></div>
    </div>
  )
}

function Workspace({ ed, gender, options, days, patchEd, patchTab, active: kept, setActive }: { ed: Edition; gender: 'M' | 'F'; options: TabOptions; days: MatchDay[]; patchEd: (f: (e: Edition) => Edition) => void; patchTab: (k: string, f: (t: Tab) => Tab) => void; active: string | null; setActive: (k: string) => void }) {
  const fy = ed.kind === 'from_yesterday'
  // the tab you were on; else the first one with writing in it; else the first one on
  const written = ed.tabs.find(t => t.things.some(x => x.replace(/<[^>]*>|&nbsp;/g, '').trim()))
  const active = kept && ed.tabs.some(t => t.key === kept) ? kept : written?.key ?? ed.tabs.find(t => t.on)?.key ?? ed.tabs[0]?.key ?? ''
  const tab = ed.tabs.find(t => t.key === active) ?? ed.tabs[0]
  const [addKind, setAddKind] = useState(options[0]?.kind ?? '')
  useEffect(() => { setBox(null) }, [tab?.key])
  const [addKey, setAddKey] = useState('')
  const kindOpts = options.find(o => o.kind === addKind)?.options.filter(o => !ed.tabs.some(t => t.key === o.key)) ?? []
  const draft = ed.status === 'draft'
  // the box being worked on (Kyle 2026-12-10: "i designate a thing, number 1, then i click one of the stats from the daily
  // report. this gives thing 1 all of the wrestlers from that stat… all the schools, and their mascots"); each box keeps
  // the people clicked for it while the hub is open
  const [box, setBox] = useState<number | null>(null)
  const [trays, setTrays] = useState<Record<string, People>>({})
  const [picking, setPicking] = useState<string | null>(null)
  const trayKey = (i: number) => `${tab?.key}:${i}`
  const pick = async (rows: { headers: string[]; cells: string[] }[], what: string) => {
    if (box === null || !tab) { setPicking('Pick a box first: click its number (1–7), then a line in the report.'); return }
    setPicking(`Finding the people in ${what}…`)
    try {
      const r = await fetch(`${API}/people`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, rows }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? 'Failed')
      setTrays(t => {
        const cur = t[trayKey(box)] ?? { schools: [], wrestlers: [], from: [] }
        const add = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter(x => !a.some(y => y.id === x.id))]
        return { ...t, [trayKey(box)]: { schools: add(cur.schools, j.schools ?? []), wrestlers: add(cur.wrestlers, j.wrestlers ?? []), matches: add(cur.matches ?? [], j.matches ?? []), from: [...cur.from, what] } }
      })
      setPicking(null)
    } catch (e) { setPicking(`Couldn't read that line: ${e instanceof Error ? e.message : String(e)}`) }
  }
  // the author line under the title (Kyle 2026-12-10): K. Stoy unless someone else wrote it; shows as "- K. Stoy"
  const authorBox = (
    <label className="text-slate-600">Author <input value={ed.author ?? DEFAULT_AUTHOR} onChange={e => patchEd(x => ({ ...x, author: e.target.value }))} placeholder={DEFAULT_AUTHOR} className="ml-1 w-36 border border-slate-300 px-2 py-1 text-sm" /></label>
  )

  // what this edition covers, said plainly (Kyle 2026-12-16: "im getting confused on what days matches are included")
  const dayOn = ed.covers_date ? days.find(x => x.date === ed.covers_date) : undefined
  const covers = ed.covers_date && (
    <div className={`border px-3 py-1.5 text-sm ${dayOn ? 'border-slate-300 bg-slate-50 text-slate-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
      <b>{fy ? 'Covers the matches of' : 'Report day:'} {fmtDay(ed.covers_date)}</b>
      {dayOn ? <span className="ml-2 text-slate-600">{dayOn.duals} {dayOn.duals === 1 ? 'dual' : 'duals'}{dayOn.tournaments ? ` · ${dayOn.tournaments} ${dayOn.tournaments === 1 ? 'tournament' : 'tournaments'}` : ''} on file. Only that day&apos;s matches are in its Snap Shot, Daily Report and starter draft.</span>
        : <span className="ml-2">No duals or tournaments are on file for this day{draft ? ': change the match day if this is the wrong one' : ''}.</span>}
    </div>
  )

  return (
    <div className="space-y-4">
      {covers}
      {fy ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="font-semibold text-slate-800">Title <input value={ed.title} onChange={e => patchEd(x => ({ ...x, title: e.target.value }))} placeholder="From Yesterday" className="ml-1 w-56 border border-slate-300 px-2 py-1 text-sm font-normal" /></label>
          <label className="text-slate-600">Match day <input type="date" disabled={!draft} value={ed.covers_date ?? ''} onChange={e => patchEd(x => ({ ...x, covers_date: e.target.value }))} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
          {authorBox}
          {ed.covers_date && <span className="text-xs text-slate-500">posts {fmtDay(new Date(Date.parse(`${ed.covers_date}T12:00:00Z`) + 864e5).toISOString().slice(0, 10))} at noon</span>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="font-semibold text-slate-800">Title <input value={ed.title} onChange={e => patchEd(x => ({ ...x, title: e.target.value }))} placeholder="The article's title" className="ml-1 w-80 border border-slate-300 px-2 py-1 text-sm" /></label>
          {authorBox}
          <label className="text-slate-600">Report day <input type="date" disabled={!draft} value={ed.covers_date ?? ''} onChange={e => patchEd(x => ({ ...x, covers_date: e.target.value }))} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
        </div>
      )}
      <ArticlePhotos list={ed.photos ?? []} gender={gender} locked={false} onChange={list => patchEd(x => ({ ...x, photos: list }))} />

      {/* the tabs: on / silent; blank adds and removes, and turns each report on or off */}
      <div className="border border-slate-200">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
          {ed.tabs.map(t => (
            <div key={t.key} className={`flex items-center gap-2 border px-2 py-1 text-sm ${t.key === tab?.key ? 'border-slate-900 bg-white' : 'border-slate-300 bg-white'}`}>
              <button onClick={() => setActive(t.key)} className={`font-semibold ${t.on ? 'text-slate-900' : 'text-slate-400 line-through'}`}>{t.label}</button>
              <label className="flex items-center gap-1 text-xs text-slate-500" title={fy && t.key !== 'state' ? 'Uncheck to make this section silent (no matches)' : 'Show this tab'}>
                <input type="checkbox" checked={t.on} onChange={e => patchTab(t.key, x => ({ ...x, on: e.target.checked }))} />
                {t.on ? 'on' : fy && t.key !== 'state' ? 'silent' : 'off'}
              </label>
              {!fy && <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={t.report_on} onChange={e => patchTab(t.key, x => ({ ...x, report_on: e.target.checked }))} />report</label>}
              {!fy && <button onClick={() => { if (confirm(`Remove the ${t.label} tab and its boxes?`)) patchEd(x => ({ ...x, tabs: x.tabs.filter(y => y.key !== t.key) })) }} className="text-xs text-red-600" title="Remove">✕</button>}
            </div>
          ))}
          {!fy && (
            <div className="flex items-center gap-1 text-sm">
              <select value={addKind} onChange={e => { setAddKind(e.target.value); setAddKey('') }} className="border border-slate-300 px-1 py-1 text-sm">
                {options.map(o => <option key={o.kind} value={o.kind}>{o.label}</option>)}
              </select>
              <select value={addKey} onChange={e => setAddKey(e.target.value)} className="max-w-56 border border-slate-300 px-1 py-1 text-sm">
                <option value="">Pick…</option>
                {kindOpts.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              <button disabled={!addKey} onClick={() => {
                const o = kindOpts.find(x => x.key === addKey); if (!o) return
                patchEd(x => ({ ...x, tabs: [...x.tabs, { key: o.key, label: o.label, on: true, things: Array.from({ length: THINGS }, () => ''), report_on: false, picks: [], report: null }] }))
                setActive(o.key); setAddKey('')
              }} className={`${btn} border-slate-300 bg-white py-1 hover:bg-slate-100`}>+ Add tab</button>
            </div>
          )}
        </div>
        {tab ? (
          // the article on the left, this tab's Daily Report on the right (Kyle 2026-12-09: "cut the article page in half
          // and add that updated report to the right side of the article work space")
          // each side scrolls on its own and the pair stays on screen (Kyle 2026-12-10: "i need to be able to scroll the report
          // side and the 7 things separately so that i can always see parts of the report and parts of 7 things")
          <div className="grid lg:sticky lg:top-0 lg:h-[calc(100vh-1rem)] lg:grid-cols-2 lg:divide-x lg:divide-slate-200">
            <div className="min-w-0 lg:overflow-y-auto">
              <StarterCard key={`st-${ed.id}-${tab.key}`} tab={tab} gender={gender} date={ed.covers_date}
                onFill={lines => patchTab(tab.key, t => {
                  const things = [...t.things]
                  for (const html of lines) { const i = things.findIndex(x => !plain(x)); if (i < 0) break; things[i] = html }
                  return { ...t, things }
                })} />
              <Boxes key={`${ed.id}-${tab.key}`} tab={tab} gender={gender} date={ed.covers_date} box={box} setBox={setBox}
                tray={i => trays[trayKey(i)] ?? null} clearTray={i => setTrays(t => { const n = { ...t }; delete n[trayKey(i)]; return n })}
                onChange={(things, tags) => patchTab(tab.key, t => ({ ...t, things, tags }))} />
            </div>
            <ReportSide graphicsHref={`/admin/${gender === 'F' ? 'girls' : 'boys'}/content/social-media?from=report&edition=${ed.id}`} tab={tab} box={box} note={picking} onPick={pick} />
          </div>
        ) : <p className="p-4 text-sm text-slate-400">Add a tab to start writing.</p>}
      </div>
    </div>
  )
}

/** the open tab's Daily Report beside its boxes: what goes out with the article — the completed report, or the checked
 *  lines if it hasn't been completed (the same rule as the public page) */
function ReportSide({ tab, box, note, onPick, graphicsHref }: { tab: Tab; box: number | null; note: string | null; graphicsHref?: string; onPick: (rows: { headers: string[]; cells: string[] }[], what: string) => void }) {
  const daily = tab.picks.filter(p => p.daily !== false)
  const report = tab.report_on ? tab.report ?? (daily.length ? buildReport(tab.picks) : null) : null
  const stale = !!tab.report && tab.report.tables.reduce((a, t) => a + t.rows.length, 0) !== daily.length
  return (
    <div className="min-w-0 border-t border-slate-200 lg:overflow-y-auto lg:border-t-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
        <b className="text-slate-800">{tab.label} · Daily Report</b>
        {tab.report_on && <span>{daily.length} line{daily.length === 1 ? '' : 's'} checked · {tab.report ? `completed ${new Date(tab.report.completed_at).toLocaleString()}` : 'not completed yet'}</span>}
        {stale && <span className="font-semibold text-amber-700">checked lines changed since — complete it again on the Daily Report tab</span>}
        {/* Kyle 2026-12-18: "let's link it from the daily report. once a daily report is run - they can choose stuff to add" */}
        {tab.report && graphicsHref && <a href={graphicsHref} target="_blank" rel="noopener" className="ml-auto font-semibold text-blue-700 underline">Make graphics from this report →</a>}
      </div>
      <p className={`border-b border-slate-100 px-3 py-1 text-xs ${note ? 'bg-amber-50 text-amber-900' : 'text-slate-500'}`}>
        {note ?? (box === null ? 'Click a box number (1–7) on the left, then a line here (or + all on a table): its wrestlers, schools and mascots show under that box to drop in.' : `Box ${box + 1} chosen — click a line (or + all) to add its people.`)}
      </p>
      {!tab.report_on ? <p className="p-4 text-sm text-slate-400">This tab&apos;s report is off.</p>
        : !report || !report.tables.length ? <p className="p-4 text-sm text-slate-400">No lines checked yet. Check them on the Daily Report tab and they show here.</p>
        : <div className="pt-3 text-[13px]"><DailyReport report={report} bare onPick={onPick} /></div>}
    </div>
  )
}

/** the 7 boxes, ranked: ▲ ▼ move a box (its tags go with it); the number is its place; under each box a card per #tag */
function Boxes({ tab, gender, date, box, setBox, tray, clearTray, onChange }: {
  tab: Tab; gender: 'M' | 'F'; date: string | null; box: number | null; setBox: (i: number | null) => void
  tray: (i: number) => People | null; clearTray: (i: number) => void; onChange: (things: string[], tags: BoxTag[][]) => void
}) {
  const tags = tab.things.map((_, i) => tab.tags?.[i] ?? [])
  const change = onChange
  // each box's "put this in where the cursor was" (RichBox registers it)
  const inserters = useRef<Record<number, (frag: string) => string | null>>({})
  const put = (i: number, frag: string, tag?: BoxTag) => {
    const html = inserters.current[i]?.(frag)
    if (html == null) return
    const n = [...tab.things], t = [...tags]; n[i] = html
    if (tag) t[i] = [...t[i].filter(x => !(x.mark && x.kind === tag.kind && x.id === tag.id)), tag]
    change(n, t)
  }
  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= tab.things.length) return
    const n = [...tab.things], t = [...tags]; [n[i], n[j]] = [n[j], n[i]]; [t[i], t[j]] = [t[j], t[i]]; change(n, t)
  }
  return (
    <div className="divide-y divide-slate-100">
      {!tab.on && <p className="bg-amber-50 px-3 py-1.5 text-xs text-amber-800">This tab is {tab.key === 'state' ? 'off' : 'silent'} — it won&apos;t show on the page, so its boxes are locked. Check its box above to write here.</p>}
      {tab.things.map((html, i) => (
        <div key={i} className="flex gap-3 px-3 py-2">
          <div className="flex w-8 shrink-0 flex-col items-center">
            <button onClick={() => move(i, -1)} disabled={i === 0 || !tab.on} className="text-xs text-slate-500 disabled:opacity-20" title="Move up">▲</button>
            {/* the number chooses the box the report's people go to */}
            <button onClick={() => setBox(box === i ? null : i)} title={box === i ? 'Chosen — click a report line to add its people' : 'Choose this box for the report\'s people'}
              className={`flex h-7 w-7 items-center justify-center text-sm font-bold text-white ${box === i ? 'bg-blue-700 ring-2 ring-blue-300' : 'bg-red-600 hover:bg-red-500'}`}>{i + 1}</button>
            <button onClick={() => move(i, 1)} disabled={i === tab.things.length - 1 || !tab.on} className="text-xs text-slate-500 disabled:opacity-20" title="Move down">▼</button>
          </div>
          <div className="min-w-0 flex-1">
            <RichBox locked={!tab.on} value={html} onChange={v => { const n = [...tab.things]; n[i] = v; change(n, tags) }}
              onFocus={() => setBox(i)} register={fn => { inserters.current[i] = fn }} />
            {box === i && tab.on && <StatsCard tab={tab} gender={gender} date={date} onPut={(text, prev) => {
              // a version already in the box is swapped for the new one; else it goes in where the cursor was
              const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
              if (prev && html.includes(esc(prev))) { const n = [...tab.things]; n[i] = html.replace(esc(prev), esc(text)); change(n, tags) }
              else put(i, esc(text))
            }} />}
            {tray(i) && <PeopleTray people={tray(i)!} locked={!tab.on} onClear={() => clearTray(i)}
              onPut={(t, text) => put(i, `${markTagHtml(t, text)}&nbsp;`, { kind: t.kind, id: t.id, text, name: t.name, mark: true })}
              onMatch={id => put(i, `${meetMarkHtml(id, 'match card')}&nbsp;`)} />}
            <TagCards html={html} tags={tags[i]} gender={gender} locked={!tab.on} onChange={(h, list) => { const n = [...tab.things], t = [...tags]; n[i] = h; t[i] = list; change(n, t) }} />
          </div>
        </div>
      ))}
      <p className="px-3 py-1.5 text-xs text-slate-400">{tab.things.filter(t => plain(t)).length} of {THINGS} written · empty boxes don&apos;t show · click a box&apos;s number, then report lines, to drop in names as tags (edit the words inside the highlight freely) · or type # in front of a name (#Collingswood)</p>
    </div>
  )
}

/** Tags (Kyle 2026-12-09: "a # forces a box to pop up for that hashtag under the text box … whatever was #'ed gets searched
 *  and matched to a school or wrestler. if it can't match, i'll just finish up the search … give me a check to lock em
 *  in"). A card per # in the box, in order; a locked one shows who it links to. */
/** The article's pictures (Kyle 2026-12-18: "pictures for the entire article not for each line - it should go under the
 *  header box above the daily report buttons"; "i won't be adding a picture to every article"): an Add pictures button
 *  beside the title; each picture has a caption line, its place in the row, and Remove. */
function ArticlePhotos({ list, gender, locked, onChange }: { list: Photo[]; gender: 'M' | 'F'; locked: boolean; onChange: (list: Photo[]) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const add = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true); setError(null)
    let next = [...list]
    for (const file of Array.from(files)) {
      if (next.length >= MAX_PHOTOS) { setError(`Up to ${MAX_PHOTOS} pictures in one article`); break }
      const form = new FormData(); form.set('gender', gender); form.set('file', file)
      const d = await fetch('/api/admin/seven-things/photo', { method: 'POST', body: form }).then(r => r.json()).catch(() => ({ error: 'The picture could not be sent' }))
      if (d.error || !d.url) { setError(`${file.name}: ${d.error ?? 'could not be added'}`); break }
      next = [...next, { url: d.url }]
    }
    if (next.length !== list.length) onChange(next)
    setBusy(false)
    if (input.current) input.current.value = ''
  }
  const swap = (i: number, j: number) => { const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  if (locked && !list.length) return null
  return (
    <div>
      {list.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-2">
          {list.map((p, i) => (
            <div key={p.url} className="w-40 border border-slate-200 bg-slate-50 p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" className="h-24 w-full object-cover" />
              <input value={p.caption ?? ''} disabled={locked} maxLength={200} placeholder="Caption (optional)" onChange={e => { const n = [...list]; n[i] = { ...p, caption: e.target.value }; onChange(n) }}
                className="mt-1 w-full border border-slate-200 bg-white px-1 py-0.5 text-[11px]" />
              {!locked && <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                {list.length > 1 && <><button onClick={() => swap(i, i - 1)} disabled={i === 0} className="disabled:opacity-20" title="Earlier">◀</button><button onClick={() => swap(i, i + 1)} disabled={i === list.length - 1} className="disabled:opacity-20" title="Later">▶</button></>}
                <button onClick={() => onChange(list.filter((_, k) => k !== i))} className="ml-auto text-red-600 underline">Remove</button>
              </div>}
            </div>
          ))}
        </div>
      )}
      {!locked && list.length < MAX_PHOTOS && <>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={e => add(e.target.files)} />
        <button onClick={() => input.current?.click()} disabled={busy} className="border border-slate-400 bg-white px-2.5 py-1 text-sm font-semibold text-slate-800 hover:border-black disabled:opacity-50">{busy ? 'Adding…' : list.length ? '+ Add another picture' : '+ Add pictures'}</button>
        <span className="ml-2 text-xs text-slate-500">Optional. They show under the article&apos;s header, above the Article / Daily Report buttons.</span>
      </>}
      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  )
}

function TagCards({ html, tags, gender, locked, onChange }: { html: string; tags: BoxTag[]; gender: 'M' | 'F'; locked: boolean; onChange: (html: string, t: BoxTag[]) => void }) {
  // name tags (clicked in, Kyle 2026-12-10): the box says who; the saved tag keeps the official name and ranking words
  const marks = useMemo(() => markTags(html), [html])
  const named: BoxTag[] = marks.map(m => ({ ...(tags.find(t => t.mark && t.kind === m.kind && t.id === m.id) ?? { name: m.text }), kind: m.kind, id: m.id, text: m.text, mark: true }))
  const typedTags = tags.filter(t => !t.mark)
  const all = [...named, ...typedTags]
  const onTags = (t: BoxTag[]) => onChange(html, [...named, ...t])
  // a ranking button: its words into the box around the name, the tag remembers them (so a click can swap them)
  const onRank = (k: number, next: Parameters<typeof applyRank>[2]) => {
    const res = applyRank(html, all[k], next)
    onChange(res.html, all.map((t, x) => { if (x !== k) return t; const { rank: _r, ...rest } = t; return res.rank ? { ...rest, rank: res.rank } : rest }))
  }
  // a name tag off: its words stay, as plain text (no #, no highlight)
  const untag = (t: BoxTag) => onChange(html.replace(new RegExp(`<mark data-tag="${tagRef(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">([\\s\\S]*?)</mark>`), (_m, inner: string) => inner.replace(/^(\s|&nbsp;)*#/, '')), all.filter(x => x !== t))
  const spots = useMemo(() => hashSpots(boxText(withoutMarkTags(html))), [html])
  if (!spots.length && !named.length) return null
  const used = new Set<number>()
  const cards = spots.map(words => { const k = tagForSpot(words, typedTags, used); if (k >= 0) used.add(k); return { words, k: k >= 0 ? named.length + k : -1 } })
  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      {named.map((t, k) => <LockedTag key={`m${k}-${tagRef(t)}`} tag={t} gender={gender} locked={locked} onUnlock={() => untag(t)} onRank={next => onRank(k, next)} />)}
      {cards.map(({ words, k }, j) => k >= 0 ? (
        <LockedTag key={`l${j}-${all[k].text}`} tag={all[k]} gender={gender} locked={locked} onUnlock={() => onTags(typedTags.filter(x => x !== all[k]))} onRank={next => onRank(k, next)} />
      ) : (
        <TagCard key={`o${j}-${words.join(' ')}`} words={words} gender={gender} locked={locked} onLock={t => onTags([...typedTags, t])} />
      ))}
    </div>
  )
}

/** a locked tag: who it links to, Unlock, and its ranking buttons (Kyle 2026-12-09, "ranking intelligence"): one per
 *  ranking the team or wrestler has; a click writes it around the name, the same button again says it another way, × takes
 *  it out */
function LockedTag({ tag, gender, locked, onUnlock, onRank }: { tag: BoxTag; gender: 'M' | 'F'; locked: boolean; onUnlock: () => void; onRank: (next: Parameters<typeof applyRank>[2]) => void }) {
  const [ranks, setRanks] = useState<TagRank[] | null>(null)
  useEffect(() => {
    let live = true
    fetch(`/api/admin/seven-things/tags?gender=${gender}&rank=${tag.kind}:${encodeURIComponent(tag.id)}`).then(r => r.json())
      .then(j => live && setRanks(j.error ? [] : j.ranks ?? [])).catch(() => live && setRanks([]))
    return () => { live = false }
  }, [gender, tag.kind, tag.id])
  const click = (r: TagRank) => {
    const key = rankKey(r), ways = rankPhrases(r, tag.kind)
    const v = tag.rank?.key === key ? (tag.rank.v + 1) % ways.length : 0
    onRank({ key, v, ...ways[v] })
  }
  return (
    <div className="border border-green-300 bg-green-50 px-2 py-1 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-bold text-green-700">✓</span>
        <span className="text-slate-500">#{tag.text}</span>
        <span>→</span>
        <a href={tagHref(tag, gender)} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">{tag.name}</a>
        <span className="text-slate-400">{tag.kind === 'school' ? 'school' : 'wrestler'}</span>
        {!locked && <button onClick={onUnlock} className="text-slate-500 underline" title={tag.mark ? 'Take the tag off (the words stay)' : 'Unlock to change it'}>{tag.mark ? 'Untag' : 'Unlock'}</button>}
      </div>
      {ranks && ranks.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {ranks.map(r => {
            const on = tag.rank?.key === rankKey(r)
            return (
              <button key={rankKey(r)} disabled={locked} onClick={() => click(r)} title={on ? 'Say it another way' : 'Add this ranking around the name'}
                className={`h-6 border px-1.5 font-semibold disabled:opacity-40 ${on ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'}`}>
                {rankLabel(r)}
              </button>
            )
          })}
          {tag.rank && !locked && <button onClick={() => onRank(null)} className="h-6 border border-slate-300 bg-white px-1.5 text-slate-500 hover:bg-slate-100" title="Take the ranking out">×</button>}
        </div>
      )}
    </div>
  )
}

/** one # not locked yet: its best match (found when the card opens), how many words it links (− +), a search to change
 *  it, and ✓ to lock it */
function TagCard({ words, gender, locked, onLock }: { words: string[]; gender: 'M' | 'F'; locked: boolean; onLock: (t: BoxTag) => void }) {
  const [n, setN] = useState(Math.min(words.length, 2))
  const [pick, setPick] = useState<TagHit | null>(null)
  const [state, setState] = useState<'matching' | 'done' | 'error'>('matching')
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ q: string; rows: TagHit[] } | null>(null)
  // the best match, a moment after typing stops
  useEffect(() => {
    // never stuck on "Matching…" (Kyle 2026-12-10): a slow or failed match gives up after 20 seconds and opens the
    // search box with the words in it, so the tag can still be picked by hand
    let live = true
    const ctl = new AbortController()
    const giveUp = () => { if (!live) return; setState('error'); setN(1); setQ(tagText(words, words.length)) }
    const t = setTimeout(() => {
      const stop = setTimeout(() => ctl.abort(), 20000)
      fetch(`/api/admin/seven-things/tags?gender=${gender}&words=${encodeURIComponent(JSON.stringify(words))}`, { signal: ctl.signal }).then(r => r.json()).then(j => {
        if (!live) return
        if (j.error) { giveUp(); return }
        if (j.best) { setN(j.best.n); setPick(j.best); setQ(j.best.name) } else { setN(1); setQ(tagText(words, words.length)) }
        setState('done')
      }).catch(giveUp).finally(() => clearTimeout(stop))
    }, 600)
    return () => { live = false; clearTimeout(t); ctl.abort() }
  }, [gender, words])
  // the search
  useEffect(() => {
    if (state === 'matching' || q.trim().length < 2 || q === pick?.name) return
    let live = true
    const t = setTimeout(() => {
      fetch(`/api/admin/seven-things/tags?gender=${gender}&q=${encodeURIComponent(q)}`).then(r => r.json())
        .then(j => live && setFound({ q, rows: j.error ? [] : [...(j.wrestlers ?? []), ...(j.schools ?? [])] })).catch(() => live && setFound({ q, rows: [] }))
    }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [q, gender, state, pick?.name])
  // the results list shows for the words in the search box, until one is picked
  const hits = found && found.q === q && q !== pick?.name ? found.rows : null
  const text = tagText(words, n)
  const sm = 'h-6 min-w-6 border border-slate-300 bg-white px-1 text-xs disabled:opacity-30'
  return (
    <div className="relative w-80 border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs">
      <div className="flex items-center gap-1">
        <span className="font-semibold text-slate-700">#{text}</span>
        <button className={sm} disabled={locked || n <= 1} onClick={() => setN(n - 1)} title="Link one word less">−</button>
        <button className={sm} disabled={locked || n >= words.length} onClick={() => setN(n + 1)} title="Link one word more">+</button>
        <span className="ml-auto">
          <button disabled={locked || !pick} onClick={() => pick && onLock({ text, kind: pick.kind, id: pick.id, name: pick.name })}
            className="h-6 border border-green-600 bg-green-600 px-2 font-bold text-white disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-400" title="Lock it in">✓</button>
        </span>
      </div>
      {state === 'matching' ? <p className="mt-1 text-slate-500">Matching…</p> : (
        <>
          <p className="mt-1">{pick ? <>→ <b>{pick.name}</b> <span className="text-slate-500">{pick.line}</span></> : state === 'error' ? <span className="text-red-700">Couldn&apos;t match it — search below.</span> : <span className="text-amber-800">No match — search below.</span>}</p>
          <input value={q} onChange={e => setQ(e.target.value)} disabled={locked} placeholder="Search wrestlers or schools…" className="mt-1 w-full border border-slate-300 bg-white px-1.5 py-0.5 text-xs" />
          {hits && (
            <div className="absolute left-0 right-0 z-20 mt-0.5 max-h-64 overflow-auto border border-slate-300 bg-white shadow">
              {hits.length ? hits.map(h => (
                <button key={`${h.kind}${h.id}`} onClick={() => { setPick(h); setQ(h.name); setFound(null) }} className="block w-full px-2 py-1 text-left hover:bg-blue-50">
                  <b>{h.name}</b> <span className="text-slate-500">{h.line}</span>
                </button>
              )) : <p className="px-2 py-1 text-slate-500">Nothing found</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** a text box with the browser's spell check and a small toolbar */
function RichBox({ value, onChange, locked, onFocus, register }: { value: string; onChange: (v: string) => void; locked?: boolean; onFocus?: () => void; register?: (fn: (frag: string) => string | null) => void }) {   // locked: an off / silent tab (Kyle 2026-12-08)
  const ref = useRef<HTMLDivElement>(null)
  // where the cursor was last in this box, so a click on a name in the people list drops it there
  const spot = useRef<Range | null>(null)
  useEffect(() => {
    const keep = () => { const s = window.getSelection(); if (s && s.rangeCount && ref.current?.contains(s.anchorNode)) spot.current = s.getRangeAt(0).cloneRange() }
    document.addEventListener('selectionchange', keep)
    return () => document.removeEventListener('selectionchange', keep)
  }, [])
  useEffect(() => {
    register?.((frag: string) => {
      const box = ref.current
      if (!box || locked) return null
      box.focus()
      let range = spot.current && box.contains(spot.current.startContainer) ? spot.current : null
      if (!range) { range = document.createRange(); range.selectNodeContents(box); range.collapse(false) }
      // never inside another name tag: just after it
      for (let n: Node | null = range.startContainer; n && n !== box; n = n.parentNode) {
        if (n instanceof HTMLElement && n.tagName === 'MARK' && (n.dataset.tag || n.dataset.meet)) { range = document.createRange(); range.setStartAfter(n); range.collapse(true); break }
      }
      range.deleteContents()
      const tpl = document.createElement('template'); tpl.innerHTML = frag
      const last = tpl.content.lastChild
      range.insertNode(tpl.content)
      if (last) { const after = document.createRange(); after.setStartAfter(last); after.collapse(true); const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(after); spot.current = after.cloneRange() }
      return box.innerHTML
    })
  })
  useEffect(() => { if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value }, [value])
  const cmd = (c: string, v?: string) => { ref.current?.focus(); document.execCommand(c, false, v); onChange(ref.current?.innerHTML ?? '') }
  // the selection's formatting tags, unwrapped (Kyle 2026-12-08: a saved highlight couldn't be removed — the browser's
  // removeFormat leaves <mark>, which is how a highlight is saved). none selected = the whole box.
  const unwrap = (sel: string) => {
    const box = ref.current; if (!box) return 0
    const s = window.getSelection(), range = s && s.rangeCount && box.contains(s.anchorNode) && !s.isCollapsed ? s.getRangeAt(0) : null
    let n = 0
    for (const el of [...box.querySelectorAll(sel)]) {
      const inside = range ? range.intersectsNode(el) : (s && s.rangeCount && box.contains(s.anchorNode) ? el.contains(s.anchorNode) : true)
      if (!inside) continue
      n++
      // only part of it selected (code review 2026-12-08): the selected part comes out of it, the rest keeps it
      const whole = document.createRange(); whole.selectNodeContents(el)
      if (range && (range.compareBoundaryPoints(Range.START_TO_START, whole) > 0 || range.compareBoundaryPoints(Range.END_TO_END, whole) < 0)) {
        const part = document.createRange()
        if (range.compareBoundaryPoints(Range.START_TO_START, whole) > 0) part.setStart(range.startContainer, range.startOffset); else part.setStart(el, 0)
        if (range.compareBoundaryPoints(Range.END_TO_END, whole) < 0) part.setEnd(range.endContainer, range.endOffset); else part.setEnd(el, el.childNodes.length)
        const mid = part.extractContents()                       // the selected part, out of el
        const tail = document.createRange(); tail.setStart(part.startContainer, part.startOffset); tail.setEnd(el, el.childNodes.length)
        const after = el.cloneNode(false) as HTMLElement; after.appendChild(tail.extractContents())
        el.after(mid, after)
        if (!after.textContent) after.remove()
        if (!el.textContent) el.remove()
      } else el.replaceWith(...el.childNodes)
    }
    return n
  }
  const marks = 'mark, span[style*="background"]'
  const highlight = () => { ref.current?.focus(); if (unwrap(marks)) onChange(ref.current?.innerHTML ?? ''); else cmd('hiliteColor', '#fde047') }   // H on a highlight takes it off
  const clear = () => { ref.current?.focus(); document.execCommand('removeFormat'); unwrap(`${marks}, b, strong, u, s, strike, i, em`); onChange(ref.current?.innerHTML ?? '') }
  const tool = 'h-7 min-w-7 border border-slate-300 bg-white px-1.5 text-xs hover:bg-slate-100'
  return (
    <div className="min-w-0 flex-1">
      <div className={`mb-1 flex gap-1 ${locked ? 'pointer-events-none opacity-40' : ''}`}>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('bold') }} className={`${tool} font-bold`} title="Bold (⌘B)">B</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('underline') }} className={`${tool} underline`} title="Underline (⌘U)">U</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('strikeThrough') }} className={`${tool} line-through`} title="Strike-through">S</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); highlight() }} className={tool} title="Highlight (on a highlight: take it off)"><span className="bg-yellow-300 px-0.5">H</span></button>
        <button type="button" onMouseDown={e => { e.preventDefault(); clear() }} className={`${tool} text-slate-500`} title="Clear the formatting on the selection (nothing selected: the whole box)">Clear</button>
      </div>
      <div ref={ref} contentEditable={!locked} suppressContentEditableWarning spellCheck lang="en" onFocus={onFocus}
        onInput={e => onChange((e.target as HTMLDivElement).innerHTML)}
        className={`seven-thing min-h-[52px] border border-slate-300 px-2 py-1.5 text-sm leading-snug outline-none focus:border-blue-500 ${locked ? 'cursor-not-allowed bg-slate-100 text-slate-400' : 'bg-white'}`} />
      <style>{`.seven-thing mark{background:#fde047}.seven-thing mark[data-tag]{background:#bfdbfe;font-weight:700;padding:0 1px}.seven-thing mark[data-meet]{background:#bbf7d0;text-decoration:underline;padding:0 1px}`}</style>
    </div>
  )
}

/** the people from the report lines clicked for a box (Kyle 2026-12-10): a click drops the name in as a tag (highlighted,
 *  with its #) where the cursor was. Wrestlers: full / last / first name, with their rankings (P4P too); schools: the
 *  name, the short name and the mascot. */
function PeopleTray({ people, locked, onPut, onMatch, onClear }: { people: People; locked: boolean; onPut: (t: { kind: 'wrestler' | 'school'; id: string; name: string }, text: string) => void; onMatch: (id: string) => void; onClear: () => void }) {
  const chip = 'border border-blue-300 bg-white px-1.5 py-0.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-40'
  const last = (n: string) => n.split(' ').slice(1).join(' ') || n
  return (
    <div className="mt-1.5 border border-blue-200 bg-blue-50/60 px-2 py-1.5 text-xs">
      <div className="mb-1 flex items-center gap-2 text-slate-500">
        <b className="text-slate-700">People</b><span className="truncate">from {people.from.join(', ')}</span>
        <button onClick={onClear} className="ml-auto underline">Clear</button>
      </div>
      {people.wrestlers.length > 0 && <div className="space-y-0.5">
        {people.wrestlers.map(w => (
          <div key={w.id} className="flex flex-wrap items-center gap-1">
            <button disabled={locked} data-hover-name={w.name} onClick={() => onPut({ kind: 'wrestler', id: w.id, name: w.name }, w.name)} className={chip}>#{w.name}</button>
            <button disabled={locked} onClick={() => onPut({ kind: 'wrestler', id: w.id, name: w.name }, last(w.name))} className={chip} title="Last name">#{last(w.name)}</button>
            <button disabled={locked} onClick={() => onPut({ kind: 'wrestler', id: w.id, name: w.name }, w.name.split(' ')[0])} className={chip} title="First name">#{w.name.split(' ')[0]}</button>
            <span className="text-slate-500">{w.school ?? ''}</span>
            {w.ranks.map(r => <span key={rankKey(r)} className="bg-white px-1 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">{rankLabel(r)}</span>)}
          </div>
        ))}
      </div>}
      {people.schools.length > 0 && <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-blue-200 pt-1">
        {people.schools.map(sc => (
          <span key={sc.id} className="inline-flex items-center gap-0.5 pr-2">
            <button disabled={locked} data-hover-name={sc.name} onClick={() => onPut({ kind: 'school', id: sc.id, name: sc.name }, sc.name)} className={chip}>#{sc.name}</button>
            {sc.nickname && <button disabled={locked} onClick={() => onPut({ kind: 'school', id: sc.id, name: sc.name }, sc.nickname!)} className={chip}>#{sc.nickname}</button>}
            {sc.mascot && <button disabled={locked} onClick={() => onPut({ kind: 'school', id: sc.id, name: sc.name }, sc.mascot!)} className={`${chip} italic`} title="Mascot">#{sc.mascot}</button>}
          </span>
        ))}
      </div>}
      {(people.matches ?? []).length > 0 && <div className="mt-1 space-y-0.5 border-t border-blue-200 pt-1">
        {people.matches!.map(m => (
          <div key={m.id} className="flex flex-wrap items-center gap-1">
            <button disabled={locked} onClick={() => onMatch(m.id)} className="border border-emerald-400 bg-white px-1.5 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-40" title="Drop in a link to this dual's match card where your cursor is">Match card</button>
            <span className="text-slate-600">{m.label}</span>{m.date && <span className="text-slate-400">{new Date(`${m.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
            <a href={`/meets/${m.id}`} target="_blank" rel="noreferrer" className="text-[10px] text-slate-400 underline">open</a>
          </div>
        ))}
      </div>}
      {!people.wrestlers.length && !people.schools.length && <p className="text-slate-500">No wrestlers or schools found in those lines.</p>}
      <p className="mt-1 text-[10px] text-slate-400">Click a name to drop it in where your cursor is. Change the words inside the highlight however you like (&quot;Prep&quot;, a nickname) — it stays one bold link. Ranking buttons show under the box once it&apos;s in. Match card drops in a green &quot;match card&quot; link to that dual — change its words however you like.</p>
    </div>
  )
}

/** Starter draft (Kyle 2026-12-16: "set up the 7 things articles for me so that i have something to go off of when i don't
 *  have the time to dig into"): the things he tracks, each written from this tab's Snap Shot the way he has written it
 *  (src/lib/sevenThingsStarter.ts). A line goes into the next empty box, names already tagged; nothing is saved or
 *  published by this, and a box with writing in it is never touched. */
function StarterCard({ tab, gender, date, onFill }: { tab: Tab; gender: 'M' | 'F'; date: string | null; onFill: (lines: string[]) => void }) {
  const [lines, setLines] = useState<{ what: string; html: string }[] | null | 'loading'>(null)
  const [err, setErr] = useState<string | null>(null)
  const [used, setUsed] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState(false)
  if (!date || !tab.on) return null
  const empty = tab.things.filter(x => !plain(x)).length
  const load = () => {
    setOpen(true); setLines('loading'); setErr(null); setUsed(new Set())
    fetch(`${API}/starter?gender=${gender}&date=${date}&key=${encodeURIComponent(tab.key)}&label=${encodeURIComponent(tab.label)}`).then(async r => {
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `Failed (${r.status})`)
      setLines(j.lines ?? [])
    }).catch(e => { setLines(null); setErr(e instanceof Error ? e.message : String(e)) })
  }
  const add = (idx: number[]) => { if (!Array.isArray(lines)) return; const take = idx.slice(0, empty); if (!take.length) return; onFill(take.map(i => lines[i].html)); setUsed(u => new Set([...u, ...take])) }
  const sm = 'h-6 border border-slate-300 bg-white px-1.5 text-xs hover:bg-slate-100 disabled:opacity-40'
  if (!open) return (
    <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
      <button onClick={load} className="border border-blue-700 bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-500">Starter draft…</button>
      <span className="ml-2 text-slate-500">lines written from {tab.label}&apos;s Snap Shot for {fmtDay(date)}, to edit. Nothing is put in a box until you click.</span>
    </div>
  )
  const left = Array.isArray(lines) ? lines.map((_, i) => i).filter(i => !used.has(i)) : []
  return (
    <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
      <div className="mb-1 flex flex-wrap items-center gap-1.5">
        <b className="text-slate-700">Starter draft · {tab.label} · {fmtDay(date)}</b>
        {Array.isArray(lines) && <button className={`${sm} border-blue-700 bg-blue-600 font-semibold text-white hover:bg-blue-500`} disabled={!empty || !left.length} onClick={() => add(left)}>Fill the {empty} empty {empty === 1 ? 'box' : 'boxes'}</button>}
        <button className={sm} onClick={load} disabled={lines === 'loading'}>Rebuild</button>
        <button className="ml-auto text-slate-500 underline" onClick={() => setOpen(false)}>Close</button>
      </div>
      {lines === 'loading' ? <p className="text-slate-500">Building the day&apos;s Snap Shot… ({gender === 'M' ? 'about 30 seconds' : 'about 10 seconds'})</p>
        : err ? <p className="text-red-700">Couldn&apos;t build it: {err}</p>
        : Array.isArray(lines) && !lines.length ? <p className="text-slate-500">Nothing on file for {tab.label} on this day.</p>
        : Array.isArray(lines) && (
          <ol className="space-y-1.5">
            {lines.map((l, i) => (
              <li key={i} className={`flex gap-2 ${used.has(i) ? 'opacity-40' : ''}`}>
                <button className={`${sm} shrink-0`} disabled={used.has(i) || !empty} onClick={() => add([i])} title="Put this line in the next empty box">{used.has(i) ? 'In a box' : '+ box'}</button>
                <div className="min-w-0"><div className="font-semibold text-slate-500">{l.what}</div><div className="text-slate-800 [&_mark]:bg-yellow-100" dangerouslySetInnerHTML={{ __html: l.html }} /></div>
              </li>
            ))}
          </ol>
        )}
      {Array.isArray(lines) && lines.length > 0 && <p className="mt-1.5 text-slate-400">Every name and number is from the Snap Shot. These are starting lines: put them in boxes, then reorder and rewrite. Your opener is yours.</p>}
    </div>
  )
}

/** the day's stats line for the chosen box (Kyle 2026-12-10): built from the tab's Snap Shot totals in one of the ways
 *  he writes it; ◀ ▶ for another version, Put in box (it swaps a version already put in); then edit it like any text */
function StatsCard({ tab, gender, date, onPut }: { tab: Tab; gender: 'M' | 'F'; date: string | null; onPut: (text: string, prev: string | null) => void }) {
  const [t, setT] = useState<DayTotals | null | 'loading' | 'error'>(null)
  const [v, setV] = useState(0)
  const [prev, setPrev] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open || !date || t) return
    setT('loading')
    fetch(`${API}/source?gender=${gender}&date=${date}&key=${encodeURIComponent(tab.key)}&only=totals`).then(r => r.json())
      .then(j => setT(j.totals?.day ?? 'error')).catch(() => setT('error'))
  }, [open, date, gender, tab.key, t])
  if (!date) return null
  const text = t && typeof t === 'object' ? statsLine(t, tab.label, v) : ''
  const sm = 'h-6 border border-slate-300 bg-white px-1.5 text-xs hover:bg-slate-100 disabled:opacity-40'
  if (!open) return <button onClick={() => setOpen(true)} className="mt-1 border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Day&apos;s stats…</button>
  return (
    <div className="mt-1.5 border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs">
      <div className="mb-1 flex items-center gap-1">
        <b className="text-slate-700">Day&apos;s stats · {tab.label}</b>
        <span className="text-slate-400">version {v + 1} of {STATS_VERSIONS}</span>
        <button className={sm} onClick={() => setV((v + STATS_VERSIONS - 1) % STATS_VERSIONS)} title="Another way">◀</button>
        <button className={sm} onClick={() => setV((v + 1) % STATS_VERSIONS)} title="Another way">▶</button>
        <button className={`${sm} border-blue-700 bg-blue-600 font-semibold text-white hover:bg-blue-500`} disabled={!text} onClick={() => { onPut(text, prev); setPrev(text) }}>{prev ? 'Swap into box' : 'Put in box'}</button>
        <button className="ml-auto text-slate-500 underline" onClick={() => setOpen(false)}>Close</button>
      </div>
      {t === 'loading' ? <p className="text-slate-500">Counting the day…</p> : t === 'error' ? <p className="text-red-700">Couldn&apos;t read the day&apos;s totals.</p>
        : t && typeof t === 'object' && !t.duals ? <p className="text-slate-500">No duals in {tab.label} on this day.</p>
        : <p className="text-slate-800">{text}</p>}
    </div>
  )
}

/** Rankings on hover (Kyle 2026-12-10: "any time you hover over a wrestler or school, show their ranks everywhere they have
 *  them"): over any table cell or name button in the hub, the wrestlers and schools in it with every ranking they hold
 *  on the newest published week (State, section, group, region, district, P4P). Read once per name. */
function RankHover({ gender, children }: { gender: 'M' | 'F'; children: ReactNode }) {
  const cache = useRef(new Map<string, { schools: PeopleSchool[]; wrestlers: PeopleWrestler[] } | 'loading'>())
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  const [, bump] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const over = (e: ReactMouseEvent) => {
    if ((e.target as HTMLElement).closest('mark[data-tag], a.tag-link, [data-rank-ref]')) { if (timer.current) clearTimeout(timer.current); setTip(null); return }   // the shared hover has those
    const el = (e.target as HTMLElement).closest('td, [data-hover-name]') as HTMLElement | null
    if (timer.current) clearTimeout(timer.current)
    if (!el) { setTip(null); return }
    const text = (el.dataset.hoverName ?? el.textContent ?? '').replace(/[★#]/g, '').trim()
    // names only: letters, not numbers, times, scores or long sentences
    if (text.length < 3 || text.length > 80 || !/[A-Za-z]{2}/.test(text) || /^[\d\s:.%–-]+$/.test(text) || /^(Fall|Dec|MD|TF|For|SV|W|L)\b/.test(text)) { setTip(null); return }
    const r = el.getBoundingClientRect()
    timer.current = setTimeout(() => {
      setTip({ x: r.left, y: r.bottom + 4, text })
      if (cache.current.has(text)) return
      cache.current.set(text, 'loading')
      fetch(`${API}/people?gender=${gender}&text=${encodeURIComponent(text)}`).then(x => x.json())
        .then(j => { cache.current.set(text, j.error ? { schools: [], wrestlers: [] } : j); bump(n => n + 1) })
        .catch(() => { cache.current.set(text, { schools: [], wrestlers: [] }); bump(n => n + 1) })
    }, 350)
  }
  const hit = tip ? cache.current.get(tip.text) : undefined
  const empty = hit && hit !== 'loading' && !hit.schools.length && !hit.wrestlers.length
  return (
    <div onMouseOver={over} onMouseLeave={() => { if (timer.current) clearTimeout(timer.current); setTip(null) }}>
      {children}
      {tip && hit && !empty && (
        <div className="pointer-events-none fixed z-50 max-w-md border border-slate-300 bg-white px-2 py-1.5 text-xs shadow-lg" style={{ left: Math.min(tip.x, window.innerWidth - 460), top: tip.y }}>
          {hit === 'loading' ? <span className="text-slate-400">Rankings…</span> : <>
            {hit.wrestlers.map(w => <p key={w.id}><b>{w.name}</b>{w.school ? <span className="text-slate-500"> · {w.school}</span> : null}: {w.ranks.length ? w.ranks.map(rankLabel).join(' · ') : <span className="text-slate-400">not ranked</span>}</p>)}
            {hit.schools.map(sc => <p key={sc.id}><b>{sc.name}</b>{sc.mascot ? <span className="text-slate-500"> ({sc.mascot})</span> : null}: {sc.ranks.length ? sc.ranks.map(rankLabel).join(' · ') : <span className="text-slate-400">not ranked</span>}</p>)}
          </>}
        </div>
      )}
    </div>
  )
}

function Published({ editions, openId, onOpen, onPreview }: { editions: Listed[]; openId?: string; onOpen: (id: string) => void; onPreview: (id: string) => void }) {
  if (!editions.length) return null
  const now = Date.now()
  return (
    <div className="mt-8">
      <h3 className="mb-2 text-sm font-bold text-slate-800">Published</h3>
      <table className="w-full border border-slate-200 text-sm">
        <thead className="bg-slate-50"><tr>{['No.', 'Title', 'Match day', 'Goes out', '', ''].map((h, i) => <th key={i} className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">{h}</th>)}</tr></thead>
        <tbody>
          {editions.map(e => {
            const isLive = Date.parse(e.publish_at) <= now
            return (
              <tr key={e.id} className={`border-t border-slate-100 ${e.id === openId ? 'bg-blue-50' : ''}`}>
                <td className="px-3 py-1 font-mono">{e.issue}</td>
                <td className="px-3 py-1">{e.title}</td>
                <td className="px-3 py-1 text-slate-600">{e.covers_date ? fmtDay(e.covers_date) : ''}</td>
                <td className="px-3 py-1 text-slate-600">{fmtEastern(e.publish_at)} {isLive ? <span className="ml-1 bg-green-100 px-1.5 text-xs font-semibold text-green-800">Live</span> : <span className="ml-1 bg-amber-100 px-1.5 text-xs font-semibold text-amber-800">Scheduled</span>}</td>
                <td className="px-3 py-1"><button onClick={() => onPreview(e.id)} className="text-xs text-blue-700 underline">Preview</button></td>
                <td className="px-3 py-1"><button onClick={() => onOpen(e.id)} className="text-xs text-blue-700 underline">Edit</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** The Daily Report tab: every article tab with its report on; its Snap Shot with checkboxes; Complete Report */
function ReportTab({ ed, gender, patchTab, onComplete, busy, dirty, onSave, onWeekly }: {
  ed: Edition; gender: 'M' | 'F'; patchTab: (k: string, f: (t: Tab) => Tab) => void; onComplete: (key: string, report: true | null) => void; busy: boolean; dirty: boolean; onSave: () => void; onWeekly: (edition: string, pick: string, on: boolean) => void
}) {
  const tabs = ed.tabs.filter(t => t.on && t.report_on)
  const [active, setActive] = useState(tabs[0]?.key ?? '')
  const tab = tabs.find(t => t.key === active) ?? tabs[0]
  const [src, setSrc] = useState<Record<string, { data: SectionData | null; totals?: SnapshotTotals; tournaments?: TournamentsData | null; error?: string } | 'loading'>>({})
  const date = ed.covers_date
  const k = tab && date ? `${date}|${tab.key}` : ''
  useEffect(() => {
    if (!k || src[k]) return
    setSrc(s => ({ ...s, [k]: 'loading' }))
    fetch(`${API}/source?gender=${gender}&date=${date}&key=${encodeURIComponent(tab!.key)}`).then(r => r.json())
      .then(j => setSrc(s => ({ ...s, [k]: j.error ? { data: null, error: j.error } : { data: j.data, totals: j.totals, tournaments: j.tournaments } })))
      .catch(e => setSrc(s => ({ ...s, [k]: { data: null, error: String(e) } })))
  }, [k, src, gender, date, tab])
  // D (the Daily Report) and W (this week's Weekly Report) are separate boxes on each line (Kyle 2026-12-08)
  const picked = useMemo(() => new Set((tab?.picks ?? []).filter(p => p.daily !== false).map(p => p.id)), [tab])
  const weeklySet = useMemo(() => new Set((tab?.picks ?? []).filter(p => p.weekly).map(p => p.id)), [tab])
  // a checked line that changes keeps its place among the others (the report lists them in the order they were checked)
  // set one box on a line (keeping the other); a line with neither box left goes; a changed line keeps its place
  const setFlag = (p: Pick, flag: 'daily' | 'weekly', on: boolean) => tab && patchTab(tab.key, t => {
    const cur = t.picks.find(x => x.id === p.id)
    const daily = flag === 'daily' ? on : cur ? cur.daily !== false : false
    const weekly = flag === 'weekly' ? on : !!cur?.weekly
    if (!daily && !weekly) return { ...t, picks: t.picks.filter(x => x.id !== p.id) }
    const next: Pick = { ...p, ...(daily ? {} : { daily: false }), ...(weekly ? { weekly: true } : {}) }
    if (!daily) next.daily = false; else delete next.daily
    if (!weekly) delete next.weekly
    return { ...t, picks: cur ? t.picks.map(x => (x.id === p.id ? next : x)) : [...t.picks, next] }
  })
  const toggle = (p: Pick, on: boolean) => setFlag(p, 'daily', on)
  const drop = (p: Pick) => tab && patchTab(tab.key, t => ({ ...t, picks: t.picks.filter(x => x.id !== p.id) }))   // both boxes
  const update = (p: Pick) => tab && patchTab(tab.key, t => ({ ...t, picks: t.picks.map(x => (x.id === p.id ? { ...p, ...(x.daily === false ? { daily: false } : {}), ...(x.weekly ? { weekly: true } : {}) } : x)) }))
  const [showLive, setShowLive] = useState(false)
  const [view, setView] = useState<'day' | 'week'>('day')
  // checked lines no longer on the Snap Shot (the day's results changed): listed so they can be removed — they have no
  // checkbox left to uncheck (Kyle 2026-12-08: a Final Bout Victory stayed in the report)
  const seenRef = useRef(new Set<string>())
  const [seenKey, setSeenKey] = useState('')
  const [settled, setSettled] = useState(false)
  useEffect(() => { seenRef.current = new Set(); setSettled(false) }, [k])
  const loaded = !!src[k] && src[k] !== 'loading'
  useEffect(() => { if (!loaded) return; const t = setTimeout(() => { setSettled(true); setSeenKey(String(seenRef.current.size)) }, 800); return () => clearTimeout(t) }, [loaded, k])
  // (a Season Best line is only on screen while its box shows Season Best, so it isn't judged here)
  const gone = settled && tab ? tab.picks.filter(p => !p.panel.endsWith('(Season Best)') && !seenRef.current.has(p.id)) : []
  void seenKey
  // Season Bests: the saved Snap Shot's for the day, the same ones the Snap Shot page shows (one tool, Kyle 2026-12-08)
  const [highs, setHighs] = useState<SeasonHighsBundle | null>(null)
  useEffect(() => {
    if (!date) return
    fetch(`${gender === 'F' ? '/api/admin/snapshot-girls' : '/api/admin/snapshot'}?date=${date}`).then(r => (r.ok ? r.json() : null)).then(j => setHighs(j?.season_highs ?? null)).catch(() => setHighs(null))
  }, [gender, date])

  // two sub-tabs (Kyle 2026-12-08): the Daily Report as it was, and This Week's Report being built from the "Weekly" boxes
  if (view === 'week') return <><ReportSubTabs view={view} setView={setView} /><WeekBuilding gender={gender} date={date} dirty={dirty} onWeekly={onWeekly} /></>
  if (!tabs.length) return <><ReportSubTabs view={view} setView={setView} /><p className="text-sm text-slate-500">No tab in this article has its report on.</p></>
  if (!date) return <><ReportSubTabs view={view} setView={setView} /><p className="text-sm text-slate-500">Set the {ed.kind === 'from_yesterday' ? 'match day' : 'report day'} on the Article tab first.</p></>
  const s = src[k]
  return (
    <div>
      <ReportSubTabs view={view} setView={setView} />
      <div className="mb-3 flex flex-wrap items-center gap-1">
        {tabs.map(t => (
          <button key={t.key} onClick={() => { setActive(t.key); setShowLive(false) }} className={`border px-3 py-1 text-sm font-semibold ${t.key === tab?.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {t.label}{t.picks.length ? ` · ${t.picks.length}` : ''}{t.report ? ' ✓' : ''}
          </button>
        ))}
        <span className="ml-2 text-xs text-slate-500">Snap Shot for {fmtDay(date)}</span>
        {/* built fresh from the day's results each time a tab opens; this builds it again (results imported since, Kyle 2026-12-08) */}
        <button disabled={s === 'loading'} onClick={() => setSrc(x => { const n = { ...x }; delete n[k]; return n })} className={`${btn} ml-auto border-slate-300 bg-white hover:bg-slate-100`}>Rebuild Snap Shot</button>
      </div>
      {tab && (
        <div className="mb-4 flex flex-wrap items-center gap-2 border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <span className="text-slate-700"><b>{tab.picks.length}</b> line{tab.picks.length === 1 ? '' : 's'} checked</span>
          {tab.report && <span className="text-xs text-slate-500">Report completed {new Date(tab.report.completed_at).toLocaleString()}{tab.report.tables.reduce((a, t) => a + t.rows.length, 0) !== tab.picks.length ? ' — the checked lines changed since; complete it again to update' : ''}</span>}
          <div className="ml-auto flex gap-2">
            {dirty && <button disabled={busy} onClick={onSave} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Save picks</button>}
            <button disabled={busy || !tab.picks.length} onClick={() => { onComplete(tab.key, true); setShowLive(true) }} className={`${btn} border-blue-700 bg-blue-600 text-white hover:bg-blue-500`}>Complete Report</button>
            {tab.report && <button disabled={busy} onClick={() => setShowLive(v => !v)} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>{showLive ? 'Back to the Snap Shot' : 'See the live version'}</button>}
            {tab.report && <button disabled={busy} onClick={() => { if (confirm('Clear this report? The checked lines stay.')) onComplete(tab.key, null) }} className={`${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`}>Clear report</button>}
          </div>
        </div>
      )}
      {showLive && tab?.report ? (
        <div className="mx-auto max-w-3xl border border-slate-200 bg-white pt-4"><DailyReport report={tab.report} /></div>
      ) : s === 'loading' || !s ? <p className="text-sm text-slate-500">Building the Snap Shot for {tab?.label}… (it reads the whole day&apos;s results, so it can take a little while)</p>
        : s.error ? <p className="text-sm text-red-600">{s.error}</p>
        : !s.data ? <p className="text-sm text-slate-500">No Snap Shot data for this day.</p>
        : <>
          {gone.length > 0 && (
            <div className="mb-4 border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
              <div className="mb-1 flex items-center gap-2">
                <b className="text-amber-900">{gone.length} checked line{gone.length === 1 ? ' is' : 's are'} no longer on the Snap Shot</b>
                <span className="text-xs text-amber-800">(the day&apos;s results changed) — still in the report until removed</span>
                <button onClick={() => gone.forEach(p => drop(p))} className="ml-auto border border-amber-400 bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100">Remove all</button>
              </div>
              {gone.map(p => (
                <div key={p.id} className="flex items-center gap-2 border-t border-amber-200 py-1 text-xs text-slate-700">
                  <span className="font-semibold">{p.panel}:</span><span className="truncate">{p.cells.join(' · ')}</span>
                  <button onClick={() => drop(p)} className="ml-auto shrink-0 text-red-700 underline">Remove</button>
                </div>
              ))}
            </div>
          )}
          {/* one box per line (Kyle 2026-12-10: "remove the double check marks… if i pick something to go on the daily report, it
              automatically goes to the weekly report") */}
          <PickableSection data={s.data} totals={s.totals} highs={highs} tournaments={s.tournaments} picked={picked} onToggle={toggle} onSeen={id => seenRef.current.add(id)} saved={id => tab?.picks.find(p => p.id === id)} weekly={weeklySet} onUpdate={update} gender={gender} date={date} />
        </>}
      {/* the day's dual predictions vs the results, as at the bottom of the Snap Shot page */}
      <div className="mt-8 border-t border-slate-200 pt-6">
        <h2 className="mb-3 text-base font-bold text-slate-900">Dual Predictions — {date}</h2>
        <DualPredictionsClient gender={gender} date={date} />
      </div>
    </div>
  )
}

const WEEK_API = '/api/admin/weekly-report'
const mondayOfDay = (d: string) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10) }
const plusDay = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const weekLabel = (w: string) => `${weekName(w)} · ${fmtDay(w)} – ${fmtDay(plusDay(w, 6))}`   // Week 1 = Dec 7–13

function ReportSubTabs({ view, setView }: { view: 'day' | 'week'; setView: (v: 'day' | 'week') => void }) {
  return (
    <div className="mb-3 flex gap-1">
      {([['day', 'Daily Report'], ['week', "This Week's Report"]] as const).map(([k, l]) => (
        <button key={k} onClick={() => setView(k)} className={`border px-3 py-1 text-xs font-semibold ${view === k ? 'border-amber-600 bg-amber-500 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{l}</button>
      ))}
      <span className="ml-2 self-center text-xs text-slate-500">D = the day&apos;s report · W = this week&apos;s report</span>
    </div>
  )
}

/** This Week's Report as it is being built: the lines marked W on the week's Daily Reports (drafts too), each with its box
 *  (Kyle 2026-12-08: "as the week fills out, i can remove things from earlier matches") — a click saves at once; a line
 *  taken off stays listed, unchecked, until the page is opened again, so it can go back on */
function WeekBuilding({ gender, date, dirty, onWeekly }: { gender: 'M' | 'F'; date: string | null; dirty: boolean; onWeekly: (edition: string, pick: string, on: boolean) => void }) {
  const week = mondayOfDay(date ?? todayEt())
  const [res, setRes] = useState<{ results: Report } | { error: string } | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  // a line moved up or down (Kyle 2026-12-10: "give me the ability to change order"): the table's new order is saved on
  // each edition its lines come from
  const move = async (ti: number, i: number, d: -1 | 1) => {
    if (!res || 'error' in res) return
    const t = res.results.tables[ti], j = i + d
    if (!t.refs || j < 0 || j >= t.rows.length) return
    const rows = [...t.rows], refs = [...t.refs];
    [rows[i], rows[j]] = [rows[j], rows[i]]; [refs[i], refs[j]] = [refs[j], refs[i]]
    const n = t.headers.indexOf('#'); if (n >= 0) rows.forEach((r, x) => { rows[x] = [...r]; rows[x][n] = String(x + 1) })
    setRes({ results: { ...res.results, tables: res.results.tables.map((x, k) => (k === ti ? { ...x, rows, refs } : x)) } })
    const by = new Map<string, Record<string, number>>()
    refs.forEach((r, x) => by.set(r.edition, { ...(by.get(r.edition) ?? {}), [r.pick]: x }))
    setMsg(null)
    try {
      for (const [edition, positions] of by) {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, action: 'weekly_order', id: edition, positions }) })
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Failed (${r.status})`)
      }
    } catch (e) { setMsg(`Order not saved: ${e instanceof Error ? e.message : String(e)}`) }
  }
  useEffect(() => {
    setRes(null); setOff(new Set())
    fetch(`${WEEK_API}?gender=${gender}&week=${week}`).then(r => r.json()).then(j => setRes(j.error ? { error: j.error } : { results: j.results })).catch(e => setRes({ error: String(e) }))
  }, [gender, week])
  const flip = async (ref: { edition: string; pick: string }, on: boolean) => {
    const k = `${ref.edition}|${ref.pick}`
    setSaving(k); setMsg(null)
    setOff(o => { const n = new Set(o); if (on) n.delete(k); else n.add(k); return n })
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, action: 'weekly', id: ref.edition, pick: ref.pick, on }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `Failed (${r.status})`)
      onWeekly(ref.edition, ref.pick, on)
    } catch (e) {
      setOff(o => { const n = new Set(o); if (on) n.add(k); else n.delete(k); return n })   // back as it was
      setMsg(e instanceof Error ? e.message : String(e))
    }
    setSaving(null)
  }
  return (
    <div>
      <p className="mb-3 text-sm text-slate-600">This Week&apos;s Report for <b>{weekLabel(week)}</b>: every line on this week&apos;s Daily Reports, each table in order of what it measures (fastest first, highest rated first…). ▲ ▼ moves a line (your order is kept); uncheck a line to take it off. Both save right away. It goes on the public Weekly Report as each day&apos;s edition goes out.{dirty && <span className="ml-1 font-semibold text-amber-700">Lines you just checked show here once they save.</span>}</p>
      {msg && <p className="mb-2 text-sm text-red-600">{msg}</p>}
      {!res ? <p className="text-sm text-slate-500">Loading…</p> : 'error' in res ? <p className="text-sm text-red-600">{res.error}</p>
        : !res.results.tables.length ? <p className="text-sm text-slate-500">No Daily Report lines yet this week.</p>
        : <div className="max-w-5xl space-y-4">{res.results.tables.map((t, ti) => (
          <div key={t.panel} className="border border-slate-200 bg-white">
            <p className="bg-slate-800 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white">{t.panel}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-slate-200 bg-slate-50"><th className="w-12 px-1 py-1 text-[10px] font-semibold text-slate-400">Order</th><th className="w-8 px-2 py-1 text-[10px] font-semibold text-slate-400">On</th>{t.headers.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}</tr></thead>
                <tbody>{t.rows.map((r, i) => {
                  const ref = t.refs?.[i]; const k = ref ? `${ref.edition}|${ref.pick}` : ''
                  const on = !!ref && !off.has(k)
                  return (
                    <tr key={i} className={`border-b border-slate-100 last:border-0 ${on ? '' : 'text-slate-400 line-through'}`}>
                      <td className="whitespace-nowrap px-1 py-1 text-center">
                        <button disabled={!ref || i === 0} onClick={() => move(ti, i, -1)} className="px-1 text-xs text-slate-500 disabled:opacity-20" title="Move up">▲</button>
                        <button disabled={!ref || i === t.rows.length - 1} onClick={() => move(ti, i, 1)} className="px-1 text-xs text-slate-500 disabled:opacity-20" title="Move down">▼</button>
                      </td>
                      <td className="px-2 py-1 text-center">{ref && <input type="checkbox" checked={on} disabled={saving === k} onChange={e => flip(ref, e.target.checked)} className="h-4 w-4 cursor-pointer accent-amber-500" title={on ? "Take this line off This Week's Report" : 'Put it back on'} />}</td>
                      {r.map((c, j) => <td key={j} className="whitespace-nowrap px-3 py-1">{c || '—'}</td>)}
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          </div>
        ))}</div>}
    </div>
  )
}

/** The Weekly Report tab (Kyle 2026-12-08): the Upcoming Week Snap Shot — build it for a week, check the lines, publish
 *  them (usually Sunday, for the coming week). A published line drops off the public report once its day has passed. */
/** The Tournament Report (Kyle 2026-12-16: "if a day has duals and tournaments - that daily report should have the regular
 *  report and the tournament report inside that article"): the open edition's match day, built from the placements and
 *  team scores on file. It goes out inside the edition as a third tab beside Article and Daily Report. Sections and
 *  single tournaments switch off; every click saves. What shows on the right is exactly what a reader gets. */
function TournamentTab({ gender, ed }: { gender: 'M' | 'F'; ed: Edition }) {
  const date = ed.covers_date
  const [data, setData] = useState<TournamentReportData | null>(null)
  const [settings, setSettings] = useState<TRSettings | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!date) return
    setData(null); setSettings(null); setMsg(null)
    fetch(`/api/admin/tournament-report?gender=${gender}&date=${date}`).then(r => r.json()).then(j => { if (j.error) setMsg(j.error); else { setData(j.data); setSettings(j.settings) } }).catch(e => setMsg(String(e)))
  }, [gender, date])
  if (!date) return <p className="text-sm text-slate-500">Pick this edition&apos;s match day first (Article tab).</p>
  const send = (next: TRSettings) => {
    setSettings(next); setBusy(true)
    fetch('/api/admin/tournament-report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, date, ...(next.on === null ? {} : { on: next.on }), offTournaments: next.offTournaments, offSections: next.offSections }) })
      .then(r => r.json()).then(j => { if (j.error) setMsg(j.error); else setSettings(j.settings) }).catch(e => setMsg(String(e))).finally(() => setBusy(false))
  }
  const flip = (list: 'offTournaments' | 'offSections', id: string) => settings && send({ ...settings, [list]: settings[list].includes(id) ? settings[list].filter(x => x !== id) : [...settings[list], id] })
  const isDraft = ed.status === 'draft'
  const live = !!ed.publish_at && new Date(ed.publish_at) <= new Date()
  // not chosen yet: a From Yesterday draft carries it (publishing saves that); an edition already out stays without it
  const on = settings ? settings.on ?? (isDraft && ed.kind === 'from_yesterday') : false
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm">
        <b className="text-slate-800">Tournaments of {fmtDay(date)}</b>
        {settings && <label className="flex items-center gap-2 font-semibold text-slate-800"><input type="checkbox" disabled={busy} checked={on} onChange={e => send({ ...settings, on: e.target.checked })} />In this edition</label>}
        {settings && (on
          ? <span className="bg-green-100 px-1.5 text-xs font-semibold text-green-800">{live ? 'On the site inside this edition' : 'Goes out inside this edition'}</span>
          : <span className="bg-amber-100 px-1.5 text-xs font-semibold text-amber-800">Not in this edition</span>)}
        <span className="text-xs text-slate-500">Readers get it as a Tournament Report tab beside Article and Daily Report.</span>
      </div>
      {msg && <p className="border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700">{msg}</p>}
      {!data || !settings ? (!msg && <p className="text-sm text-slate-500">Reading the day&apos;s tournaments…</p>) : !data.tournaments.length ? <p className="text-sm text-slate-500">No tournament that ended this day has placements or team scores on file{on ? '. The tab stays off the edition until one does; a tournament imported later joins by itself.' : '.'}</p> : (
        <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
          <div className="space-y-3 text-sm">
            <div className="border border-slate-200 p-3">
              <b className="text-slate-800">Sections</b>
              {TR_SECTIONS.map(x => <label key={x.key} className="mt-1 flex items-center gap-2"><input type="checkbox" disabled={busy} checked={!settings.offSections.includes(x.key)} onChange={() => flip('offSections', x.key)} />{x.label}</label>)}
            </div>
            <div className="border border-slate-200 p-3">
              <b className="text-slate-800">Tournaments ({data.tournaments.length - settings.offTournaments.filter(id => data.tournaments.some(t => t.id === id)).length} of {data.tournaments.length} on)</b>
              {data.tournaments.map(t => <label key={t.id} className="mt-1 flex items-start gap-2"><input type="checkbox" className="mt-1" disabled={busy} checked={!settings.offTournaments.includes(t.id)} onChange={() => flip('offTournaments', t.id)} /><span>{t.name} <span className="text-xs text-slate-500">· {t.weights.length} weights{t.weights.some(w => !w.places.some(p => p.place === 1)) ? ` · ${t.weights.filter(w => !w.places.some(p => p.place === 1)).length} with no champion on file` : ''}{t.teams.length ? '' : ' · no team scores'}</span></span></label>)}
            </div>
            <p className="text-xs text-slate-500">Changes save as you click{on && live ? ' and show on the site within a couple of minutes' : ''}. A tournament imported later joins its day by itself.</p>
          </div>
          <div className={`border border-slate-200 bg-white ${on ? '' : 'opacity-60'}`}><TournamentReportView g={gender} data={data} settings={settings} /></div>
        </div>
      )}
    </div>
  )
}

function WeeklyTab({ gender }: { gender: 'M' | 'F' }) {
  const today = todayEt()
  const sunday = new Date(`${today}T12:00:00Z`).getUTCDay() === 0
  const [week, setWeek] = useState(mondayOfDay(sunday ? plusDay(today, 1) : today))
  const [row, setRow] = useState<{ status: string; picks: Pick[]; published_at: string | null } | null>(null)
  const [picks, setPicks] = useState<Pick[]>([])
  const [dirty, setDirty] = useState(false)
  type Panels = { title: string; badge?: string; headers: string[]; rows: { key: string; date: string; cells: string[] }[] }[]
  const [snap, setSnap] = useState<{ tabs: { key: string; label: string; panels: Panels }[] } | 'loading' | null>(null)
  const [secTab, setSecTab] = useState('State')   // State, then each section (Kyle 2026-12-08)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  useEffect(() => {
    setRow(null); setPicks([]); setSnap(null); setDirty(false); setMsg(null)
    fetch(`${WEEK_API}?gender=${gender}&week=${week}`).then(r => r.json()).then(j => {
      if (j.error) { setMsg(j.error); return }
      if (j.missing) setMsg(j.missing)
      setRow(j.report); setPicks((j.report?.picks ?? []) as Pick[])
    }).catch(e => setMsg(String(e)))
  }, [gender, week])
  const allPanels = useMemo(() => (snap && snap !== 'loading' ? snap.tabs.flatMap((t, ti) => t.panels.map((p, pi) => ({ p, order: ti * 100 + pi }))) : []), [snap])
  const dateOf = useMemo(() => new Map<string, string>(allPanels.flatMap(({ p }) => p.rows.map(r => [`${p.title}|${r.key}`, r.date] as [string, string]))), [allPanels])
  // each line's place in the published report: its tab, then its table (State first, then the sections)
  const orderOf = useMemo(() => new Map<string, number>(allPanels.flatMap(({ p, order }) => p.rows.map(r => [`${p.title}|${r.key}`, order] as [string, number]))), [allPanels])
  const picked = useMemo(() => new Set(picks.map(p => p.id)), [picks])
  const fill = (p: Pick, was?: Pick): Pick => ({ ...p, date: dateOf.get(p.id) ?? was?.date, order: orderOf.get(p.id) ?? was?.order ?? p.order })
  const toggle = (p: Pick, on: boolean) => { setDirty(true); setPicks(ps => (on ? (ps.some(x => x.id === p.id) ? ps.map(x => (x.id === p.id ? fill(p, x) : x)) : [...ps, fill(p)]) : ps.filter(x => x.id !== p.id))) }
  const update = (p: Pick) => { setDirty(true); setPicks(ps => ps.map(x => (x.id === p.id ? fill(p, x) : x))) }
  const build = () => { setSnap('loading'); fetch(`${WEEK_API}?gender=${gender}&week=${week}&source=1`).then(r => r.json()).then(j => { if (j.error) { setMsg(j.error); setSnap(null) } else setSnap(j.snapshot) }).catch(e => { setMsg(String(e)); setSnap(null) }) }
  const send = (action: 'save' | 'publish' | 'unpublish') => {
    if (action === 'publish' && !confirm(`Publish the Upcoming Week for ${weekLabel(week)} (${picks.length} lines)? It goes on the public Weekly Report now.`)) return
    setBusy(true); setMsg(null)
    fetch(WEEK_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, week, action, picks }) }).then(r => r.json())
      .then(j => { if (j.error) setMsg(j.error); else { setRow(j.report); setDirty(false); setMsg(action === 'publish' ? 'Published — on the public Weekly Report now.' : action === 'unpublish' ? 'Taken off the public page.' : 'Saved.') } })
      .catch(e => setMsg(String(e))).finally(() => setBusy(false))
  }
  const live = picks.filter(p => !p.date || p.date >= today)
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-slate-800">Upcoming Week</span>
        <label className="text-slate-600">Week of <input type="date" value={week} onChange={e => e.target.value && setWeek(mondayOfDay(e.target.value))} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
        <span className="text-xs text-slate-500">{weekLabel(week)}</span>
        <span className={`ml-2 px-1.5 text-xs font-semibold ${row?.status === 'published' ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'}`}>{row?.status === 'published' ? `Published${row.published_at ? ` ${new Date(row.published_at).toLocaleString()}` : ''}` : row ? 'Draft' : 'Not started'}{dirty ? ' · unsaved changes' : ''}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button disabled={busy || snap === 'loading'} onClick={build} className={`${btn} border-slate-900 bg-slate-900 text-white hover:bg-slate-700`}>{snap === 'loading' ? 'Building… (about 40 s)' : snap ? 'Rebuild Snap Shot' : 'Build Snap Shot'}</button>
          <button disabled={busy || !dirty} onClick={() => send('save')} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Save</button>
          <button disabled={busy || !picks.length} onClick={() => setPreview(v => !v)} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>{preview ? 'Back to the Snap Shot' : 'Preview'}</button>
          <button disabled={busy || !picks.length} onClick={() => send('publish')} className={`${btn} border-blue-700 bg-blue-600 text-white hover:bg-blue-500`}>{row?.status === 'published' ? 'Publish again' : 'Publish'}</button>
          {row?.status === 'published' && <button disabled={busy} onClick={() => send('unpublish')} className={`${btn} border-red-300 bg-white text-red-700 hover:bg-red-50`}>Unpublish</button>}
        </div>
      </div>
      {msg && <p className="mb-3 border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{msg}</p>}
      <p className="mb-3 text-xs text-slate-500"><b>{picks.length}</b> line{picks.length === 1 ? '' : 's'} checked{picks.length !== live.length ? ` · ${picks.length - live.length} already past (the public page leaves those out)` : ''}. Check the lines to show; Publish puts them on the public Weekly Report → Upcoming Week.</p>
      {preview ? <div className="max-w-4xl border border-slate-200 bg-white pt-4"><DailyReport report={buildReport(live)} bare /></div>
        : !snap ? <p className="text-sm text-slate-500">Click <b>Build Snap Shot</b> to see the week: its biggest duals, the ranked teams&apos; duals, matchups to watch and the tournaments.</p>
        : snap === 'loading' ? <p className="text-sm text-slate-500">Building the week — every dual&apos;s projected lineups and the matchups in them. It takes about 40 seconds.</p>
        : <>
          <div className="mb-3 flex flex-wrap gap-1">
            {snap.tabs.map(t => {
              const n = picks.filter(p => t.panels.some(x => p.id.startsWith(`${x.title}|`))).length
              return <button key={t.key} onClick={() => setSecTab(t.key)} className={`border px-3 py-1 text-sm font-semibold ${secTab === t.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{t.label}{n ? ` · ${n}` : ''}</button>
            })}
          </div>
          <PickablePanels key={secTab} panels={(snap.tabs.find(t => t.key === secTab) ?? snap.tabs[0]).panels} picked={picked} onToggle={toggle} onUpdate={update} saved={id => picks.find(p => p.id === id)} />
        </>}
    </div>
  )
}

function PreviewModal({ edition, tournaments, gender, onClose }: { edition: PublicEdition; tournaments: DayTournaments | null; gender: 'M' | 'F'; onClose: () => void }) {
  const look = useSiteLook()
  const font = fontStack(look.font) ?? "'Stardos Stencil', serif"
  const [mobile, setMobile] = useState(false)
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div className="mx-auto max-w-4xl bg-white p-4" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <span className="font-semibold">Preview — as the page shows it</span>
          {!edition.live && edition.publish_at && <span className="text-xs text-slate-500">(goes out {fmtEastern(edition.publish_at)})</span>}
          <label className="ml-auto flex items-center gap-1 text-xs"><input type="checkbox" checked={mobile} onChange={e => setMobile(e.target.checked)} /> Phone</label>
          <button onClick={onClose} className="border border-slate-300 px-2 py-0.5 text-xs">Close</button>
        </div>
        <div className={mobile ? 'mx-auto w-[390px] border-[10px] border-slate-900' : ''}>
          <SevenThingsEdition edition={edition} gender={gender} mobile={mobile} font={font} tournamentData={tournaments} />
        </div>
      </div>
    </div>
  )
}

type EmailPreview = { id: string; subject: string; html: string; onList: number | null; goesTo: number | null; sent: number | null; listError?: string }

/** the 7 Things List email (Kyle 2026-12-09): as fans get it, wide or phone; Send me a test; Send to the list */
function EmailModal({ email, busy, canSend, onTest, onSend, onClose }: { email: EmailPreview; busy: boolean; canSend: boolean; onTest: () => void; onSend: () => void; onClose: () => void }) {
  const [mobile, setMobile] = useState(false)
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div className="mx-auto max-w-4xl bg-white p-4" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Email — as the 7 Things List gets it</span>
          <label className="ml-auto flex items-center gap-1 text-xs"><input type="checkbox" checked={mobile} onChange={e => setMobile(e.target.checked)} /> Phone</label>
          <button disabled={busy} onClick={onTest} className="border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100 disabled:opacity-50">Send me a test</button>
          <button disabled={busy || !canSend} onClick={onSend} title={canSend ? undefined : 'Publish it first'} className="border border-blue-700 bg-blue-600 px-2 py-0.5 text-xs text-white hover:bg-blue-500 disabled:opacity-50">Send to the list</button>
          <button onClick={onClose} className="border border-slate-300 px-2 py-0.5 text-xs">Close</button>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Subject: <b>{email.subject}</b> · {email.listError ? 'The list tables are not set up yet (run the migration).' : `${email.onList} on the list · goes to ${email.goesTo} by their choices · already sent ${email.sent}`}
        </p>
        <iframe title="email" srcDoc={email.html} className={`mx-auto block h-[75vh] border border-slate-300 ${mobile ? 'w-[390px]' : 'w-full'}`} />
      </div>
    </div>
  )
}
