'use client'
// Admin → Banners → Sponsor Banners (Kyle 2026-12-15). Two tabs: Whizzer Sponsors (the sponsor list, and their banners)
// and Page Splits (seconds a sponsor sits, turns per cycle, how many go to schools). Rules: src/lib/sponsorPages.ts.
import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SPLIT, DEFAULT_THANKS, SPONSORS_LIVE, SPONSOR_PAGES, cleanSplit, cyclePattern, pageLabel, LAYOUT_PAGES, isLayoutPage, layoutLabel, type LayoutPage, type LayoutSettings, type Placement, type SchoolThanks, type Split, type ThanksLook } from '@/lib/sponsorPages'
import { TITLE_FONT_NAMES } from '@/lib/siteLook'
import { ThanksBar } from '@/components/site/SponsorBanner'

type Sponsor = { id: string; name: string; contact: string | null; phone: string | null; email: string | null; package: string | null; notes: string | null; starts_on: string | null; ends_on: string | null; active: boolean }
type Banner = { id: string; sponsor_id: string; side: 'M' | 'F' | 'B'; image_url: string; image_phone_url: string | null; link_url: string | null; pages: string[]; active: boolean; shows: number; clicks: number; shows30: number; clicks30: number }
type SchoolBanner = { id: string; school_id: number; school: string; side: 'M' | 'F' | 'B'; sponsor_name: string | null; image_url: string; image_phone_url: string | null; link_url: string | null; pages: string[]; active: boolean; created_at: string; shows: number; clicks: number; shows30: number; clicks30: number }
type SplitRow = Split & { page: string }
const BLANK: Omit<Sponsor, 'id'> = { name: '', contact: '', phone: '', email: '', package: '', notes: '', starts_on: '', ends_on: '', active: true }
const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'
const btn = 'bg-slate-900 px-3 py-1 text-sm font-semibold text-white disabled:opacity-40'
const th = 'px-3 py-1 text-left font-semibold', td = 'px-3 py-1 align-top'
const SIDE = { M: 'Boys', F: 'Girls', B: 'Boys + Girls' }
const PREVIEW: Record<string, string> = { home: '/boys', scores: '/boys/schedule', standings: '/boys/standings', leaders: '/boys/leaderboards', tournaments: '/boys/tournaments', post_individual: '/boys/postseason', post_team: '/postseason/team', h2h_wrestler: '/boys/h2h', daily_report: '/boys/insight/daily-report', rankings: '/boys/insight/rankings', world: '/boys/insight/world-stage', about: '/boys/insight/about' }

function PagePicker({ value, onChange, poolOnly }: { value: string[]; onChange: (v: string[]) => void; poolOnly?: boolean }) {
  const list = SPONSOR_PAGES.filter(p => !poolOnly || p.pool)
  return (
    <div>
      <label className="flex items-center gap-1.5 text-sm font-semibold"><input type="checkbox" checked={!value.length} onChange={() => onChange([])} />Every page</label>
      <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">
        {list.map(p => <label key={p.key} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={value.includes(p.key)} onChange={() => onChange(value.includes(p.key) ? value.filter(k => k !== p.key) : [...value, p.key])} />{p.label}</label>)}
      </div>
    </div>
  )
}

type Examples = Record<'M' | 'F', { meet: string | null; tournament: string | null; jamboree: string | null; wrestler: string | null; school: number }>

/** Page Layout (Kyle 2026-12-17): every page type with its two windows — Mat Whizzer's and the school's. The real page
 *  is shown in a frame with both windows on it; the buttons on each window move it a block up or down or hide it on
 *  that page type, and each move is saved as it is made. Off the public site until the switch is turned on. */
