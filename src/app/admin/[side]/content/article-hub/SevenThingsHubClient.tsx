'use client'
// 7 Things Hub (Kyle 2026-12-07; replaces the Article Hub). Two tabs:
//   Article       two sub-tabs, one draft at a time ("using one turns off the other"):
//                   From Yesterday  standard: the match day, the sections (each on unless made silent), a State tab (off),
//                                   every tab with its Daily Report
//                   Blank           a title, any State / section / group / district / region / county / conference tabs,
//                                   each with its report on or off
//                 each tab: 7 text boxes (spell check; bold, underline, strike-through, highlight) ranked with ▲ ▼
//                 Save, Publish (8 AM — see src/lib/sevenThings.ts publishTime), Preview (as the page shows it)
//   Daily Report  a tab for every article tab with its report on: that tab's Snap Shot with a checkbox on every line;
//                 Complete Report freezes the checked lines (with their tables' headers) and shows the live version
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PickableSection } from '@/app/admin/[side]/snapshot/SnapshotClient'
import { DailyReport, SevenThingsEdition } from '@/components/site/rankings/SevenThingsEdition'
import { useSiteLook } from '@/components/site/SiteLookProvider'
import { fontStack } from '@/lib/siteLook'
import type { SectionData } from '@/lib/snapshot/types'
import { fmtEastern, plain, THINGS, type Edition, type Pick, type PublicEdition, type Tab, type TabOptions } from '@/lib/sevenThingsShared'

type Listed = { id: string; kind: string; title: string; covers_date: string | null; publish_at: string; issue: number | null; status: string }
type HubData = { draft: Edition | null; editions: Listed[]; options: TabOptions; now: string }

const API = '/api/admin/seven-things'
const todayEt = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const btn = 'px-3 py-1.5 text-sm font-semibold border transition-colors disabled:opacity-40'
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? `Failed (${r.status})`)
  return j as T
}

