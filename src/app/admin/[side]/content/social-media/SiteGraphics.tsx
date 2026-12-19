'use client'
// From the site (Kyle 2026-12-18): graphics made from what the site already knows, all in one look and one screen —
//   Tonight in Jersey   the map as a full-phone graphic, with the match-ups picked for it listed under the state
//   Night schedule      "night schedules where they can choose the matches they want to list"
//   Daily Report        "once a daily report is run - they can choose stuff to add": any table of a completed report
//   Tournament          "tournament winner lists … show the entire podium and fade out of state guys and keep in state
//                        guys bold and highlighted"
// Pick the source, check what goes on it, pick a size and color, Download — or Send to Create to put text and stickers
// over it. Stories keep everything inside Instagram's clear area. Drawing: src/lib/socialGraphics.ts.
import { useEffect, useMemo, useRef, useState } from 'react'
import { POST_SIZES, type PostSize } from '@/lib/socialDesign'
import { templatesFor } from '@/lib/socialTemplates'
import { THEMES, templateTheme, dayLabel, drawCard, drawNight, drawTable, nightHeading, paginate, timeLabel, type CardBout, type Fonts, type GRow, type GTable, type NightLine, type NightTeam } from '@/lib/socialGraphics'
import type { MapEvent, NightMap } from '@/lib/nightMap'
import type { Tab } from '@/lib/sevenThingsShared'

type Rank = { state: number | null; sec: string | null; secRank: number | null }
type Source = 'map' | 'schedule' | 'card' | 'report' | 'tournament'
type Listed = { id: string; title: string; issue: number | null; status: string; covers_date: string | null }
type TRow = { weight: number; place: number; name: string; school: string; nj: boolean }
type Tourn = { id: string; name: string; date: string; depth: number | null; placed: boolean }
const text = (s: string) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
const SOURCES: [Source, string][] = [['map', 'Tonight in Jersey map'], ['schedule', 'Night schedule'], ['card', 'Match card'], ['report', 'Daily Report'], ['tournament', 'Tournament']]
const MAP_PICKS = 18
const SHORT: Record<string, string> = { 'North I': 'N1', 'North II': 'N2', Central: 'C', South: 'S', North: 'N' }

