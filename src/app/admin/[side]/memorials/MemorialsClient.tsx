'use client'
// Memorial tournaments (Kyle 2026-11-28): mark each one, write who it honors, add a photo. Kept for every season of the
// tournament. On the site the section shows only for a memorial with a write-up or photo.
import { useEffect, useMemo, useState } from 'react'

type Mem = { root_id: string; is_memorial: boolean; guessed: boolean; honoree: string | null; story: string | null; photo_url: string | null; sources: string | null }
type Row = { root_id: string; name: string; season: string; seasons: string[]; newest: string; memorial: Mem | null }

export function MemorialsClient({ gender }: { gender: 'M' | 'F' }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [show, setShow] = useState<'marked' | 'guess' | 'all'>('marked')
  const load = () => fetch(`/api/admin/memorials?gender=${gender}`).then(r => r.json()).then(d => (d.error ? setErr(d.error) : setRows(d.rows)))
  useEffect(() => { load() }, [gender]) // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => (rows ?? []).filter(r => show === 'all' || (show === 'guess' ? r.memorial?.guessed : r.memorial?.is_memorial)), [rows, show])
  if (err) return <p className="text-sm text-red-700">{err}</p>
  if (!rows) return <p className="text-sm text-slate-500">Loading…</p>
  const n = (f: (r: Row) => boolean) => rows.filter(f).length
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-1">
        {([['marked', `Memorials · ${n(r => !!r.memorial?.is_memorial)}`], ['guess', `My guesses to check · ${n(r => !!r.memorial?.guessed)}`], ['all', `All tournaments · ${rows.length}`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setShow(k)} className={`border px-2 py-1 text-xs ${show === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>
        ))}
        <span className="ml-auto text-xs text-slate-500">Shown on the tournament page only with a write-up or a photo.</span>
      </div>
      {list.map(r => <Card key={r.root_id} row={r} gender={gender} onSaved={load} />)}
    </div>
  )
}

function Card({ row, gender, onSaved }: { row: Row; gender: 'M' | 'F'; onSaved: () => void }) {
  const m = row.memorial
  const [honoree, setHonoree] = useState(m?.honoree ?? '')
  const [story, setStory] = useState(m?.story ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const dirty = honoree !== (m?.honoree ?? '') || story !== (m?.story ?? '')
  const save = async (extra: Record<string, unknown> = {}) => {
    setBusy(true); setMsg(null)
    try {
      const r = await fetch('/api/admin/memorials', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gender, root_id: row.root_id, honoree, story, ...extra }) })
      const d = await r.json()
      if (d.error) setMsg(d.error); else { setMsg('Saved'); onSaved() }
    } finally { setBusy(false) }
  }
  const upload = async (file: File) => {
    setBusy(true); setMsg(null)
    try {
      const f = new FormData(); f.set('gender', gender); f.set('root_id', row.root_id); f.set('file', file)
      const d = await (await fetch('/api/admin/memorials/photo', { method: 'POST', body: f })).json()
      if (d.error) setMsg(d.error); else { setMsg('Photo saved'); onSaved() }
    } finally { setBusy(false) }
  }
  const shows = !!m?.is_memorial && (!!m.story?.trim() || !!m.photo_url)
  return (
    <div className={`border bg-white p-3 ${m?.guessed ? 'border-amber-400' : 'border-slate-300'}`}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <a href={`/tournaments/${row.newest}`} target="_blank" rel="noreferrer" className="font-semibold text-slate-900 hover:underline">{row.name}</a>
        <span className="text-xs text-slate-400">{row.seasons.join(', ')}</span>
        <label className="ml-auto flex items-center gap-1 text-xs"><input type="checkbox" disabled={busy} checked={!!m?.is_memorial} onChange={e => save({ is_memorial: e.target.checked })} /> memorial</label>
        {m?.guessed && <><span className="text-[10px] text-amber-700">my guess</span><button disabled={busy} onClick={() => save({ is_memorial: m.is_memorial })} className="text-[10px] underline">ok</button></>}
      </div>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <div className="w-32 shrink-0 text-xs">
          {m?.photo_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={m.photo_url} alt="" className="h-40 w-32 border border-slate-200 object-cover" />
            : <div className="flex h-40 w-32 items-center justify-center border border-dashed border-slate-300 text-slate-400">no photo</div>}
          <label className={`mt-1 block cursor-pointer text-center text-sky-700 underline ${busy ? 'pointer-events-none opacity-50' : ''}`}>{m?.photo_url ? 'replace' : 'add a photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
          </label>
          {m?.photo_url && <button disabled={busy} onClick={() => save({ photo_url: '' })} className="block w-full text-center text-slate-400 underline">remove</button>}
        </div>
        <div className="flex-1 space-y-1">
          <input value={honoree} onChange={e => setHonoree(e.target.value)} placeholder="Who it honors (shown as “In memory of …”)" className="w-full border border-slate-300 px-2 py-1 text-sm" />
          <textarea value={story} onChange={e => setStory(e.target.value)} rows={4} placeholder="A little write-up" className="w-full border border-slate-300 px-2 py-1 text-sm" />
          {m?.sources && <p className="text-[10px] text-slate-400">Research: {m.sources}</p>}
          <div className="flex items-center gap-2 text-xs">
            <button disabled={busy || !dirty} onClick={() => save()} className="bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40">Save</button>
            <span className={shows ? 'text-emerald-700' : 'text-slate-400'}>{shows ? 'Shows on the tournament page' : 'Not shown (needs the mark and a write-up or photo)'}</span>
            {msg && <span className="text-slate-600">{msg}</span>}
          </div>
        </div>
      </div>
    </div>
  )
}