export function SevenThingsHubClient({ gender }: { gender: 'M' | 'F' }) {
  const [hub, setHub] = useState<HubData | null>(null)
  const [ed, setEd] = useState<Edition | null>(null)          // the edition open in the workspace
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [top, setTop] = useState<'article' | 'report'>('article')
  const [sub, setSub] = useState<'from_yesterday' | 'custom'>('from_yesterday')
  const [preview, setPreview] = useState<PublicEdition | null>(null)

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
  const patchEd = (f: (e: Edition) => Edition) => { setEd(e => (e ? f(e) : e)); setDirty(true) }
  const patchTab = (key: string, f: (t: Tab) => Tab) => patchEd(e => ({ ...e, tabs: e.tabs.map(t => (t.key === key ? f(t) : t)) }))

  /** save; `complete` = the tab whose checked lines become its report (true) or whose report is cleared (null) */
  const save = (complete?: { key: string; report: true | null }) => run(async () => {
    if (!ed) return
    const tabs = ed.tabs.map(t => (complete && t.key === complete.key ? { ...t, report: complete.report } : t))
    const { edition } = await call<{ edition: Edition }>({ gender, action: 'save', id: ed.id, title: ed.title, covers_date: ed.covers_date, tabs })
    setEd(edition); setDirty(false); setMsg(complete ? (complete.report ? 'Report completed.' : 'Report cleared.') : 'Saved.')
  })

  const start = (kind: 'from_yesterday' | 'custom', covers: string) => run(async () => {
    const { edition } = await call<{ edition: Edition }>({ gender, action: 'start', kind, covers_date: covers })
    await refresh(edition)
  })

  const publish = () => run(async () => {
    if (!ed) return
    if (dirty) await call({ gender, action: 'save', id: ed.id, title: ed.title, covers_date: ed.covers_date, tabs: ed.tabs })
    if (!confirm('Publish this 7 Things? It goes out at the next 8 AM (right away if that time has passed).')) return
    const { edition } = await call<{ edition: Edition }>({ gender, action: 'publish', id: ed.id })
    await refresh(edition)
    setMsg(`Published — No. ${edition.issue}, goes out ${fmtEastern(edition.publish_at!)}.`)
  })

  const openPreview = (id: string) => run(async () => {
    if (ed && id === ed.id && dirty) await save()
    const r = await fetch(`${API}?gender=${gender}&preview=${id}`)
    const j = await r.json()
    if (!r.ok) throw new Error(j.error ?? 'Preview failed')
    setPreview(j.edition)
  })

  if (!hub) return <p className="text-sm text-slate-500">{err ?? 'Loading…'}</p>
  const draft = hub.draft
  const editingPublished = !!ed && ed.status === 'scheduled'
  const live = !!ed?.publish_at && new Date(ed.publish_at) <= new Date()

  return (
    <div>
      {/* Article | Daily Report */}
      <div className="mb-4 flex border-b border-slate-200">
        {([['article', 'Article'], ['report', 'Daily Report']] as const).map(([k, l]) => (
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
            {dirty && ' · unsaved changes'}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button disabled={busy || !dirty} onClick={() => save()} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Save</button>
            <button disabled={busy} onClick={() => openPreview(ed.id)} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Preview</button>
            {ed.status === 'draft' && <button disabled={busy} onClick={publish} className={`${btn} border-blue-700 bg-blue-600 text-white hover:bg-blue-500`}>Publish</button>}
            {editingPublished && !live && (
              <button disabled={busy} onClick={() => run(async () => { const { edition } = await call<{ edition: Edition }>({ gender, action: 'unpublish', id: ed.id }); await refresh(edition) })} className={`${btn} border-slate-300 bg-white hover:bg-slate-100`}>Unpublish</button>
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
              : <StartPanel kind={sub} busy={busy} onStart={start} />
          ) : (
            <Workspace ed={ed} options={hub.options} patchEd={patchEd} patchTab={patchTab} />
          )}
          <Published editions={hub.editions} openId={ed?.id} onOpen={id => run(async () => {
            const r = await fetch(`${API}?gender=${gender}&id=${id}`); const j = await r.json()
            if (!r.ok) throw new Error(j.error); setEd(j.edition); setSub(j.edition.kind); setDirty(false)
          })} onPreview={openPreview} />
        </>
      ) : (
        ed ? <ReportTab ed={ed} gender={gender} patchTab={patchTab} onComplete={(key, report) => save({ key, report })} busy={busy} dirty={dirty} onSave={() => save()} />
          : <p className="text-sm text-slate-500">Start an article first: its tabs with a report on show up here.</p>
      )}

      {preview && <PreviewModal edition={preview} gender={gender} onClose={() => setPreview(null)} />}
    </div>
  )
}

function StartPanel({ kind, busy, onStart }: { kind: 'from_yesterday' | 'custom'; busy: boolean; onStart: (k: 'from_yesterday' | 'custom', covers: string) => void }) {
  const [day, setDay] = useState(todayEt())
  return (
    <div className="border border-dashed border-slate-300 p-6 text-center">
      {kind === 'from_yesterday' ? <>
        <p className="mb-3 text-sm text-slate-600">From Yesterday covers one match day and posts at 8 AM the next morning.</p>
        <label className="mr-2 text-sm font-semibold text-slate-700">Match day <input type="date" value={day} onChange={e => setDay(e.target.value)} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
        <span className="text-xs text-slate-500">posts {fmtDay(new Date(Date.parse(`${day}T12:00:00Z`) + 864e5).toISOString().slice(0, 10))} at 8 AM</span>
      </> : <p className="mb-3 text-sm text-slate-600">A blank article: your title and any tabs. It posts at the next 8 AM.</p>}
      <div className="mt-4"><button disabled={busy} onClick={() => onStart(kind, day)} className={`${btn} border-blue-700 bg-blue-600 text-white hover:bg-blue-500`}>Start {kind === 'custom' ? 'a blank article' : 'From Yesterday'}</button></div>
    </div>
  )
}

function Workspace({ ed, options, patchEd, patchTab }: { ed: Edition; options: TabOptions; patchEd: (f: (e: Edition) => Edition) => void; patchTab: (k: string, f: (t: Tab) => Tab) => void }) {
  const fy = ed.kind === 'from_yesterday'
  const [active, setActive] = useState(ed.tabs.find(t => t.on)?.key ?? ed.tabs[0]?.key ?? '')
  const tab = ed.tabs.find(t => t.key === active) ?? ed.tabs[0]
  const [addKind, setAddKind] = useState(options[0]?.kind ?? '')
  const [addKey, setAddKey] = useState('')
  const kindOpts = options.find(o => o.kind === addKind)?.options.filter(o => !ed.tabs.some(t => t.key === o.key)) ?? []
  const draft = ed.status === 'draft'

  return (
    <div className="space-y-4">
      {fy ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold text-slate-800">Title: From Yesterday</span>
          <label className="text-slate-600">Match day <input type="date" disabled={!draft} value={ed.covers_date ?? ''} onChange={e => patchEd(x => ({ ...x, covers_date: e.target.value }))} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
          {ed.covers_date && <span className="text-xs text-slate-500">posts {fmtDay(new Date(Date.parse(`${ed.covers_date}T12:00:00Z`) + 864e5).toISOString().slice(0, 10))} at 8 AM</span>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="font-semibold text-slate-800">Title <input value={ed.title} onChange={e => patchEd(x => ({ ...x, title: e.target.value }))} placeholder="The article's title" className="ml-1 w-80 border border-slate-300 px-2 py-1 text-sm" /></label>
          <label className="text-slate-600">Report day <input type="date" disabled={!draft} value={ed.covers_date ?? ''} onChange={e => patchEd(x => ({ ...x, covers_date: e.target.value }))} className="ml-1 border border-slate-300 px-2 py-1 font-mono text-sm" /></label>
        </div>
      )}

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
        {tab ? <Boxes key={`${ed.id}-${tab.key}`} tab={tab} onChange={things => patchTab(tab.key, t => ({ ...t, things }))} /> : <p className="p-4 text-sm text-slate-400">Add a tab to start writing.</p>}
      </div>
    </div>
  )
}

/** the 7 boxes, ranked: ▲ ▼ move a box; the number is its place */
function Boxes({ tab, onChange }: { tab: Tab; onChange: (things: string[]) => void }) {
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= tab.things.length) return; const n = [...tab.things]; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  return (
    <div className="divide-y divide-slate-100">
      {!tab.on && <p className="bg-amber-50 px-3 py-1.5 text-xs text-amber-800">This tab is {tab.key === 'state' ? 'off' : 'silent'} — it won&apos;t show on the page.</p>}
      {tab.things.map((html, i) => (
        <div key={i} className="flex gap-3 px-3 py-2">
          <div className="flex w-8 shrink-0 flex-col items-center">
            <button onClick={() => move(i, -1)} disabled={i === 0} className="text-xs text-slate-500 disabled:opacity-20" title="Move up">▲</button>
            <span className="flex h-7 w-7 items-center justify-center bg-red-600 text-sm font-bold text-white">{i + 1}</span>
            <button onClick={() => move(i, 1)} disabled={i === tab.things.length - 1} className="text-xs text-slate-500 disabled:opacity-20" title="Move down">▼</button>
          </div>
          <RichBox value={html} onChange={v => { const n = [...tab.things]; n[i] = v; onChange(n) }} />
        </div>
      ))}
      <p className="px-3 py-1.5 text-xs text-slate-400">{tab.things.filter(t => plain(t)).length} of {THINGS} written · empty boxes don&apos;t show</p>
    </div>
  )
}

