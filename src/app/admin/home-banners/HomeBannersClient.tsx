'use client'
// Home Page Banner (Kyle 2026-12-09, Admin Settings): "a series of banners similar to the daily challenge winners that
// users see when going on the site — little ads for reasons to sign up or check out the h2h … i can make a bunch and
// have them rotate — set it up so that i could essentially create the daily challenge winner banner on my own".
// One site-wide list (universal since 2026-12-10, Kyle: "truly universal … rotate site wide"): make one (the bold line, the rest, a link, colors — presets start from the site's bars), see it
// as the page will, switch it on or off, set who sees it and its days, and drag the rotation order with the arrows.
import { useCallback, useEffect, useRef, useState } from 'react'
import { BannerBar, PREVIEW_MSG } from '@/components/site/HomeBannerBar'
import { AUDIENCE_LABEL, BANNER_PRESETS, liveOn, type Audience, type HomeBanner } from '@/lib/homeBanners'

type Draft = Omit<HomeBanner, 'id' | 'sort_order'> & { id?: string }
const blank = (): Draft => ({ name: '', lead: '', body: '', link_text: '', link_href: '', bg_color: '#d4192a', border_color: '#a3111f', text_color: '#ffffff', audience: 'all', active: true, starts_on: null, ends_on: null })
// the Daily Challenge winner bar, as a starting point (Kyle: "so that i could essentially create the daily challenge winner banner on my own")
const WINNER_EXAMPLE: Draft = { ...blank(), name: 'Example — like the Daily Challenge winner bar', lead: 'Play the Mat Whizzer Daily Challenge!', body: 'One question a day, 30 seconds. Win a Mat Whizzer hat and t-shirt.', link_text: 'Play today →', link_href: '/' }
const input = 'border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black'
const easternDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

/** the banner on the real home page (Kyle 2026-12-10: "an aesthetic style tool that allows me to see what the banner i
 *  create looks like"): the boys or girls home page in a frame, on a desktop or a phone, with the banner being made under
 *  the header as visitors will see it. Every change shows right away; nothing is saved or shown to anyone else. */
function HomePreview({ banner }: { banner: Parameters<typeof BannerBar>[0]['b'] }) {
  const [side, setSide] = useState<'boys' | 'girls'>('boys')
  const [view, setView] = useState<'desktop' | 'mobile'>('desktop')
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [boxW, setBoxW] = useState(900)
  const latest = useRef(banner)
  latest.current = banner
  const send = useCallback(() => frame.current?.contentWindow?.postMessage({ type: PREVIEW_MSG, banner: latest.current }, window.location.origin), [])
  // the framed page asks for the banner once it is ready; after that every change is sent as it is made
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === `${PREVIEW_MSG}-ready`) send() }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [send])
  useEffect(() => { send() }, [banner, send])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const W = view === 'desktop' ? 1280 : 390, H = view === 'desktop' ? 760 : 720
  const scale = view === 'desktop' ? Math.min(1, boxW / W) : 1
  const pill = (on: boolean) => `border px-2.5 py-0.5 text-xs font-semibold ${on ? 'border-black bg-black text-white' : 'border-slate-300 bg-white text-slate-600'}`
  return (
    <div className="mt-4">
      <div className="mb-2 flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">On the home page</span>
        {(['boys', 'girls'] as const).map(s => <button key={s} onClick={() => setSide(s)} className={pill(side === s)}>{s === 'boys' ? 'Boys' : 'Girls'}</button>)}
        <span className="w-2" />
        {(['desktop', 'mobile'] as const).map(v => <button key={v} onClick={() => setView(v)} className={pill(view === v)}>{v === 'desktop' ? 'Desktop' : 'Mobile (390)'}</button>)}
        <span className="ml-2 text-xs text-slate-400">Only you see this — it changes as you type.</span>
      </div>
      <div ref={box} className={view === 'mobile' ? 'flex justify-center bg-slate-100 py-4' : 'overflow-hidden border border-slate-300 bg-white'} style={view === 'desktop' ? { height: H * scale } : undefined}>
        <div className={view === 'mobile' ? 'border-[10px] border-slate-900 bg-white' : ''} style={view === 'desktop' ? { width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'top left' } : { width: W + 20 }}>
          <iframe ref={frame} key={side} src={`/${side}?bannerPreview=1`} title="Home page preview" style={{ width: W, height: H, border: 0, display: 'block' }} />
        </div>
      </div>
    </div>
  )
}