function PageLayoutTab({ layout, examples, busy, send }: { layout: LayoutSettings; examples: Examples | null; busy: boolean; send: (b: Record<string, unknown>, done?: string) => Promise<boolean> }) {
  const [key, setKey] = useState(LAYOUT_PAGES[0].key), [g, setG] = useState<'M' | 'F'>('M'), [phone, setPhone] = useState(false)
  const [addr, setAddr] = useState(''), [shown, setShown] = useState(''), [secs, setSecs] = useState(String(layout.seconds)), [note, setNote] = useState('')
  useEffect(() => { setSecs(String(layout.seconds)) }, [layout.seconds])
  const page = LAYOUT_PAGES.find(p => p.key === key)!
  const example = useCallback((p: LayoutPage) => {
    const side = g === 'F' ? 'girls' : 'boys', ex = examples?.[g]
    const fill: Record<string, string | number | null | undefined> = { side, meet: ex?.meet, tournament: ex?.tournament, jamboree: ex?.jamboree, wrestler: ex?.wrestler, school: ex?.school, district: 1, region: 1, conference: 'olympic-conference', teamside: g === 'F' ? '/girls' : '' }
    let missing = false
    const out = p.example.replace(/:([a-z]+)/g, (_, k: string) => { const v = fill[k]; if (v == null) missing = true; return String(v ?? '') })
    return missing ? '' : out
  }, [g, examples])
  useEffect(() => { const a = example(page); setAddr(a); setShown(a) }, [key, g, example]) // eslint-disable-line react-hooks/exhaustive-deps
  // a move made on the page in the frame
  useEffect(() => {
    const hear = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'mw-sponsor-place' || !isLayoutPage(e.data.page)) return
      setNote('Saving…')
      setNote(await send({ action: 'layout_page', page: e.data.page, layout: e.data.layout }) ? `Saved: ${layoutLabel(e.data.page)}.` : 'Not saved.')
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [send])
  const src = shown ? `${shown}${shown.includes('?') ? '&' : '?'}sponsor_place=1` : ''
  const where = (p: Placement) => (p.off ? 'hidden' : p.n === 0 ? (p.from === 'top' ? 'top of page' : 'bottom of page') : `${p.n} block${p.n === 1 ? '' : 's'} from the ${p.from}`)
  return (
    <div className="mt-3">
      <p className="text-sm text-slate-600">Every page has two windows: the <b>Mat Whizzer window</b> (your sponsors) and the <b>school window</b> (the sponsors of the schools on that page). Pick a page type, then use the buttons on each window in the frame to move it up or down the page, or hide it there. Each move is saved as you make it and applies to every page of that type. A window with no sponsor to show isn&apos;t on the page. About has no windows.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3 border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={layout.live} disabled={busy} onChange={async e => { const on = e.target.checked; if (!confirm(on ? 'Put the two-window layout on the public site? The shared banner and its page splits stop being used.' : 'Take the two-window layout off the public site and go back to the shared banner?')) return; await send({ action: 'layout_set', live: on }, on ? 'The two-window layout is on the site (allow a few minutes).' : 'Back to the shared banner (allow a few minutes).') }} />Two-window layout on the public site</label>
        <span className={layout.live ? 'font-semibold text-emerald-700' : 'text-amber-700'}>{layout.live ? 'Live' : 'Not live: the site still shows the one shared banner'}</span>
        <label className="ml-auto flex items-center gap-2">Seconds a banner stays up <input inputMode="numeric" className="w-14 border border-slate-300 px-1 py-0.5" value={secs} onChange={e => setSecs(e.target.value)} /></label>
        <button className="text-blue-700 underline disabled:text-slate-300" disabled={busy || Number(secs) === layout.seconds} onClick={() => send({ action: 'layout_set', seconds: Number(secs) }, 'Saved.')}>Save</button>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[300px_1fr]">
        <div className="max-h-[820px] overflow-y-auto border border-slate-200 text-sm">
          {LAYOUT_PAGES.map(p => {
            const l = layout.pages[p.key]
            return (
              <button key={p.key} onClick={() => setKey(p.key)} className={`block w-full border-b border-slate-200 px-3 py-1.5 text-left ${p.key === key ? 'bg-black text-white' : 'hover:bg-slate-50'}`}>
                <span className="font-semibold">{p.label}</span>
                <span className={`block text-xs ${p.key === key ? 'text-slate-300' : 'text-slate-500'}`}>{l ? <>Whizzer: {where(l.whizzer)} · School: {where(l.school)}</> : 'Not set: Whizzer top, school bottom'}{!p.pool && ' · no schools on this page'}</span>
              </button>
            )
          })}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(['M', 'F'] as const).map(x => <button key={x} onClick={() => setG(x)} className={`border px-2 py-0.5 ${g === x ? 'border-black bg-black text-white' : 'border-slate-300'}`}>{x === 'M' ? 'Boys' : 'Girls'}</button>)}
            {[false, true].map(x => <button key={String(x)} onClick={() => setPhone(x)} className={`border px-2 py-0.5 ${phone === x ? 'border-black bg-black text-white' : 'border-slate-300'}`}>{x ? 'Phone' : 'Computer'}</button>)}
            <input className="min-w-0 flex-1 border border-slate-300 px-2 py-0.5 font-mono text-xs" value={addr} onChange={e => setAddr(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && addr.startsWith('/')) setShown(addr) }} placeholder="/boys/… (a page of this type)" aria-label="Page shown" />
            <button className="border border-slate-300 px-2 py-0.5" onClick={() => { if (addr.startsWith('/')) setShown(addr) }}>Show</button>
            <span className="text-xs text-slate-500">{note}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">The page below is the real one. Paste another address of this type to check it there. The placement is the same on a computer and a phone.</p>
          {src
            ? <iframe key={`${src}|${phone}`} src={src} title={`${page.label}: where its two windows sit`} className={`mt-2 h-[760px] border border-slate-300 bg-white ${phone ? 'w-[390px]' : 'w-full'}`} />
            : <p className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">No example page of this type on file for this side yet. Paste the address of one above and press Show.</p>}
        </div>
      </div>
    </div>
  )
}