/** a text box with the browser's spell check and a small toolbar */
function RichBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value }, [value])
  const cmd = (c: string, v?: string) => { ref.current?.focus(); document.execCommand(c, false, v); onChange(ref.current?.innerHTML ?? '') }
  const tool = 'h-7 min-w-7 border border-slate-300 bg-white px-1.5 text-xs hover:bg-slate-100'
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 flex gap-1">
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('bold') }} className={`${tool} font-bold`} title="Bold (⌘B)">B</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('underline') }} className={`${tool} underline`} title="Underline (⌘U)">U</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('strikeThrough') }} className={`${tool} line-through`} title="Strike-through">S</button>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('hiliteColor', '#fde047') }} className={tool} title="Highlight"><span className="bg-yellow-300 px-0.5">H</span></button>
        <button type="button" onMouseDown={e => { e.preventDefault(); cmd('removeFormat') }} className={`${tool} text-slate-500`} title="Clear the formatting on the selection">Clear</button>
      </div>
      <div ref={ref} contentEditable suppressContentEditableWarning spellCheck lang="en"
        onInput={e => onChange((e.target as HTMLDivElement).innerHTML)}
        className="seven-thing min-h-[52px] border border-slate-300 bg-white px-2 py-1.5 text-sm leading-snug outline-none focus:border-blue-500" />
      <style>{`.seven-thing mark{background:#fde047}`}</style>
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
        <thead className="bg-slate-50"><tr>{['No.', 'Title', 'Goes out', '', ''].map((h, i) => <th key={i} className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">{h}</th>)}</tr></thead>
        <tbody>
          {editions.map(e => {
            const isLive = Date.parse(e.publish_at) <= now
            return (
              <tr key={e.id} className={`border-t border-slate-100 ${e.id === openId ? 'bg-blue-50' : ''}`}>
                <td className="px-3 py-1 font-mono">{e.issue}</td>
                <td className="px-3 py-1">{e.title}</td>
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
function ReportTab({ ed, gender, patchTab, onComplete, busy, dirty, onSave }: {
  ed: Edition; gender: 'M' | 'F'; patchTab: (k: string, f: (t: Tab) => Tab) => void; onComplete: (key: string, report: true | null) => void; busy: boolean; dirty: boolean; onSave: () => void
}) {
  const tabs = ed.tabs.filter(t => t.on && t.report_on)
  const [active, setActive] = useState(tabs[0]?.key ?? '')
  const tab = tabs.find(t => t.key === active) ?? tabs[0]
  const [src, setSrc] = useState<Record<string, { data: SectionData | null; error?: string } | 'loading'>>({})
  const date = ed.covers_date
  const k = tab && date ? `${date}|${tab.key}` : ''
  useEffect(() => {
    if (!k || src[k]) return
    setSrc(s => ({ ...s, [k]: 'loading' }))
    fetch(`${API}/source?gender=${gender}&date=${date}&key=${encodeURIComponent(tab!.key)}`).then(r => r.json())
      .then(j => setSrc(s => ({ ...s, [k]: j.error ? { data: null, error: j.error } : { data: j.data } })))
      .catch(e => setSrc(s => ({ ...s, [k]: { data: null, error: String(e) } })))
  }, [k, src, gender, date, tab])
  const picked = useMemo(() => new Set((tab?.picks ?? []).map(p => p.id)), [tab])
  const toggle = (p: Pick, on: boolean) => tab && patchTab(tab.key, t => ({ ...t, picks: on ? [...t.picks.filter(x => x.id !== p.id), p] : t.picks.filter(x => x.id !== p.id) }))
  const [showLive, setShowLive] = useState(false)

  if (!tabs.length) return <p className="text-sm text-slate-500">No tab in this article has its report on.</p>
  if (!date) return <p className="text-sm text-slate-500">Set the {ed.kind === 'from_yesterday' ? 'match day' : 'report day'} on the Article tab first.</p>
  const s = src[k]
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1">
        {tabs.map(t => (
          <button key={t.key} onClick={() => { setActive(t.key); setShowLive(false) }} className={`border px-3 py-1 text-sm font-semibold ${t.key === tab?.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {t.label}{t.picks.length ? ` · ${t.picks.length}` : ''}{t.report ? ' ✓' : ''}
          </button>
        ))}
        <span className="ml-2 text-xs text-slate-500">Snap Shot for {fmtDay(date)}</span>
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
        : <PickableSection data={s.data} picked={picked} onToggle={toggle} />}
    </div>
  )
}

function PreviewModal({ edition, gender, onClose }: { edition: PublicEdition; gender: 'M' | 'F'; onClose: () => void }) {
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
          <SevenThingsEdition edition={edition} gender={gender} mobile={mobile} font={font} />
        </div>
      </div>
    </div>
  )
}