export function HomeBannersClient() {
  const [rows, setRows] = useState<HomeBanner[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [edit, setEdit] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    fetch('/api/admin/home-banners').then(r => r.json()).then(x => (x.error ? setError(x.error) : (setRows(x.rows), setError(null)))).catch(() => setError('Could not load'))
  }, [])
  useEffect(() => { load() }, [load])

  const call = async (method: string, body?: unknown, q = '') => {
    setBusy(true)
    try {
      const r = await fetch(`/api/admin/home-banners${q}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? 'Failed')
      setError(null); load(); return true
    } catch (e) { setError((e as Error).message); return false } finally { setBusy(false) }
  }
  const save = async () => { if (edit && (await call(edit.id ? 'PUT' : 'POST', { ...edit }))) setEdit(null) }
  const flip = (b: HomeBanner) => call('PUT', { ...b, active: !b.active })
  const move = (i: number, d: -1 | 1) => { if (!rows) return; const o = rows.map(r => r.id); const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; call('PATCH', { order: o }) }
  const remove = (b: HomeBanner) => { if (confirm(`Delete the banner "${b.name}"?`)) call('DELETE', undefined, `?id=${b.id}`) }

  const day = easternDay()
  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="text-xl font-bold text-slate-900">Home Page Banner</h1>
      <p className="mt-1 text-sm text-slate-500">
        Bars across the top of the boys and girls home pages (one list for the whole site), like the Daily Challenge winner bar. The live ones take turns: each visit shows the next one, in this order.
        A visitor can hide them for the day with the ×. &quot;Signed-out visitors&quot; banners (sign-up ads) never show to someone signed in.
      </p>
      {error && <p className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}{/home_banners/.test(error) ? ' — run docs/migrations/20261210_home_banners_universal.sql first.' : ''}</p>}

      <div className="mt-4 flex gap-2">
        <button disabled={busy} onClick={() => setEdit(blank())} className="border border-slate-900 bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700">New banner</button>
        <button disabled={busy} onClick={() => setEdit({ ...WINNER_EXAMPLE })} className="border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">Start from the Daily Challenge bar</button>
      </div>

      {edit && (
        <div className="mt-4 border border-slate-300 bg-slate-50 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Preview — as the home page shows it</p>
          <BannerBar b={edit} onClose={() => {}} />
          <HomePreview banner={edit} />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-600 sm:col-span-2">Name (for this list only)<input className={`${input} mt-0.5 block w-full`} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="H2H ad" /></label>
            <label className="text-xs text-slate-600">Bold line<input className={`${input} mt-0.5 block w-full`} value={edit.lead ?? ''} onChange={e => setEdit({ ...edit, lead: e.target.value })} placeholder="Who wins? Find out on Head to Head." /></label>
            <label className="text-xs text-slate-600">The rest of the line<input className={`${input} mt-0.5 block w-full`} value={edit.body ?? ''} onChange={e => setEdit({ ...edit, body: e.target.value })} placeholder="Pick any two wrestlers this season." /></label>
            <label className="text-xs text-slate-600">Link words<input className={`${input} mt-0.5 block w-full`} value={edit.link_text ?? ''} onChange={e => setEdit({ ...edit, link_text: e.target.value })} placeholder="Try it →" /></label>
            <label className="text-xs text-slate-600">Link goes to (a page like /h2h, or a web address)<input className={`${input} mt-0.5 block w-full`} value={edit.link_href ?? ''} onChange={e => setEdit({ ...edit, link_href: e.target.value })} placeholder="/h2h" /></label>
            <div className="text-xs text-slate-600 sm:col-span-2">
              Colors
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {BANNER_PRESETS.map(p => (
                  <button key={p.label} onClick={() => setEdit({ ...edit, bg_color: p.bg, border_color: p.border, text_color: p.text })} className="border px-2 py-1 text-xs font-semibold" style={{ background: p.bg, borderColor: p.border, color: p.text }}>{p.label}</button>
                ))}
                {([['bg_color', 'Background'], ['border_color', 'Edge'], ['text_color', 'Words']] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-1">{l}<input type="color" value={edit[k]} onChange={e => setEdit({ ...edit, [k]: e.target.value })} className="h-6 w-8 border border-slate-300" /></label>
                ))}
              </div>
            </div>
            <label className="text-xs text-slate-600">Who sees it
              <select className={`${input} mt-0.5 block w-full`} value={edit.audience} onChange={e => setEdit({ ...edit, audience: e.target.value as Audience })}>
                {(Object.keys(AUDIENCE_LABEL) as Audience[]).map(a => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-3 text-xs text-slate-600">
              <label>First day (optional)<input type="date" className={`${input} mt-0.5 block`} value={edit.starts_on ?? ''} onChange={e => setEdit({ ...edit, starts_on: e.target.value || null })} /></label>
              <label>Last day (optional)<input type="date" className={`${input} mt-0.5 block`} value={edit.ends_on ?? ''} onChange={e => setEdit({ ...edit, ends_on: e.target.value || null })} /></label>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /> On (in the rotation)</label>
          </div>
          <div className="mt-4 flex gap-2">
            <button disabled={busy} onClick={save} className="border border-blue-700 bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">{edit.id ? 'Save' : 'Add banner'}</button>
            <button disabled={busy} onClick={() => setEdit(null)} className="border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-100">Cancel</button>
          </div>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {rows === null ? <p className="text-sm text-slate-400">{error ? '' : 'Loading…'}</p> : rows.length === 0 ? <p className="text-sm text-slate-500">No banners yet.</p> : rows.map((b, i) => {
          const live = liveOn(b, day)
          return (
            <div key={b.id} className={`border ${live ? 'border-slate-300' : 'border-dashed border-slate-300 opacity-70'} bg-white`}>
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="w-5 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
                <span className="font-semibold text-slate-800">{b.name}</span>
                <span className={`px-1.5 py-0.5 text-[10px] font-bold uppercase ${live ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{live ? 'Live' : !b.active ? 'Off' : b.starts_on && b.starts_on > day ? `Starts ${b.starts_on}` : 'Ended'}</span>
                <span className="text-xs text-slate-500">{AUDIENCE_LABEL[b.audience]}{b.starts_on || b.ends_on ? ` · ${b.starts_on ?? '…'} to ${b.ends_on ?? '…'}` : ''}</span>
                <div className="ml-auto flex gap-1">
                  <button disabled={busy || i === 0} onClick={() => move(i, -1)} title="Earlier in the rotation" className="border border-slate-300 px-1.5 text-xs disabled:opacity-30">↑</button>
                  <button disabled={busy || i === rows.length - 1} onClick={() => move(i, 1)} title="Later in the rotation" className="border border-slate-300 px-1.5 text-xs disabled:opacity-30">↓</button>
                  <button disabled={busy} onClick={() => flip(b)} className="border border-slate-300 px-2 text-xs hover:bg-slate-50">{b.active ? 'Turn off' : 'Turn on'}</button>
                  <button disabled={busy} onClick={() => setEdit({ ...b })} className="border border-slate-300 px-2 text-xs hover:bg-slate-50">Edit</button>
                  <button disabled={busy} onClick={() => setEdit({ ...b, id: undefined, name: `${b.name} (copy)` })} className="border border-slate-300 px-2 text-xs hover:bg-slate-50">Copy</button>
                  <button disabled={busy} onClick={() => remove(b)} className="border border-red-300 px-2 text-xs text-red-700 hover:bg-red-50">Delete</button>
                </div>
              </div>
              <BannerBar b={b} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
