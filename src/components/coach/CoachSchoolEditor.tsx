'use client'
// Coach area → School (Kyle 2026-12-11): the coach changes the school profile — logo, colors, names, links — but not
// what NJSIAA sets or what's fixed (name, town, county, address, group, conference), shown locked. One school row
// serves both the boys and girls pages, so these changes show on both.
import { useEffect, useState } from 'react'

type School = Record<string, string | number | null>
const input = 'w-full border border-slate-300 bg-white px-2 py-1.5 text-sm'
const label = 'block text-xs font-semibold text-slate-600 mb-1'

export function CoachSchoolEditor({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const [s, setS] = useState<School | null>(null)
  const [draft, setDraft] = useState<School>({})
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    fetch(`/api/coach/school?school=${schoolId}&program=${program}`, { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.school) { setS(d.school); setDraft(d.school) } else setMsg({ ok: false, text: d.error ?? 'Couldn’t load' }) })
  }, [schoolId, program])
  if (!s) return <p className="text-slate-500">{msg?.text ?? 'Loading…'}</p>
  const v = (k: string) => (draft[k] ?? '') as string
  const set = (k: string, val: string) => setDraft(d => ({ ...d, [k]: val }))
  const changed = Object.keys(draft).filter(k => (draft[k] ?? '') !== (s[k] ?? '') && !LOCKED.includes(k))
  const save = async () => {
    setBusy(true); setMsg(null)
    const r = await fetch('/api/coach/school', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, fields: Object.fromEntries(changed.map(k => [k, draft[k]])) }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? 'Couldn’t save' }); return }
    setS(draft); setMsg({ ok: true, text: 'Saved. The public page updates within a few minutes.' })
  }
  const upload = async (f: File) => {
    const form = new FormData()
    form.set('school', String(schoolId)); form.set('program', program); form.set('kind', 'logo'); form.set('file', f)
    const r = await fetch('/api/coach/school/image', { method: 'POST', body: form })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Couldn’t upload' }); else set('logo_url', d.url)
  }
  const color = (k: string, l: string) => (
    <div>
      <span className={label}>{l}</span>
      <div className="flex items-center gap-2">
        <input type="color" value={v(k) || '#000000'} onChange={e => set(k, e.target.value)} className="h-8 w-10 border border-slate-300" />
        <input value={v(k)} onChange={e => set(k, e.target.value)} placeholder="#0b1f3a" className={`${input} w-28`} />
      </div>
    </div>
  )
  const text = (k: string, l: string, ph = '') => (
    <label className="block"><span className={label}>{l}</span><input value={v(k)} onChange={e => set(k, e.target.value)} placeholder={ph} className={input} /></label>
  )
  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold">School</h1>
        <a href={`/${side}/schools/${schoolId}`} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">See the public page</a>
      </div>

      <section className="space-y-3 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Look</h2>
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center border border-slate-200" style={{ background: v('header_background') || '#fff' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {v('logo_url') ? <img src={v('logo_url')} alt="" className="max-h-16 max-w-16 object-contain" /> : <span className="text-xs text-slate-400">No logo</span>}
          </div>
          <label className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">
            Upload a logo
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f) }} />
          </label>
          <span className="text-xs text-slate-500">PNG with a clear background works best. Up to 5 MB.</span>
        </div>
        <div className="flex flex-wrap gap-4">
          {color('color_primary', 'Main color')}
          {color('color_secondary', 'Second color')}
          {color('color_tertiary', 'Third color')}
          {color('header_background', 'Header background')}
        </div>
      </section>

      <section className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Names</h2>
        {text('mascot', 'Mascot', 'Panthers')}
        {text('nickname', 'Nickname', 'The Pack')}
        {text('short_name', 'Short name (tight spots)', 'Collingswood')}
        {text('founded_year', 'Program founded', '1972')}
      </section>

      <section className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Links</h2>
        {text('website_url', 'Website', 'https://…')}
        {text('twitter_handle', 'X / Twitter', '@handle')}
        {text('facebook_url', 'Facebook', 'https://facebook.com/…')}
        {text('instagram_handle', 'Instagram', '@handle')}
      </section>

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy || !changed.length} className="bg-black px-5 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save changes'}</button>
        {msg && <span className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</span>}
        <span className="text-xs text-slate-500">These show on both the boys and girls pages.</span>
      </div>

      <section className="border border-slate-200 bg-slate-50 p-4 text-sm">
        <h2 className="font-semibold">Set by NJSIAA</h2>
        <p className="mb-2 text-xs text-slate-500">These come from NJSIAA and stay as they are. Something wrong? Tell Mat Whizzer.</p>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1">
          <dt className="text-slate-500">Name</dt><dd>{s.display_name}</dd>
          <dt className="text-slate-500">Town</dt><dd>{s.town ?? '—'}</dd>
          <dt className="text-slate-500">County</dt><dd>{s.county ?? '—'}</dd>
          <dt className="text-slate-500">Address</dt><dd>{s.address ?? '—'}</dd>
          <dt className="text-slate-500">Group</dt><dd>{[s.section, s.classification].filter(Boolean).join(' ') || '—'}</dd>
          <dt className="text-slate-500">Conference</dt><dd>{s.athletic_conference ?? '—'}</dd>
        </dl>
      </section>

      <section className="border border-dashed border-slate-300 p-4 text-sm text-slate-600">
        <h2 className="font-semibold text-slate-800">Trophy Case, All-time Lineup and History</h2>
        <p className="mt-1">Coming next: correct and add to your program&apos;s trophy case, all-time lineup and postseason history here.</p>
      </section>
    </div>
  )
}
const LOCKED = ['display_name', 'town', 'county', 'address', 'section', 'classification', 'athletic_conference']
