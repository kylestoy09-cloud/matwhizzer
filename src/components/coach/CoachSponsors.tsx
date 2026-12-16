'use client'
// School Profile → Sponsor Banners (Kyle 2026-12-15): a school's own sponsors for the banner at the top of the site's
// pages. Upload the image, paste the link, choose where each sponsor travels (anywhere, or named pages), or waive a
// page so Mat Whizzer's sponsors take the school's turns there. The split itself is Mat Whizzer's. Saved at once
// (/api/coach/sponsors); the demo area keeps everything in the browser.
import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SPLIT, SPONSORS_LIVE, SPONSOR_PAGES, pageLabel, type Split } from '@/lib/sponsorPages'

type Banner = { id: string; side: 'M' | 'F' | 'B'; sponsor_name: string | null; image_url: string; image_phone_url: string | null; link_url: string | null; pages: string[]; active: boolean; shows: number; clicks: number; shows30: number; clicks30: number }
const POOL = SPONSOR_PAGES.filter(p => p.pool)
const input = 'border border-slate-300 bg-white px-2 py-1.5 text-sm'
const btn = 'bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40'

/** how a banner will look on the site (Kyle 2026-12-15: "give them a preview of how it will look on the site - show it
 *  on their page, score card and standings"): the real pages in phone-size frames, with this banner in the banner's
 *  place and the school's thank-you bar under it. Nothing is saved or counted by looking. */