export function SponsorBannersClient() {
  const [tab, setTab] = useState<'sponsors' | 'schools' | 'layout' | 'splits' | 'thanks'>('sponsors')
  const [layout, setLayout] = useState<LayoutSettings>({ live: false, seconds: 15, pages: {} }), [examples, setExamples] = useState<Examples | null>(null)
  const [sub, setSub] = useState<'list' | 'banners'>('list')
  const [sponsors, setSponsors] = useState<Sponsor[]>([]), [banners, setBanners] = useState<Banner[]>([]), [splits, setSplits] = useState<SplitRow[]>([])
  const [schoolBanners, setSchoolBanners] = useState(0)
  // the schools' own sponsors, to look at: search box + boys / girls
  const [schoolList, setSchoolList] = useState<SchoolBanner[]>([]), [sq, setSq] = useState(''), [sg, setSg] = useState<'all' | 'M' | 'F'>('all')
  const [needs, setNeeds] = useState(false), [loaded, setLoaded] = useState(false)
  // the thank-you bar under a school sponsor's banner: its wording and font
  const [thanks, setThanks] = useState<ThanksLook>(DEFAULT_THANKS), [thanksSample, setThanksSample] = useState<SchoolThanks | null>(null)
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(() => fetch('/api/admin/sponsors', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.layout) setLayout(d.layout); if (d.examples) setExamples(d.examples); setSponsors(d.sponsors ?? []); setBanners(d.banners ?? []); setSplits(d.splits ?? []); setSchoolBanners(d.schoolBanners ?? 0); setSchoolList(d.schoolList ?? []); if (d.thanks) setThanks(d.thanks); setThanksSample(d.thanksSample ?? null); setNeeds(!!d.needsMigration); setLoaded(true) }), [])
  useEffect(() => { load() }, [load])
  const send = async (body: Record<string, unknown> | FormData, done?: string) => {
    setBusy(true); setMsg(null)
    const r = await fetch('/api/admin/sponsors', body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t reach the server' }))
    setBusy(false)
    if (r.error) { setMsg({ ok: false, text: r.error }); return false }
    if (done) setMsg({ ok: true, text: done })
    await load(); return true
  }

  // the sponsor being added or edited
  const [edit, setEdit] = useState<(Omit<Sponsor, 'id'> & { id?: string }) | null>(null)
  const saveSponsor = async () => { if (edit && await send({ action: 'sponsor', ...edit }, 'Saved.')) setEdit(null) }
  // a new banner
  const [nb, setNb] = useState<{ sponsor_id: string; side: 'M' | 'F' | 'B'; link: string; pages: string[]; file: File | null; phone: File | null }>({ sponsor_id: '', side: 'B', link: '', pages: [], file: null, phone: null })
  const [formKey, setFormKey] = useState(0)
  const addBanner = async () => {
    const f = new FormData()
    f.set('action', 'banner'); f.set('sponsor_id', nb.sponsor_id); f.set('side', nb.side); f.set('link', nb.link); f.set('pages', nb.pages.join(','))
    if (nb.file) f.set('file', nb.file)
    if (nb.phone) f.set('file_phone', nb.phone)
    if (await send(f, 'Banner added.')) { setNb({ sponsor_id: nb.sponsor_id, side: 'B', link: '', pages: [], file: null, phone: null }); setFormKey(k => k + 1) }
  }
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ link: string; pages: string[]; side: 'M' | 'F' | 'B' }>({ link: '', pages: [], side: 'B' })
  const name = (id: string) => sponsors.find(s => s.id === id)?.name ?? 'Sponsor'
  const stat = (sid: string) => banners.filter(b => b.sponsor_id === sid).reduce((a, b) => ({ n: a.n + 1, shows: a.shows + b.shows, clicks: a.clicks + b.clicks }), { n: 0, shows: 0, clicks: 0 })
  const tabBtn = (on: boolean) => `px-4 py-2 text-sm font-semibold border-b-2 ${on ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`

  // Page Splits
  const site: Split = cleanSplit(splits.find(s => s.page === '*') ?? DEFAULT_SPLIT)
  const [sd, setSd] = useState<Record<string, { seconds: string; slots: string; school_slots: string }>>({})
  const rowOf = (page: string) => { const own = splits.find(s => s.page === page); const base = own ? cleanSplit(own) : site; return sd[page] ?? { seconds: String(base.seconds), slots: String(base.slots), school_slots: String(base.school_slots) } }
  const setRow = (page: string, k: 'seconds' | 'slots' | 'school_slots', v: string) => setSd(d => ({ ...d, [page]: { ...rowOf(page), [k]: v.replace(/\D/g, '').slice(0, 3) } }))
  const saveSplit = async (page: string) => { const r = rowOf(page); if (await send({ action: 'split', page, seconds: Number(r.seconds), slots: Number(r.slots), school_slots: Number(r.school_slots) }, 'Saved.')) setSd(d => { const n = { ...d }; delete n[page]; return n }) }
  const num = 'w-14 border border-slate-300 bg-white px-1.5 py-0.5 text-sm text-center'

  return (
    <div className="max-w-6xl p-6">
      <h1 className="text-2xl font-bold text-slate-900">Sponsor Banners</h1>
      <p className="mt-1 text-sm text-slate-600">One ad-size banner at the top of every public page. Your sponsors and the schools’ sponsors take turns on it.</p>
      {!SPONSORS_LIVE && <p className="mt-2 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Not on the public site yet. See it in the Aesthetic Tool, or open any page with <b>?sponsor_preview=1</b> at the end of its address to see your real banners there.</p>}
      {needs && <p className="mt-2 text-sm font-semibold text-red-700">Run docs/migrations/20261215_sponsor_banners.sql first.</p>}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
      <div className="mt-4 flex border-b border-slate-200">
        <button className={tabBtn(tab === 'sponsors')} onClick={() => setTab('sponsors')}>Whizzer Sponsors</button>
        <button className={tabBtn(tab === 'schools')} onClick={() => setTab('schools')}>School Sponsors</button>
        <button className={tabBtn(tab === 'layout')} onClick={() => setTab('layout')}>Page Layout</button>
        {!layout.live && <button className={tabBtn(tab === 'splits')} onClick={() => setTab('splits')}>Page Splits (shared banner)</button>}
        <button className={tabBtn(tab === 'thanks')} onClick={() => setTab('thanks')}>Thank-You Bar</button>
      </div>

      {tab === 'sponsors' && (
        <div className="mt-3">
          <div className="flex gap-2 text-sm">
            <button onClick={() => setSub('list')} className={`border px-3 py-1 font-semibold ${sub === 'list' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>Sponsor list ({sponsors.length})</button>
            <button onClick={() => setSub('banners')} className={`border px-3 py-1 font-semibold ${sub === 'banners' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>Banners ({banners.length})</button>
          </div>

          {sub === 'list' && (
            <div className="mt-3">
              {!edit && <button className={btn} onClick={() => setEdit({ ...BLANK })}>＋ Add a sponsor</button>}
              {edit && (
                <div className="border border-slate-300 bg-slate-50 p-3">
                  <p className="text-sm font-bold">{edit.id ? 'Edit sponsor' : 'New sponsor'}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {([['name', 'Company'], ['contact', 'Contact'], ['phone', 'Phone'], ['email', 'Email'], ['package', 'Package']] as const).map(([k, label]) => (
                      <label key={k} className="text-xs font-semibold text-slate-600">{label}<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={edit[k] ?? ''} onChange={e => setEdit({ ...edit, [k]: e.target.value })} /></label>
                    ))}
                    <label className="text-xs font-semibold text-slate-600">First day (optional)<input type="date" className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={edit.starts_on ?? ''} onChange={e => setEdit({ ...edit, starts_on: e.target.value })} /></label>
                    <label className="text-xs font-semibold text-slate-600">Last day (optional)<input type="date" className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={edit.ends_on ?? ''} onChange={e => setEdit({ ...edit, ends_on: e.target.value })} /></label>
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Notes<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={edit.notes ?? ''} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></label>
                  </div>
                  <label className="mt-2 flex items-center gap-1.5 text-sm"><input type="checkbox" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} />On (its banners run)</label>
                  <div className="mt-2 flex gap-2"><button className={btn} disabled={busy || !edit.name.trim()} onClick={saveSponsor}>Save</button><button className="text-sm text-slate-600 underline" onClick={() => setEdit(null)}>Cancel</button></div>
                </div>
              )}
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border border-slate-200 text-sm">
                  <thead className="bg-slate-100"><tr><th className={th}>Sponsor</th><th className={th}>Contact</th><th className={th}>Phone</th><th className={th}>Email</th><th className={th}>Package</th><th className={th}>Runs</th><th className={th}>Banners</th><th className={th}>Times shown</th><th className={th}>Clicks</th><th className={th}></th></tr></thead>
                  <tbody>
                    {sponsors.map(s => { const t = stat(s.id); return (
                      <tr key={s.id} className="border-t border-slate-200">
                        <td className={`${td} font-semibold`}>{s.name}{!s.active && <span className="ml-1 text-xs font-normal text-red-700">off</span>}</td>
                        <td className={td}>{s.contact}</td><td className={td}>{s.phone}</td><td className={td}>{s.email}</td><td className={td}>{s.package}</td>
                        <td className={td}>{s.starts_on || s.ends_on ? `${s.starts_on ?? '…'} to ${s.ends_on ?? '…'}` : 'Always'}</td>
                        <td className={td}>{t.n}</td><td className={td}>{t.shows.toLocaleString()}</td><td className={td}>{t.clicks.toLocaleString()}</td>
                        <td className={`${td} whitespace-nowrap`}>
                          <button className="text-blue-700 underline" onClick={() => setEdit({ ...s })}>Edit</button>
                          <button className="ml-3 text-red-700 underline" onClick={() => { if (window.confirm(`Delete ${s.name}?\n\nIts ${t.n} banner${t.n === 1 ? '' : 's'} and their counts go with it.`)) send({ action: 'sponsor_delete', id: s.id }, 'Deleted.') }}>Delete</button>
                        </td>
                      </tr>
                    ) })}
                    {loaded && !sponsors.length && <tr><td className={`${td} text-slate-500`} colSpan={10}>No sponsors yet.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">Schools have {schoolBanners} banner{schoolBanners === 1 ? '' : 's'} of their own (School Profile → Sponsor Banners).</p>
            </div>
          )}

          {sub === 'banners' && (
            <div className="mt-3">
              <div className="border border-slate-300 bg-slate-50 p-3" key={formKey}>
                <p className="text-sm font-bold">New banner</p>
                {!sponsors.length ? <p className="mt-1 text-sm text-slate-600">Add a sponsor on the Sponsor list first.</p> : (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="text-xs font-semibold text-slate-600">Sponsor<select className={`${input} mt-0.5 block font-normal text-slate-900`} value={nb.sponsor_id} onChange={e => setNb({ ...nb, sponsor_id: e.target.value })}><option value="">— pick —</option>{sponsors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                      <label className="text-xs font-semibold text-slate-600">Side<select className={`${input} mt-0.5 block font-normal text-slate-900`} value={nb.side} onChange={e => setNb({ ...nb, side: e.target.value as 'M' | 'F' | 'B' })}><option value="B">Boys + Girls</option><option value="M">Boys</option><option value="F">Girls</option></select></label>
                      <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600">Link (where a click goes)<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={nb.link} onChange={e => setNb({ ...nb, link: e.target.value })} placeholder="https://" /></label>
                    </div>
                    <div className="flex flex-wrap gap-4">
                      <label className="text-xs font-semibold text-slate-600">Banner image, 728 × 90<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-0.5 block text-sm font-normal" onChange={e => setNb({ ...nb, file: e.target.files?.[0] ?? null })} /></label>
                      <label className="text-xs font-semibold text-slate-600">Phone image, 320 × 50 (optional)<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-0.5 block text-sm font-normal" onChange={e => setNb({ ...nb, phone: e.target.files?.[0] ?? null })} /></label>
                    </div>
                    <p className="text-xs text-slate-500">Without a phone image the big one is shrunk to fit a phone (small type gets hard to read). JPG, PNG, WebP or GIF, up to 2 MB.</p>
                    <div><p className="text-xs font-semibold text-slate-600">Sponsor of</p><PagePicker value={nb.pages} onChange={pages => setNb({ ...nb, pages })} /></div>
                    <button className={btn} disabled={busy || !nb.sponsor_id || !nb.file} onClick={addBanner}>Add banner</button>
                  </div>
                )}
              </div>
              <div className="mt-4 space-y-3">
                {banners.map(b => (
                  <div key={b.id} className={`border p-3 ${b.active ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
                    <div className="flex flex-wrap items-start gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={b.image_url} alt="" className="h-[45px] w-[364px] max-w-full border border-slate-200 object-contain" />
                      {b.image_phone_url && (/* eslint-disable-next-line @next/next/no-img-element */<img src={b.image_phone_url} alt="" className="h-[25px] w-[160px] border border-slate-200 object-contain" />)}
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-semibold">{name(b.sponsor_id)} <span className="font-normal text-slate-500">· {SIDE[b.side]}{!b.active && ' · off'}</span></p>
                        <p className="text-slate-600">{b.pages.length ? b.pages.map(pageLabel).join(', ') : 'Every page'}</p>
                        <p className="truncate text-slate-600">{b.link_url ?? 'No link'}</p>
                        <p className="mt-1"><b>{b.shows.toLocaleString()}</b> times shown · <b>{b.clicks.toLocaleString()}</b> clicks <span className="text-slate-500">(last 30 days: {b.shows30.toLocaleString()} shown, {b.clicks30.toLocaleString()} clicks)</span></p>
                      </div>
                      <div className="flex gap-3 whitespace-nowrap text-sm">
                        <button className="text-blue-700 underline" onClick={() => { setOpen(open === b.id ? null : b.id); setDraft({ link: b.link_url ?? '', pages: b.pages, side: b.side }) }}>{open === b.id ? 'Close' : 'Edit'}</button>
                        <button className="text-blue-700 underline" onClick={() => send({ action: 'banner_update', id: b.id, active: !b.active })}>{b.active ? 'Turn off' : 'Turn on'}</button>
                        <button className="text-red-700 underline" onClick={() => { if (window.confirm('Delete this banner and its counts?')) send({ action: 'banner_delete', id: b.id }, 'Deleted.') }}>Delete</button>
                      </div>
                    </div>
                    {open === b.id && (
                      <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <label className="text-xs font-semibold text-slate-600">Side<select className={`${input} mt-0.5 block font-normal text-slate-900`} value={draft.side} onChange={e => setDraft({ ...draft, side: e.target.value as 'M' | 'F' | 'B' })}><option value="B">Boys + Girls</option><option value="M">Boys</option><option value="F">Girls</option></select></label>
                          <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600">Link<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={draft.link} onChange={e => setDraft({ ...draft, link: e.target.value })} /></label>
                        </div>
                        <PagePicker value={draft.pages} onChange={pages => setDraft({ ...draft, pages })} />
                        <div className="flex flex-wrap items-center gap-4">
                          <button className={btn} disabled={busy} onClick={async () => { if (await send({ action: 'banner_update', id: b.id, ...draft }, 'Saved.')) setOpen(null) }}>Save</button>
                          {(['file', 'file_phone'] as const).map(k => (
                            <label key={k} className="text-xs font-semibold text-slate-600">{k === 'file' ? 'Swap the image' : 'Swap / add the phone image'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-0.5 block text-sm font-normal" onChange={e => { const file = e.target.files?.[0]; if (!file) return; const f = new FormData(); f.set('action', 'banner_image'); f.set('id', b.id); f.set(k, file); send(f, 'Image changed.') }} /></label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {loaded && !banners.length && <p className="text-sm text-slate-500">No banners yet.</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'schools' && (() => {
        const q = sq.trim().toLowerCase()
        const rows = schoolList.filter(b => (sg === 'all' || b.side === 'B' || b.side === sg) && (!q || b.school.toLowerCase().includes(q) || (b.sponsor_name ?? '').toLowerCase().includes(q)))
        const groups = new Map<number, SchoolBanner[]>()
        for (const b of rows) groups.set(b.school_id, [...(groups.get(b.school_id) ?? []), b])
        const list = [...groups.values()].sort((a, b) => a[0].school.localeCompare(b[0].school))
        return (
          <div className="mt-3">
            <p className="text-sm text-slate-600">The sponsors schools added on their own Sponsor Banners page. This tab is for looking: the schools add, change and remove them.</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input className={`${input} w-64`} placeholder="Search a school or sponsor" value={sq} onChange={e => setSq(e.target.value)} />
              <select className={input} value={sg} onChange={e => setSg(e.target.value as 'all' | 'M' | 'F')}><option value="all">Boys + Girls</option><option value="M">Boys</option><option value="F">Girls</option></select>
              <span className="text-sm text-slate-600"><b>{rows.length}</b> banner{rows.length === 1 ? '' : 's'} from <b>{list.length}</b> school{list.length === 1 ? '' : 's'}</span>
            </div>
            <div className="mt-4 space-y-5">
              {list.map(g => (
                <div key={g[0].school_id}>
                  <p className="border-b border-slate-200 pb-1 text-sm font-bold text-slate-900">{g[0].school} <span className="font-normal text-slate-500">· {g.length} banner{g.length === 1 ? '' : 's'}</span></p>
                  <div className="mt-2 space-y-3">
                    {g.map(b => (
                      <div key={b.id} className={`flex flex-wrap items-start gap-3 border p-3 ${b.active ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={b.image_url} alt="" className="h-[45px] w-[364px] max-w-full border border-slate-200 object-contain" />
                        {b.image_phone_url && (/* eslint-disable-next-line @next/next/no-img-element */<img src={b.image_phone_url} alt="" className="h-[25px] w-[160px] border border-slate-200 object-contain" />)}
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="font-semibold">{b.sponsor_name ?? 'Sponsor'} <span className="font-normal text-slate-500">· {SIDE[b.side]}{!b.active && ' · off'} · added {new Date(b.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })}</span></p>
                          <p className="text-slate-600">{b.pages.length ? b.pages.map(pageLabel).join(', ') : 'Every page the school is on'}</p>
                          {b.link_url ? <a href={b.link_url} target="_blank" rel="noreferrer" className="block truncate text-blue-700 underline">{b.link_url}</a> : <p className="text-slate-600">No link</p>}
                          <p className="mt-1"><b>{b.shows.toLocaleString()}</b> times shown · <b>{b.clicks.toLocaleString()}</b> clicks <span className="text-slate-500">(last 30 days: {b.shows30.toLocaleString()} shown, {b.clicks30.toLocaleString()} clicks)</span></p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {loaded && !list.length && <p className="text-sm text-slate-500">{schoolList.length ? 'Nothing matches.' : 'No school has added a sponsor yet.'}</p>}
            </div>
          </div>
        )
      })()}

      {tab === 'thanks' && (
        <div className="mt-3 max-w-3xl">
          <p className="text-sm text-slate-600">The slim bar under a school sponsor’s banner, in that school’s colors with its logo on each side. Your own sponsors’ turns have no bar.</p>
          <label className="mt-3 flex items-center gap-1.5 text-sm font-semibold"><input type="checkbox" checked={thanks.on} onChange={e => setThanks({ ...thanks, on: e.target.checked })} />Show the thank-you bar</label>
          <label className="mt-3 block text-xs font-semibold text-slate-600">Message
            <input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={thanks.message} maxLength={200} onChange={e => setThanks({ ...thanks, message: e.target.value })} />
          </label>
          <p className="mt-1 text-xs text-slate-500">These fill themselves in: <b>{'{company}'}</b> the sponsor, <b>{'{school}'}</b> the school, <b>{'{program}'}</b> Boys Wrestling or Girls Wrestling. <button className="text-blue-700 underline" onClick={() => setThanks({ ...thanks, message: DEFAULT_THANKS.message })}>Put the original back</button></p>
          <div className="mt-3 flex flex-wrap gap-4">
            <label className="block text-xs font-semibold text-slate-600">Message font
              <select className={`${input} mt-0.5 block font-normal text-slate-900`} value={thanks.font} onChange={e => setThanks({ ...thanks, font: e.target.value })}>{TITLE_FONT_NAMES.map(f => <option key={f} value={f}>{f}</option>)}</select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">School name font
              <select className={`${input} mt-0.5 block font-normal text-slate-900`} value={thanks.schoolFont ?? 'Site default'} onChange={e => setThanks({ ...thanks, schoolFont: e.target.value })}>{TITLE_FONT_NAMES.map(f => <option key={f} value={f}>{f === 'Site default' ? 'Same as the message' : f}</option>)}</select>
            </label>
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">How it looks</p>
          <div className="mt-1 border border-slate-200 p-3">
            <div className="mx-auto flex aspect-[728/90] w-full max-w-[728px] items-center justify-center bg-slate-200 text-sm text-slate-500">a school sponsor’s banner</div>
            <ThanksBar company="Main Street Pizza" school={thanksSample ?? { name: 'Sample High', program: 'Boys Wrestling', bg: '#1a1a2e', text: '#ffffff', logo: null }} look={thanks} />
          </div>
          <p className="mt-1 text-xs text-slate-500">Which way each logo is mirrored follows the school’s “logo faces” setting in Schools → Mascot Directory. A school with none set isn’t mirrored.</p>
          <button className={`${btn} mt-3`} disabled={busy} onClick={() => send({ action: 'thanks', ...thanks }, 'Saved. It’s on the site within a couple of minutes.')}>Save</button>
        </div>
      )}

      {tab === 'layout' && <PageLayoutTab layout={layout} examples={examples} busy={busy} send={send} />}

      {tab === 'splits' && (
        <div className="mt-3">
          <p className="text-sm text-slate-600">How long a sponsor sits on the banner, how many turns make a cycle, and how many of those go to the schools on the page. The rest are yours. A page left alone follows the whole-site line. When no school on a page has a sponsor (or they waived), every turn is yours.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border border-slate-200 text-sm">
              <thead className="bg-slate-100"><tr><th className={th}>Page</th><th className={th}>Seconds a turn</th><th className={th}>Turns a cycle</th><th className={th}>School turns</th><th className={th}>Whizzer turns</th><th className={th}>Order</th><th className={th}></th></tr></thead>
              <tbody>
                {[{ key: '*', label: 'Whole site (default)', pool: true }, ...SPONSOR_PAGES].map(p => {
                  const r = rowOf(p.key), own = p.key === '*' || splits.some(s => s.page === p.key), dirty = !!sd[p.key]
                  const c = cleanSplit({ seconds: Number(r.seconds), slots: Number(r.slots), school_slots: p.pool ? Number(r.school_slots) : 0 })
                  return (
                    <tr key={p.key} className={`border-t border-slate-200 ${p.key === '*' ? 'bg-amber-50 font-semibold' : ''}`}>
                      <td className={td}>{p.label}{p.key !== '*' && !own && <span className="ml-1 text-xs font-normal text-slate-400">follows site</span>}{PREVIEW[p.key] && <a className="ml-2 text-xs font-normal text-blue-700 underline" href={`${PREVIEW[p.key]}?sponsor_preview=1`} target="_blank" rel="noreferrer">preview</a>}</td>
                      <td className={td}><input inputMode="numeric" className={num} value={r.seconds} onChange={e => setRow(p.key, 'seconds', e.target.value)} aria-label={`${p.label}: seconds`} /></td>
                      <td className={td}><input inputMode="numeric" className={num} value={r.slots} onChange={e => setRow(p.key, 'slots', e.target.value)} aria-label={`${p.label}: turns`} /></td>
                      <td className={td}>{p.pool ? <input inputMode="numeric" className={num} value={r.school_slots} onChange={e => setRow(p.key, 'school_slots', e.target.value)} aria-label={`${p.label}: school turns`} /> : <span className="text-slate-400">no schools here</span>}</td>
                      <td className={td}>{c.slots - c.school_slots}</td>
                      <td className={`${td} whitespace-nowrap font-mono text-xs font-normal`}>{cyclePattern(c).map(s => (s ? 'S' : 'W')).join(' ')}</td>
                      <td className={`${td} whitespace-nowrap font-normal`}>
                        <button className="text-blue-700 underline disabled:text-slate-300 disabled:no-underline" disabled={busy || !dirty} onClick={() => saveSplit(p.key)}>Save</button>
                        {p.key !== '*' && own && <button className="ml-3 text-slate-600 underline" onClick={async () => { if (await send({ action: 'split_reset', page: p.key }, 'Back to the whole-site numbers.')) setSd(d => { const n = { ...d }; delete n[p.key]; return n }) }}>Follow site</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">S = a school’s sponsor, W = a Whizzer sponsor. Seconds 3 to 120, turns 1 to 24.</p>
        </div>
      )}
    </div>
  )
}
