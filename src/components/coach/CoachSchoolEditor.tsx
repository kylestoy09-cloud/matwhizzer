'use client'
// Coach area → School (Kyle 2026-12-11).
//   - The program's own page: mascot, nickname, founded year, website, X, Facebook, Instagram (only this gender's page).
//   - Logo and colors: the coach asks; Mat Whizzer approves "just to ensure it looks right".
//   - Set by NJSIAA: name, town, county, address, group, conference — shown, never changed.
//   - Trophy case, all-time lineup, postseason history: the coach confirms each, or disputes it and says what's wrong
//     (Mat Whizzer gets an alert and resolves it).
import { useCallback, useEffect, useState } from 'react'
import { KIND_LABEL, type ChangeRequest, type RequestKind } from '@/lib/schoolRequests'
import { PublicLink } from './CoachContext'

type Row = Record<string, string | number | null>
const input = 'w-full border border-slate-300 bg-white px-2 py-1.5 text-sm'
const label = 'block text-xs font-semibold text-slate-600 mb-1'
const FIELDS: [string, string, string][] = [
  ['mascot', 'Mascot', 'Panthers'], ['nickname', 'Nickname', 'The Pack'], ['founded_year', 'Program founded', '1972'],
  ['website_url', 'Website', 'https://…'], ['twitter_handle', 'X / Twitter', '@handle'], ['facebook_url', 'Facebook', 'https://facebook.com/…'], ['instagram_handle', 'Instagram', '@handle'],
]
const HISTORY: { kind: RequestKind; tab: string }[] = [{ kind: 'trophy_case', tab: 'trophy' }, { kind: 'all_time_lineup', tab: 'alltime' }, { kind: 'postseason_history', tab: 'postseason' }]
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export function CoachSchoolEditor({ schoolId, program, side }: { schoolId: number; program: 'M' | 'F'; side: string }) {
  const q = `school=${schoolId}&program=${program}`
  const team = program === 'F' ? 'Girls' : 'Boys'
  const [s, setS] = useState<Row | null>(null)
  const [saved, setSaved] = useState<Row>({})
  const [draft, setDraft] = useState<Row>({})
  const [look, setLook] = useState<Row>({})
  const [requests, setRequests] = useState<ChangeRequest[]>([])
  const [dispute, setDispute] = useState<RequestKind | null>(null)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  // streaming links (Kyle 2026-12-11): Hudl and NFHS Network for this season
  const [streams, setStreams] = useState({ hudl: '', nfhs: '', season: '' })
  const [streamsSaved, setStreamsSaved] = useState({ hudl: '', nfhs: '' })

  const load = useCallback(() => {
    fetch(`/api/coach/school?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => {
      if (!d.school) { setMsg({ ok: false, text: d.error ?? 'Couldn’t load' }); return }
      setS(d.school)
      // this program's own value, or the school's until it has one
      const mine = Object.fromEntries(FIELDS.map(([k]) => [k, d.program?.[k] ?? d.school[k] ?? '']))
      setSaved(mine); setDraft(mine)
      const st = { hudl: d.streams?.hudl ?? '', nfhs: d.streams?.nfhs ?? '' }
      setStreams({ ...st, season: d.streams?.season ?? '' }); setStreamsSaved(st)
      setLook({ logo_url: d.school.logo_url, color_primary: d.school.color_primary, color_secondary: d.school.color_secondary, color_tertiary: d.school.color_tertiary, header_background: d.school.header_background })
    })
    fetch(`/api/coach/requests?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => setRequests(d.requests ?? []))
  }, [q])
  useEffect(() => { load() }, [load])

  const post = async (url: string, method: string, body: unknown) => {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, ...(body as object) }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? 'Something went wrong' }); return null }
    return d
  }
  if (!s) return <p className="text-slate-500">{msg?.text ?? 'Loading…'}</p>

  const v = (k: string) => String(draft[k] ?? '')
  const changed = FIELDS.map(([k]) => k).filter(k => String(draft[k] ?? '') !== String(saved[k] ?? ''))
  const saveProgram = async () => {
    setBusy(true); setMsg(null)
    const d = await post('/api/coach/school', 'PATCH', { fields: Object.fromEntries(changed.map(k => [k, draft[k]])) })
    setBusy(false)
    if (d) { setSaved(draft); setMsg({ ok: true, text: `Saved to your ${team.toLowerCase()} page. It shows there within a few minutes.` }) }
  }
  const streamsChanged = streams.hudl !== streamsSaved.hudl || streams.nfhs !== streamsSaved.nfhs
  const saveStreams = async () => {
    setBusy(true); setMsg(null)
    const d = await post('/api/coach/school', 'PUT', { hudl: streams.hudl, nfhs: streams.nfhs })
    setBusy(false)
    if (d) {
      const st = { hudl: d.streams?.hudl ?? '', nfhs: d.streams?.nfhs ?? '' }
      setStreams(x => ({ ...x, ...st })); setStreamsSaved(st)
      setMsg({ ok: true, text: 'Streaming links saved. They show on your page within a few minutes.' })
    }
  }
  const lookChanged = ['logo_url', 'color_primary', 'color_secondary', 'color_tertiary', 'header_background'].filter(k => (look[k] ?? '') !== (s[k] ?? ''))
  const openLook = requests.find(r => r.kind === 'look' && r.status === 'open')
  const upload = async (f: File) => {
    const form = new FormData()
    form.set('school', String(schoolId)); form.set('program', program); form.set('kind', 'logo'); form.set('file', f)
    const r = await fetch('/api/coach/school/image', { method: 'POST', body: form })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) setMsg({ ok: false, text: d.error ?? 'Couldn’t upload' }); else setLook(l => ({ ...l, logo_url: d.url }))
  }
  const color = (k: string, l: string) => (
    <div>
      <span className={label}>{l}</span>
      <div className="flex items-center gap-2">
        <input type="color" value={String(look[k] || '#000000')} onChange={e => setLook(x => ({ ...x, [k]: e.target.value }))} className="h-8 w-10 border border-slate-300" />
        <input value={String(look[k] ?? '')} onChange={e => setLook(x => ({ ...x, [k]: e.target.value }))} placeholder="#0b1f3a" className={`${input} w-28`} />
      </div>
    </div>
  )

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-bold">School</h1>
        <PublicLink href={`/${side}/schools/${schoolId}`} className="text-sm text-blue-700 underline">See your public page</PublicLink>
      </div>
      {msg && <div className={`border px-3 py-2 text-sm ${msg.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{msg.text}</div>}

      <section className="space-y-3 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Your {team.toLowerCase()} page</h2>
        <p className="text-xs text-slate-500">Only your {team.toLowerCase()} page changes.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(([k, l, ph]) => (
            <label key={k} className="block"><span className={label}>{l}</span><input value={v(k)} onChange={e => setDraft(d => ({ ...d, [k]: e.target.value }))} placeholder={ph} className={input} /></label>
          ))}
        </div>
        <button onClick={saveProgram} disabled={busy || !changed.length} className="bg-black px-5 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
      </section>

      <section className="space-y-3 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Streaming links</h2>
        <p className="text-xs text-slate-500">Where fans watch your {team.toLowerCase()} matches{streams.season ? ` this season (${streams.season})` : ''}. Leave one blank if you don&apos;t use it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className={label}>Hudl</span><input value={streams.hudl} onChange={e => setStreams(x => ({ ...x, hudl: e.target.value }))} placeholder="https://fan.hudl.com/..." className={input} /></label>
          <label className="block"><span className={label}>NFHS Network</span><input value={streams.nfhs} onChange={e => setStreams(x => ({ ...x, nfhs: e.target.value }))} placeholder="https://www.nfhsnetwork.com/..." className={input} /></label>
        </div>
        <button onClick={saveStreams} disabled={busy || !streamsChanged} className="bg-black px-5 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
      </section>

      <section className="space-y-3 border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Logo and colors</h2>
        <p className="text-xs text-slate-500">Ask for a change here; Mat Whizzer checks that it looks right, then puts it live.</p>
        {openLook && <div className="border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">You asked for a change on {day(openLook.created_at)}. We&apos;ll look at it soon.</div>}
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center border border-slate-200" style={{ background: String(look.header_background || '#fff') }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {look.logo_url ? <img src={String(look.logo_url)} alt="" className="max-h-16 max-w-16 object-contain" /> : <span className="text-xs text-slate-400">No logo</span>}
          </div>
          <label className="cursor-pointer border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">
            Upload a new logo
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f) }} />
          </label>
          <span className="text-xs text-slate-500">PNG with a clear background works best. Up to 5 MB.</span>
        </div>
        <div className="flex flex-wrap gap-4">
          {color('color_primary', 'Main color')}{color('color_secondary', 'Second color')}{color('color_tertiary', 'Third color')}{color('header_background', 'Header background')}
        </div>
        <button disabled={!lookChanged.length} onClick={async () => {
          const d = await post('/api/coach/requests', 'POST', { kind: 'look', proposed: Object.fromEntries(lookChanged.map(k => [k, look[k]])) })
          if (d) { setMsg({ ok: true, text: 'Sent to Mat Whizzer. We’ll put it live once it looks right.' }); load() }
        }} className="bg-black px-5 py-2 text-sm font-semibold text-white disabled:opacity-40">Ask for this change</button>
      </section>

      <section className="border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Your program&apos;s history</h2>
        <p className="mb-3 text-xs text-slate-500">Look each one over on your public page. Confirm it&apos;s right, or tell us what&apos;s wrong and we&apos;ll fix it.</p>
        <div className="divide-y divide-slate-100">
          {HISTORY.map(({ kind, tab }) => {
            const last = requests.find(r => r.kind === kind)
            return (
              <div key={kind} className="py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <b className="w-44">{KIND_LABEL[kind]}</b>
                  <PublicLink href={`/${side}/schools/${schoolId}?tab=${tab}`} className="text-sm text-blue-700 underline">Look it over</PublicLink>
                  <span className="text-xs text-slate-500">
                    {!last ? 'Not checked yet' : last.action === 'confirm' ? `Confirmed ${day(last.created_at)}` : last.status === 'open' ? `You disputed it ${day(last.created_at)}; we're on it` : `Fixed ${day(last.resolved_at ?? last.created_at)}${last.admin_note ? `: ${last.admin_note}` : ''}`}
                  </span>
                  <span className="ml-auto flex gap-2">
                    <button onClick={async () => { if (await post('/api/coach/requests', 'POST', { kind, action: 'confirm' })) load() }} className="border border-green-600 px-3 py-1 text-sm text-green-700 hover:bg-green-50">It&apos;s right</button>
                    <button onClick={() => { setDispute(dispute === kind ? null : kind); setNote('') }} className="border border-red-500 px-3 py-1 text-sm text-red-600 hover:bg-red-50">Something&apos;s wrong</button>
                  </span>
                </div>
                {dispute === kind && (
                  <div className="mt-2 space-y-2">
                    <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} placeholder="What's wrong? Names, years, places, weights — as much as you know." className={input} />
                    <button disabled={note.trim().length < 10} onClick={async () => {
                      if (await post('/api/coach/requests', 'POST', { kind, action: 'dispute', note })) { setDispute(null); setNote(''); setMsg({ ok: true, text: 'Sent. We’ll fix it and let you know here.' }); load() }
                    }} className="bg-red-600 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Send to Mat Whizzer</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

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
    </div>
  )
}