function SitePreview({ img, phone, name, schoolId, program, meet }: { img: string; phone: string | null; name: string; schoolId: number; program: 'M' | 'F'; meet: string | null }) {
  const side = program === 'F' ? 'girls' : 'boys'
  const q = `sponsor_draft=${encodeURIComponent(img)}${phone ? `&sponsor_draft_phone=${encodeURIComponent(phone)}` : ''}&sponsor_name=${encodeURIComponent(name || 'Your sponsor')}&sponsor_school=${schoolId}&sponsor_g=${program}`
  const pages = [
    { label: 'Your school page', href: `/${side}/schools/${schoolId}?${q}` },
    ...(meet ? [{ label: 'A score card', href: `/meets/${meet}?${q}` }] : []),
    { label: 'Standings', href: `/${side}/standings?${q}` },
  ]
  // Kyle 2026-12-15: "give this a switch so you can see the desktop version and the mobile version"
  const [view, setView] = useState<'phone' | 'computer'>('phone'), [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setWide(el.clientWidth)
    fit()
    const ro = new ResizeObserver(fit); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const tab = (on: boolean) => `px-3 py-1 text-xs font-semibold border ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`
  const scale = wide ? Math.min(1, wide / 1280) : 0.5
  const shown = pages[Math.min(at, pages.length - 1)]
  return (
    <div className="mt-2 border border-slate-300 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">How it will look on the site</p>
        <div className="flex">
          <button type="button" className={tab(view === 'phone')} onClick={() => setView('phone')}>Phone</button>
          <button type="button" className={tab(view === 'computer')} onClick={() => setView('computer')}>Computer</button>
        </div>
      </div>
      <div ref={box} className="mt-2">
        {view === 'phone' ? (
          <div className="flex gap-4 overflow-x-auto pb-2">
            {pages.map(p => (
              <div key={p.label} className="shrink-0">
                <p className="text-xs font-semibold text-slate-700">{p.label} <a href={p.href} target="_blank" rel="noreferrer" className="ml-1 font-normal text-blue-700 underline">full size</a></p>
                <div className="mt-1 h-[420px] w-[244px] overflow-hidden rounded-xl border-4 border-slate-900">
                  <iframe src={p.href} title={p.label} className="h-[672px] w-[390px] origin-top-left bg-white" style={{ transform: 'scale(0.605)' }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {pages.map((p, i) => <button key={p.label} type="button" className={tab(i === at)} onClick={() => setAt(i)}>{p.label}</button>)}
              <a href={shown.href} target="_blank" rel="noreferrer" className="text-xs text-blue-700 underline">full size</a>
            </div>
            <div className="mt-2 overflow-hidden border-2 border-slate-900" style={{ height: Math.round(760 * scale) }}>
              <iframe key={shown.href} src={shown.href} title={shown.label} className="h-[760px] w-[1280px] origin-top-left bg-white" style={{ transform: `scale(${scale})` }} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Travels({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div>
      <label className="flex items-center gap-1.5 text-sm font-semibold"><input type="checkbox" checked={!value.length} onChange={() => onChange([])} />Anywhere (random)</label>
      <p className="text-xs text-slate-500">Or pick the pages this sponsor goes on:</p>
      <div className="mt-1 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
        {POOL.map(p => <label key={p.key} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={value.includes(p.key)} onChange={() => onChange(value.includes(p.key) ? value.filter(k => k !== p.key) : [...value, p.key])} />{p.label}</label>)}
      </div>
    </div>
  )
}

export function CoachSponsors({ schoolId, program, demo }: { schoolId: number; program: 'M' | 'F'; demo?: boolean }) {
  const [banners, setBanners] = useState<Banner[]>([]), [waived, setWaived] = useState<string[]>([])
  const [split, setSplit] = useState<Split>(DEFAULT_SPLIT), [both, setBoth] = useState(false)
  const [needs, setNeeds] = useState(false), [loaded, setLoaded] = useState(!!demo)
  const [meet, setMeet] = useState<string | null>(null)
  // the picked files as pictures this browser can show (the preview frames read them)
  const [pick, setPick] = useState<{ img: string | null; phone: string | null }>({ img: null, phone: null })
  const [seeing, setSeeing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const qs = `school_id=${schoolId}&program=${program}`
  const load = useCallback(() => { if (demo) return Promise.resolve(); return fetch(`/api/coach/sponsors?${qs}`, { cache: 'no-store' }).then(r => r.json()).then(d => { setBanners(d.banners ?? []); setWaived(d.waived ?? []); if (d.split) setSplit(d.split); setBoth(!!d.both); setMeet(d.previewMeet ?? null); setNeeds(!!d.needsMigration); setLoaded(true) }) }, [demo, qs])
  useEffect(() => { load() }, [load])

  const [nb, setNb] = useState<{ name: string; link: string; pages: string[]; side: 'M' | 'F' | 'B'; file: File | null; phone: File | null }>({ name: '', link: '', pages: [], side: program, file: null, phone: null })
  const [formKey, setFormKey] = useState(0)
  const reset = () => { setPick({ img: null, phone: null }); setNb({ name: '', link: '', pages: [], side: program, file: null, phone: null }); setFormKey(k => k + 1) }
  const add = async () => {
    if (!nb.name.trim() || !nb.file) return
    if (demo) {
      setBanners(b => [...b, { id: `demo-${Date.now()}`, side: nb.side, sponsor_name: nb.name.trim(), image_url: URL.createObjectURL(nb.file!), image_phone_url: nb.phone ? URL.createObjectURL(nb.phone) : null, link_url: nb.link.trim() || null, pages: nb.pages, active: true, shows: 0, clicks: 0, shows30: 0, clicks30: 0 }])
      reset(); setNote({ ok: true, text: 'Added here in the demo only. In your real School Profile it goes on the site at once.' }); return
    }
    setBusy(true); setNote(null)
    const f = new FormData()
    f.set('school_id', String(schoolId)); f.set('program', program); f.set('name', nb.name); f.set('link', nb.link); f.set('pages', nb.pages.join(',')); f.set('side', nb.side); f.set('file', nb.file)
    if (nb.phone) f.set('file_phone', nb.phone)
    const r = await fetch('/api/coach/sponsors', { method: 'POST', body: f }).then(x => x.json()).catch(() => ({ error: 'Couldn’t reach the server' }))
    setBusy(false)
    if (r.error) return setNote({ ok: false, text: r.error })
    reset(); setNote({ ok: true, text: 'Added.' }); load()
  }
  const put = async (body: Record<string, unknown>, local: () => void) => {
    if (demo) { local(); return true }
    setBusy(true); setNote(null)
    const r = await fetch('/api/coach/sponsors', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ school_id: schoolId, program, ...body }) }).then(x => x.json()).catch(() => ({ error: 'Couldn’t reach the server' }))
    setBusy(false)
    if (r.error) { setNote({ ok: false, text: r.error }); return false }
    await load(); return true
  }
  const del = async (b: Banner) => {
    if (!window.confirm(`Delete ${b.sponsor_name ?? 'this sponsor'}’s banner?`)) return
    if (demo) return setBanners(x => x.filter(y => y.id !== b.id))
    setBusy(true)
    await fetch(`/api/coach/sponsors?${qs}&id=${b.id}`, { method: 'DELETE' }).catch(() => {})
    setBusy(false); load()
  }
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ name: string; link: string; pages: string[]; side: 'M' | 'F' | 'B' }>({ name: '', link: '', pages: [], side: program })
  const waive = (page: string, on: boolean) => put({ waive: page, on }, () => setWaived(w => (on ? [...new Set([...w, page])] : w.filter(k => k !== page))))
  const waiveAll = async (on: boolean) => { for (const p of POOL) if (waived.includes(p.key) !== on) await waive(p.key, on) }
  const live = banners.filter(b => b.active)
  const onPage = (k: string) => live.filter(b => !b.pages.length || b.pages.includes(k))
  const side = program === 'F' ? 'girls' : 'boys'

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-bold">Sponsor Banners</h1>
      <p className="mt-1 text-sm text-slate-600">Your sponsors on the banner at the top of Mat Whizzer’s pages. On your school page, and on every page your {side} team is on (standings, rankings, match cards and so on), school sponsors get <b>{split.school_slots} of every {split.slots}</b> turns, {split.seconds} seconds each. Add one sponsor and it fills all your turns; add many and they take turns.</p>
      {!SPONSORS_LIVE && <p className="mt-2 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">Banners aren’t on the public site yet. You can set yours up now so they’re ready.</p>}
      {needs && <p className="mt-2 text-sm text-red-700">Sponsor Banners isn’t switched on yet. Check back soon.</p>}
      {note && <p className={`mt-2 text-sm ${note.ok ? 'text-emerald-700' : 'text-red-700'}`}>{note.text}</p>}

      <div className="mt-4 border border-slate-300 bg-slate-50 p-3" key={formKey}>
        <p className="text-sm font-bold">Add a sponsor</p>
        <div className="mt-2 space-y-2">
          <label className="block text-xs font-semibold text-slate-600">Sponsor’s name<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={nb.name} maxLength={120} onChange={e => setNb({ ...nb, name: e.target.value })} /></label>
          <label className="block text-xs font-semibold text-slate-600">Link (where a tap goes)<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={nb.link} onChange={e => setNb({ ...nb, link: e.target.value })} placeholder="https://" /></label>
          <label className="block text-xs font-semibold text-slate-600">Banner image, 728 × 90<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-0.5 block text-sm font-normal" onChange={e => { const f = e.target.files?.[0] ?? null; setNb({ ...nb, file: f }); setPick(p => ({ ...p, img: f ? URL.createObjectURL(f) : null })) }} /></label>
          <label className="block text-xs font-semibold text-slate-600">Phone image, 320 × 50 (optional)<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-0.5 block text-sm font-normal" onChange={e => { const f = e.target.files?.[0] ?? null; setNb({ ...nb, phone: f }); setPick(p => ({ ...p, phone: f ? URL.createObjectURL(f) : null })) }} /></label>
          <p className="text-xs text-slate-500">Without a phone image the big one is shrunk to fit a phone. JPG, PNG, WebP or GIF, up to 2 MB.</p>
          {both && <label className="block text-xs font-semibold text-slate-600">Program<select className={`${input} mt-0.5 block font-normal text-slate-900`} value={nb.side} onChange={e => setNb({ ...nb, side: e.target.value as 'M' | 'F' | 'B' })}><option value={program}>{program === 'F' ? 'Girls' : 'Boys'} only</option><option value="B">Boys and girls</option></select></label>}
          <Travels value={nb.pages} onChange={pages => setNb({ ...nb, pages })} />
          {pick.img && <SitePreview img={pick.img} phone={pick.phone} name={nb.name} schoolId={schoolId} program={program} meet={meet} />}
          <button className={btn} disabled={busy || !nb.name.trim() || !nb.file} onClick={add}>Add sponsor</button>
        </div>
      </div>

      <h2 className="mt-6 text-lg font-bold">Your sponsors ({banners.length})</h2>
      <div className="mt-2 space-y-3">
        {banners.map(b => (
          <div key={b.id} className={`border border-slate-200 p-3 ${b.active ? '' : 'bg-slate-50 opacity-70'}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={b.image_url} alt="" className="block aspect-[728/90] w-full max-w-[364px] border border-slate-200 object-contain" />
            <p className="mt-2 text-sm font-semibold">{b.sponsor_name}<span className="font-normal text-slate-500">{b.side === 'B' ? ' · boys and girls' : ''}{!b.active && ' · off'}</span></p>
            <p className="text-sm text-slate-600">{b.pages.length ? b.pages.map(pageLabel).join(', ') : 'Anywhere (random)'}</p>
            <p className="truncate text-sm text-slate-600">{b.link_url ?? 'No link'}</p>
            <p className="mt-1 text-sm"><b>{b.shows.toLocaleString()}</b> times shown · <b>{b.clicks.toLocaleString()}</b> clicks</p>
            <p className="text-xs text-slate-500">Last 30 days: {b.shows30.toLocaleString()} shown, {b.clicks30.toLocaleString()} clicks</p>
            <div className="mt-2 flex gap-4 text-sm">
              <button className="text-blue-700 underline" onClick={() => { setOpen(open === b.id ? null : b.id); setDraft({ name: b.sponsor_name ?? '', link: b.link_url ?? '', pages: b.pages, side: b.side }) }}>{open === b.id ? 'Close' : 'Change'}</button>
              <button className="text-blue-700 underline" onClick={() => put({ id: b.id, active: !b.active }, () => setBanners(x => x.map(y => (y.id === b.id ? { ...y, active: !y.active } : y))))}>{b.active ? 'Turn off' : 'Turn on'}</button>
              <button className="text-blue-700 underline" onClick={() => setSeeing(seeing === b.id ? null : b.id)}>{seeing === b.id ? 'Hide preview' : 'Preview on the site'}</button>
              <button className="text-red-700 underline" onClick={() => del(b)}>Delete</button>
            </div>
            {seeing === b.id && <SitePreview img={b.image_url} phone={b.image_phone_url} name={b.sponsor_name ?? ''} schoolId={schoolId} program={program} meet={meet} />}
            {open === b.id && (
              <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                <label className="block text-xs font-semibold text-slate-600">Sponsor’s name<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
                <label className="block text-xs font-semibold text-slate-600">Link<input className={`${input} mt-0.5 block w-full font-normal text-slate-900`} value={draft.link} onChange={e => setDraft({ ...draft, link: e.target.value })} /></label>
                {both && <label className="block text-xs font-semibold text-slate-600">Program<select className={`${input} mt-0.5 block font-normal text-slate-900`} value={draft.side} onChange={e => setDraft({ ...draft, side: e.target.value as 'M' | 'F' | 'B' })}><option value={program}>{program === 'F' ? 'Girls' : 'Boys'} only</option><option value="B">Boys and girls</option></select></label>}
                <Travels value={draft.pages} onChange={pages => setDraft({ ...draft, pages })} />
                <p className="text-xs text-slate-500">A new image? Delete this one and add the sponsor again.</p>
                <button className={btn} disabled={busy} onClick={async () => { if (await put({ id: b.id, ...draft }, () => setBanners(x => x.map(y => (y.id === b.id ? { ...y, sponsor_name: draft.name, link_url: draft.link || null, pages: draft.pages, side: draft.side } : y))))) setOpen(null) }}>Save</button>
              </div>
            )}
          </div>
        ))}
        {loaded && !banners.length && <p className="text-sm text-slate-500">None yet. Until you add one, Mat Whizzer’s sponsors show in your turns.</p>}
      </div>

      <h2 className="mt-6 text-lg font-bold">Page by page</h2>
      <p className="text-sm text-slate-600">Who shows in your turns on each page. Tick <b>Waive</b> to give your turns on a page to Mat Whizzer’s sponsors.</p>
      <div className="mt-1 flex gap-4 text-sm"><button className="text-blue-700 underline" disabled={busy} onClick={() => waiveAll(true)}>Waive every page</button><button className="text-blue-700 underline" disabled={busy} onClick={() => waiveAll(false)}>Waive none</button></div>
      <div className="mt-2 divide-y divide-slate-200 border border-slate-200">
        {POOL.map(p => { const w = waived.includes(p.key), list = onPage(p.key); return (
          <div key={p.key} className="px-3 py-1.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{p.label}</span>
              <label className="flex shrink-0 items-center gap-1.5"><input type="checkbox" checked={w} disabled={busy} onChange={e => waive(p.key, e.target.checked)} />Waive</label>
            </div>
            <p className={w || !list.length ? 'text-slate-500' : 'text-slate-700'}>{w ? 'Waived: Mat Whizzer’s sponsors' : list.length ? list.map(b => b.sponsor_name).join(', ') : 'No sponsor: Mat Whizzer’s sponsors'}</p>
          </div>
        ) })}
      </div>
    </div>
  )
}