export function SiteGraphics({ gender, fonts, start }: { gender: 'M' | 'F'; fonts: Fonts; start?: { source?: Source; edition?: string } }) {
  const [source, setSource] = useState<Source>(start?.source ?? 'map')
  const [size, setSize] = useState<PostSize>('story')
  const [theme, setTheme] = useState(gender === 'F' ? 'crimson' : 'navy')
  const [title, setTitle] = useState('')          // typed over the made title; empty = the made one
  const [page, setPage] = useState(0)
  const [note, setNote] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // the look: one of the three plain colors, or one of this side's templates (Kyle 2026-12-18: "from the site should
  // have some template options")
  const templates = useMemo(() => templatesFor(gender), [gender])
  const th = THEMES.find(t => t.key === theme) ?? (templates.find(t => t.key === theme) ? templateTheme(templates.find(t => t.key === theme)!) : THEMES[0])

  // ── the night (map + schedule)
  const [date, setDate] = useState('')
  const [night, setNight] = useState<NightMap | null>(null)
  const [picks, setPicks] = useState<Set<string>>(new Set())
  const [ranks, setRanks] = useState<Record<number, Rank>>({})
  const [sections, setSections] = useState<string[]>([])
  const [split, setSplit] = useState(false)       // the schedule as a State-ranked list, then a list for each section
  useEffect(() => {
    if (source !== 'map' && source !== 'schedule' && source !== 'card') return
    setNight(null)
    fetch(`/api/admin/social-data?kind=night&gender=${gender}${date ? `&date=${date}` : ''}`).then(r => r.json()).then(j => { if (j.error) { setNote(j.error); return } setNight(j.map); setRanks(j.ranks ?? {}); setSections(j.sections ?? []); setPicks(new Set()); if (!date) setDate(j.map.date) }).catch(() => setNote('Could not load that day'))
  }, [gender, date, source])
  // a team's rank: its State rank comes first; a team off the State list shows its section rank (Kyle 2026-12-18:
  // "state ranking is highest, but we should also include the opposing team's sectional ranking if they have it")
  const duals = (e: MapEvent) => e.kind !== 'tournament' && e.kind !== 'dual_tournament'
  const inState = (e: MapEvent) => e.teams.some(t => ranks[t.id]?.state)
  const inSection = (e: MapEvent, sec: string) => e.teams.some(t => ranks[t.id]?.sec === sec)
  const best = useMemo(() => (e: MapEvent) => Math.min(999, ...e.teams.map(t => ranks[t.id]?.state ?? (ranks[t.id]?.secRank ? 100 + ranks[t.id].secRank! : 999))), [ranks])
  const stateNote = (e: MapEvent) => { const r = e.teams.filter(t => ranks[t.id]?.state).sort((a, b) => ranks[a.id].state! - ranks[b.id].state!); return r.length ? `State ${r.slice(0, 4).map(t => `#${ranks[t.id].state} ${t.name}`).join(', ')}${r.length > 4 ? ` +${r.length - 4}` : ''}` : '' }
  const sectionNote = (e: MapEvent) => { const r = e.teams.filter(t => !ranks[t.id]?.state && ranks[t.id]?.secRank).sort((a, b) => ranks[a.id].secRank! - ranks[b.id].secRank!); return r.length ? r.slice(0, 4).map(t => `${ranks[t.id].sec} #${ranks[t.id].secRank} ${t.name}`).join(', ') + (r.length > 4 ? ` +${r.length - 4}` : '') : '' }
  // the match-up as printed on a graphic: "#4 Bergen Catholic at Don Bosco (North I #6)" — a State-ranked team gets its
  // rank in front of its name (Kyle 2026-12-18: "add rank"), a team ranked only in its section gets that after it; a
  // tournament's own name is left alone
  const printed = (e: MapEvent) => {
    if (!duals(e)) return e.title
    let t = e.title
    for (const team of [...e.teams].filter(x => ranks[x.id]).sort((a, b) => b.name.length - a.name.length)) {
      const r = ranks[team.id]
      t = t.replace(new RegExp(`(?<![\\w#/-])${team.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/-])`), r.state ? `#${r.state} ${team.name}` : `${team.name} (${r.sec} #${r.secRank})`)
    }
    return t
  }
  const events = useMemo(() => {
    const seen = new Set<string>(), out: MapEvent[] = []
    for (const e of [...(night?.points.flatMap(p => p.events) ?? []), ...(night?.unplaced ?? [])]) if (!seen.has(e.id)) { seen.add(e.id); out.push(e) }
    const big = (e: MapEvent) => (e.kind === 'tournament' || e.kind === 'dual_tournament' ? 0 : 1)
    // tournaments first, then the matches with State-ranked teams (best rank first), then section-ranked, then by time
    return out.sort((a, b) => big(a) - big(b) || best(a) - best(b) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.title.localeCompare(b.title))
  }, [night, best])
  const picked = events.filter(e => picks.has(e.id))

  // The list in groups, each match once (Kyle 2026-12-18: "group them properly"): the State-ranked matches by best rank,
  // then each section's ranked matches (a match with no State team goes under its best-ranked team's section), then
  // the tournaments and whatever else was hand-picked
  const grouped = (list: MapEvent[]) => {
    const out: { name: string; items: MapEvent[] }[] = [], d = list.filter(duals)
    const secOf = (e: MapEvent) => [...e.teams].filter(t => ranks[t.id]?.secRank).sort((a, b) => ranks[a.id].secRank! - ranks[b.id].secRank!)[0]
    const add = (name: string, items: MapEvent[]) => { if (items.length) out.push({ name, items }) }
    add('State Ranked', d.filter(inState).sort((a, b) => best(a) - best(b)))
    for (const sec of sections) add(sec, d.filter(e => !inState(e) && secOf(e) && ranks[secOf(e).id].sec === sec).sort((a, b) => best(a) - best(b)))
    add('Tournaments', list.filter(e => !duals(e)))
    add('More Matches', d.filter(e => !inState(e) && !secOf(e)))
    return out
  }
  const teamTag = (id: number) => { const r = ranks[id]; return r?.state ? `#${r.state}` : r?.secRank ? `${SHORT[r.sec ?? ''] ?? r.sec} #${r.secRank}` : '' }
  const when = (e: MapEvent) => (e.score ? 'Final' : timeLabel(e.time))
  const mapLines = (): NightLine[] => {
    const g = grouped(picked.slice(0, MAP_PICKS)), heads = g.some(x => x.name === 'State Ranked' || sections.includes(x.name))
    const side = (t: MapEvent['teams'][number]): NightTeam => ({ tag: teamTag(t.id), st: !!ranks[t.id]?.state, name: t.name })
    return g.flatMap(x => [...(heads ? [{ head: x.name }] : []), ...x.items.map(e => (e.kind === 'dual' && e.teams.length === 2 ? { a: side(e.teams[0]), b: side(e.teams[1]), time: when(e) } : { title: e.title, time: when(e) }))])
  }

  // ── the match card: one dual's predicted lineups
  const cardDuals = events.filter(e => e.kind === 'dual' && e.teams.length === 2)
  const [cardId, setCardId] = useState('')
  const [card, setCard] = useState<{ homePts: number; awayPts: number; bouts: CardBout[] } | null>(null)
  const [cardNote, setCardNote] = useState('')
  const cardEv = cardDuals.find(e => e.id === cardId) ?? cardDuals[0]
  useEffect(() => {
    if (source !== 'card' || !cardEv || !night) return
    setCard(null); setCardNote('Working out the lineups…')
    let live = true
    fetch(`/api/admin/social-data?kind=card&gender=${gender}&date=${night.date}&away=${cardEv.teams[0].id}&home=${cardEv.teams[1].id}`).then(r => r.json()).then(j => { if (!live) return; if (j.error) { setCardNote(j.error); return } setCard(j.card); setCardNote(j.card ? '' : 'No lineup to project for that dual yet (a team has no roster on file).') }).catch(() => live && setCardNote('Could not load that dual'))
    return () => { live = false }
  }, [gender, source, cardEv?.id, night?.date])   // eslint-disable-line react-hooks/exhaustive-deps

  // ── the Daily Report
  const [editions, setEditions] = useState<Listed[]>([])
  const [edId, setEdId] = useState(start?.edition ?? '')
  const [ed, setEd] = useState<{ issue: number | null; covers_date: string | null; tabs: Tab[] } | null>(null)
  const [tabKey, setTabKey] = useState('')
  const [panel, setPanel] = useState(0)
  const [count, setCount] = useState(7)
  const [colsOff, setColsOff] = useState<Set<number> | null>(null)   // null = the table's own starting columns
  useEffect(() => {
    if (source !== 'report' || editions.length) return
    fetch(`/api/admin/seven-things?gender=${gender}`).then(r => r.json()).then(j => { const all: Listed[] = [...(j.draft ? [{ ...j.draft, status: 'draft' }] : []), ...(j.editions ?? [])]; setEditions(all); setEdId(id => id || all[0]?.id || '') }).catch(() => setNote('Could not load the editions'))
  }, [gender, source, editions.length])
  useEffect(() => {
    if (source !== 'report' || !edId) return
    setEd(null)
    fetch(`/api/admin/seven-things?gender=${gender}&id=${edId}`).then(r => r.json()).then(j => { if (j.error) { setNote(j.error); return } setEd(j.edition); setTabKey((j.edition.tabs as Tab[]).find(t => t.report?.tables.length)?.key ?? ''); setPanel(0); setColsOff(null) }).catch(() => setNote('Could not load that edition'))
  }, [gender, edId, source])
  const reportTabs = (ed?.tabs ?? []).filter(t => t.report?.tables.length)
  const tables = reportTabs.find(t => t.key === tabKey)?.report?.tables ?? []
  const tbl = tables[panel]
  const off = useMemo(() => colsOff ?? startOff(tbl), [colsOff, tbl])

  // ── the tournament
  const [tourns, setTourns] = useState<Tourn[]>([])
  const [tid, setTid] = useState('')
  const [trn, setTrn] = useState<{ name: string; date: string; depth: number | null; rows: TRow[] } | null>(null)
  const [mode, setMode] = useState<'champs' | 'podium' | 'nj'>('champs')
  const [fade, setFade] = useState(true)
  useEffect(() => {
    if (source !== 'tournament' || tourns.length) return
    fetch(`/api/admin/social-data?kind=tournaments&gender=${gender}`).then(r => r.json()).then(j => { if (j.error) { setNote(j.error); return } setTourns(j.tournaments ?? []); setTid((j.tournaments as Tourn[]).find(t => t.placed)?.id ?? '') }).catch(() => setNote('Could not load the tournaments'))
  }, [gender, source, tourns.length])
  useEffect(() => {
    if (source !== 'tournament' || !tid) return
    setTrn(null)
    fetch(`/api/admin/social-data?kind=tournament&gender=${gender}&id=${tid}`).then(r => r.json()).then(j => { if (j.error) { setNote(j.error); return } setTrn(j) }).catch(() => setNote('Could not load that tournament'))
  }, [gender, tid, source])

  // ── what gets drawn
  const line = (e: MapEvent, group?: string): GRow => ({ cells: [printed(e), e.score ? 'Final' : timeLabel(e.time)], group })
  // the schedule split up: the State-ranked list, then each section's ranked teams in action, each match once
  const splitRows: GRow[] = []
  if (split) for (const g of grouped(picked)) { splitRows.push({ cells: [g.name], head: true, group: g.name }); for (const e of g.items) splitRows.push(line(e, g.name)) }
  const side = gender === 'F' ? 'Girls' : 'Boys'
  const table: GTable | null = useMemo(() => {
    if (source === 'schedule' && night) return {
      kicker: `${side} wrestling  ·  ${dayLabel(night.date)}`, title: title || nightHeading(night.date, night.today ?? null).replace(' in Jersey', "'s Schedule"),
      dense: true, rows: split ? splitRows : picked.map(e => line(e)), note: picked.length < events.length ? `${events.length} events in all at matwhizzer.com` : undefined,
    }
    if (source === 'report' && tbl) {
      const keep = tbl.headers.map((_, i) => i).filter(i => !off.has(i))
      return { kicker: `${side} wrestling  ·  ${ed?.covers_date ? dayLabel(ed.covers_date) : 'Daily Report'}`, title: title || text(tbl.panel), headers: keep.map(i => text(tbl.headers[i])), rows: tbl.rows.slice(0, count || tbl.rows.length).map(r => ({ cells: keep.map(i => text(r[i])) })) }
    }
    if (source === 'tournament' && trn) {
      const rows: GRow[] = []
      if (mode === 'champs') for (const r of trn.rows.filter(r => r.place === 1)) rows.push({ cells: [String(r.weight), r.name, r.school], dim: fade && !r.nj })
      else for (const w of [...new Set(trn.rows.map(r => r.weight))]) {
        const list = trn.rows.filter(r => r.weight === w && (mode === 'podium' || r.nj))
        if (!list.length) continue
        rows.push({ cells: [`${w} lbs`], head: true, group: String(w) })
        for (const r of list) rows.push({ cells: [nthPlace(r.place), r.name, r.school], group: String(w), strong: mode === 'podium' && fade && r.nj, dim: mode === 'podium' && fade && !r.nj })
      }
      return { kicker: `${side} wrestling  ·  ${dayLabel(trn.date)}`, title: title || trn.name, sub: mode === 'champs' ? 'Champions' : mode === 'podium' ? 'The podium' : 'New Jersey place winners', headers: mode === 'champs' ? ['Wt', 'Champion', 'School'] : undefined, rows }
    }
    return null
  }, [source, night, picked, events.length, tbl, off, count, ed, trn, mode, fade, title, side, split, ranks, sections])
  const byWeight = source === 'tournament' && mode !== 'champs'   // a podium is one weight to a graphic
  const pages = useMemo(() => (table ? paginate(table.rows, size, byWeight, !!table.dense) : [[]]), [table, size, byWeight])
  const pageNo = Math.min(page, pages.length - 1)

  const draw = async (c: HTMLCanvasElement, p = pageNo) => {
    await Promise.all([document.fonts.load(`700 40px ${fonts.title}`), document.fonts.load(`700 40px ${fonts.body}`)]).catch(() => {})
    if (source === 'map') { if (night) await drawNight(c, size, th, fonts, night, mapLines()) }
    else if (source === 'card') { if (card && cardEv && night) { const nm = (t: MapEvent['teams'][number]) => [teamTag(t.id), t.name].filter(Boolean).join(' '); await drawCard(c, size, th, fonts, { kicker: `${side} wrestling  ·  ${dayLabel(night.date)}${cardEv.time && timeLabel(cardEv.time) ? `  ·  ${timeLabel(cardEv.time)}` : ''}`, title, away: nm(cardEv.teams[0]), home: nm(cardEv.teams[1]), awayPts: card.awayPts, homePts: card.homePts, bouts: card.bouts }) } }
    else if (table) await drawTable(c, size, th, fonts, table, pages[p] ?? [], p + 1, pages.length)
  }
  const ready = source === 'map' ? !!night : source === 'card' ? !!card && !!cardEv : !!table && table.rows.length > 0
  useEffect(() => { if (canvas.current && ready) draw(canvas.current).catch(() => setNote('Could not draw it')) })

  const fileName = (p: number) => `mat-whizzer-${source}-${(source === 'map' || source === 'schedule' ? night?.date : source === 'card' ? cardEv?.title : table?.title ?? '')?.toString().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}${pages.length > 1 ? `-${byWeight ? pages[p]?.[0]?.group ?? p + 1 : p + 1}` : ''}.png`
  async function blobOf(p: number) { const c = document.createElement('canvas'); await draw(c, p); return await new Promise<Blob | null>(res => c.toBlob(res, 'image/png')) }
  async function download(all: boolean) {
    const list = all ? pages.map((_, i) => i) : [pageNo]
    const files: File[] = []
    for (const p of list) { const b = await blobOf(p); if (b) files.push(new File([b], fileName(p), { type: 'image/png' })) }
    if (!files.length) { setNote('Could not make the picture'); return }
    if (navigator.canShare?.({ files }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { await navigator.share({ files }).catch(() => {}); return }
    for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); await new Promise(r => setTimeout(r, 250)); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
  }
  async function toCreate() {
    const b = await blobOf(pageNo); if (!b) return
    window.dispatchEvent(new CustomEvent('mw-social-add', { detail: { src: URL.createObjectURL(b), label: table?.title ?? (source === 'card' ? 'Match card' : 'Tonight in Jersey'), size } }))
  }

  const input = 'border border-slate-300 bg-white px-2 py-1.5 text-sm'
  const btn = 'border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 hover:border-slate-900 disabled:opacity-40'
  const head = 'text-xs font-bold uppercase tracking-wide text-slate-500'
  const { w: W, h: H } = POST_SIZES[size]
  const toggle = (id: string) => setPicks(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
      <div className="space-y-2">
        <div style={{ width: `min(100%, calc(76vh * ${W} / ${H}))` }}>
          {ready ? <canvas ref={canvas} className="block w-full border border-slate-300" style={{ aspectRatio: `${W} / ${H}` }} />
            : <div className="flex items-center justify-center border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500" style={{ aspectRatio: `${W} / ${H}` }}>{source === 'schedule' ? 'Check the matches to list.' : source === 'card' ? (cardNote || 'Pick a dual.') : source === 'report' ? 'Pick an edition with a completed Daily Report.' : source === 'tournament' ? 'Pick a tournament with results in.' : 'Loading…'}</div>}
        </div>
      </div>

      <div className="min-w-0 space-y-4">
        <section className="space-y-2">
          <p className={head}>1 · What to make</p>
          <div className="flex flex-wrap gap-1">{SOURCES.map(([k, l]) => <button key={k} onClick={() => { setSource(k); setTitle(''); setPage(0); setNote(null) }} className={`${btn} ${source === k ? 'border-slate-900 bg-slate-900 text-white' : ''}`}>{l}</button>)}</div>
        </section>

        <section className="space-y-2">
          <p className={head}>2 · What goes on it</p>
          {source === 'card' && <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="text-slate-600">Day <input type="date" value={date} onChange={e => setDate(e.target.value)} className={`${input} ml-1 font-mono`} /></label>
              <select value={cardEv?.id ?? ''} onChange={e => { setCardId(e.target.value); setTitle('') }} className={`${input} max-w-full`}>
                {!cardDuals.length && <option value="">{night ? 'No duals that day' : 'loading…'}</option>}
                {cardDuals.map(e => <option key={e.id} value={e.id}>{printed(e)}{timeLabel(e.time) ? ` · ${timeLabel(e.time)}` : ''}</option>)}
              </select>
            </div>
            <p className="text-xs text-slate-500">Ranked duals are listed first. The lineups, picks and score are our lineup game&apos;s prediction.{cardNote ? ` ${cardNote}` : ''}</p>
          </>}
          {(source === 'map' || source === 'schedule') && <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="text-slate-600">Day <input type="date" value={date} onChange={e => setDate(e.target.value)} className={`${input} ml-1 font-mono`} /></label>
              <span className="text-slate-500">{night ? `${events.length} on the schedule` : 'loading…'}</span>
              <button onClick={() => setPicks(new Set(events.map(e => e.id)))} className={btn}>All</button>
              <button onClick={() => setPicks(new Set(events.filter(e => e.kind === 'tournament' || e.kind === 'dual_tournament').map(e => e.id)))} className={btn}>Tournaments</button>
              <button onClick={() => setPicks(new Set(events.filter(e => duals(e) && inState(e)).map(e => e.id)))} className={btn}>State-ranked</button>
              {sections.map(sec => <button key={sec} onClick={() => setPicks(new Set(events.filter(e => duals(e) && inSection(e, sec)).map(e => e.id)))} className={btn}>{sec}</button>)}
              <button onClick={() => setPicks(new Set(events.filter(e => duals(e) && best(e) < 999).map(e => e.id)))} className={btn}>All ranked</button>
              <button onClick={() => setPicks(new Set())} className={btn}>None</button>
            </div>
            <p className="text-xs text-slate-500">{source === 'map' ? `Every site gets a hat. Check up to ${MAP_PICKS} match-ups to list under the state (${Math.min(picked.length, MAP_PICKS)} listed); none checked = the state by itself.` : `${picked.length} checked. A long list runs onto more pages.`}</p>
            {source === 'schedule' && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={split} onChange={e => { setSplit(e.target.checked); setPage(0) }} />Split into lists: State Ranked, then each section's ranked teams in action</label>}
            <div className="max-h-72 overflow-y-auto border border-slate-200">
              {events.map(e => (
                <label key={e.id} className="flex cursor-pointer items-center gap-2 border-b border-slate-100 px-2 py-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" checked={picks.has(e.id)} onChange={() => toggle(e.id)} />
                  <span className="min-w-0 flex-1 truncate">{e.title}</span>
                  {stateNote(e) && <span className="shrink-0 bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">{stateNote(e)}</span>}
                  {sectionNote(e) && <span className="shrink-0 border border-slate-400 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{sectionNote(e)}</span>}
                  <span className="shrink-0 text-xs text-slate-500">{e.kind === 'dual' ? '' : `${e.kind.replace('_', ' ')} · `}{e.score ? 'final' : timeLabel(e.time)}</span>
                </label>
              ))}
              {night && !events.length && <p className="p-3 text-sm text-slate-500">Nothing on the schedule that day.</p>}
            </div>
          </>}
          {source === 'report' && <>
            <div className="flex flex-wrap items-center gap-2">
              <select value={edId} onChange={e => setEdId(e.target.value)} className={input}>{editions.map(e => <option key={e.id} value={e.id}>{e.status === 'draft' ? 'Draft' : `No. ${e.issue ?? '—'}`} · {e.title}{e.covers_date ? ` · ${dayLabel(e.covers_date)}` : ''}</option>)}</select>
              {reportTabs.length > 1 && <select value={tabKey} onChange={e => { setTabKey(e.target.value); setPanel(0); setColsOff(null) }} className={input}>{reportTabs.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select>}
            </div>
            {ed && !reportTabs.length && <p className="text-sm text-amber-700">That edition has no completed Daily Report. Complete it in the 7 Things Hub, then come back.</p>}
            {tables.length > 0 && <>
              <div className="flex flex-wrap gap-1">{tables.map((t, i) => <button key={i} onClick={() => { setPanel(i); setColsOff(null); setTitle(''); setPage(0) }} className={`${btn} ${panel === i ? 'border-slate-900 bg-slate-100' : ''}`}>{text(t.panel)} <span className="font-normal text-slate-500">({t.rows.length})</span></button>)}</div>
              <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
                <label>Lines <select value={count} onChange={e => { setCount(Number(e.target.value)); setPage(0) }} className={`${input} ml-1`}>{[3, 5, 7, 10, 0].map(n => <option key={n} value={n}>{n || 'All'}</option>)}</select></label>
                {tbl?.headers.map((h, i) => <label key={i} className="flex items-center gap-1"><input type="checkbox" checked={!off.has(i)} onChange={() => { const n = new Set(off); if (n.has(i)) n.delete(i); else n.add(i); setColsOff(n) }} />{text(h) || `col ${i + 1}`}</label>)}
              </div>
            </>}
          </>}
          {source === 'tournament' && <>
            <select value={tid} onChange={e => { setTid(e.target.value); setTitle(''); setPage(0) }} className={`${input} max-w-full`}>
              <option value="">Pick a tournament</option>
              {tourns.map(t => <option key={t.id} value={t.id} disabled={!t.placed}>{t.name} · {dayLabel(t.date)}{t.placed ? '' : ' (no results in)'}</option>)}
            </select>
            <div className="flex flex-wrap gap-1">{([['champs', 'Champions'], ['podium', 'Entire podium'], ['nj', 'NJ place winners only']] as const).map(([k, l]) => <button key={k} onClick={() => { setMode(k); setPage(0) }} className={`${btn} ${mode === k ? 'border-slate-900 bg-slate-100' : ''}`}>{l}</button>)}</div>
            {mode !== 'nj' && <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={fade} onChange={e => setFade(e.target.checked)} />Fade out-of-state wrestlers{mode === 'podium' ? '; New Jersey wrestlers bold and highlighted' : ''}</label>}
            {trn && !trn.rows.length && <p className="text-sm text-amber-700">No place winners are in for that one yet.</p>}
          </>}
        </section>

        <section className="space-y-2">
          <p className={head}>3 · How it looks</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={size} onChange={e => { setSize(e.target.value as PostSize); setPage(0) }} className={input}>{Object.entries(POST_SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            {THEMES.map(t => <button key={t.key} onClick={() => setTheme(t.key)} title={t.label} className={`h-8 w-8 border ${theme === t.key ? 'ring-2 ring-sky-500 ring-offset-1' : ''} border-slate-400`} style={{ background: t.bg }} />)}
            <select value={templates.some(t => t.key === theme) ? theme : ''} onChange={e => setTheme(e.target.value || (gender === 'F' ? 'crimson' : 'navy'))} className={input}>
              <option value="">Plain color</option>
              {templates.map(t => <option key={t.key} value={t.key}>Template: {t.label}</option>)}
            </select>
            {source !== 'map' && <input value={title} onChange={e => setTitle(e.target.value)} placeholder={table?.title ? `Title: ${table.title}` : 'Title'} maxLength={60} className={`${input} min-w-0 flex-1`} />}
          </div>
          {pages.length > 1 && source !== 'map' && <div className="flex flex-wrap items-center gap-1 text-sm text-slate-600">{byWeight ? 'Weight' : 'Page'} {pages.map((pg, i) => <button key={i} onClick={() => setPage(i)} className={`${btn} ${pageNo === i ? 'border-slate-900 bg-slate-100' : ''}`}>{byWeight ? pg[0]?.group ?? i + 1 : i + 1}</button>)}</div>}
        </section>

        <section className="space-y-2">
          <p className={head}>4 · Finish</p>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => download(false)} disabled={!ready} className="bg-[#d4192a] px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Download</button>
            {pages.length > 1 && source !== 'map' && <button onClick={() => download(true)} disabled={!ready} className={btn}>Download all {pages.length} {byWeight ? 'weights' : 'pages'}</button>}
            <button onClick={toCreate} disabled={!ready} className={btn}>Send to Create (add text, stickers)</button>
          </div>
          {note && <p className="text-xs text-red-600">{note}</p>}
        </section>
      </div>
    </div>
  )
}
// The columns a Daily Report table starts with (Kyle 2026-12-18: "fastest pin - remove loser - same with fastest tech -
// anything highlighting the loser outside of highest rated matches or big upset, keep the loser out of it"): the beaten
// wrestler's columns start unchecked everywhere but those two tables. They can still be checked back on.
function startOff(tbl: { panel: string; headers: string[] } | undefined): Set<number> {
  const out = new Set<number>()
  if (!tbl || /highest[- ]rated|upset/i.test(tbl.panel)) return out
  tbl.headers.forEach((h, i) => {
    const t = text(h)
    if (/^(loser|opponent|opp\.?|opp wrr|l wrr|loser h|loser wrr)$/i.test(t)) out.add(i)
    if (/^school$/i.test(t) && i > 0 && /^(loser|opponent)$/i.test(text(tbl.headers[i - 1]))) out.add(i)
  })
  return out
}
const nthPlace = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
