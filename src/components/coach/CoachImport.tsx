'use client'
// Coach area → Import (Kyle 2026-12-11: "an import menu where they can upload old match history if they want to give us
// access to more past year's data"). Files go straight to storage on a signed link; Mat Whizzer reviews and adds them.
import { useCallback, useEffect, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { useIsDemo } from './CoachContext'

type Upload = { id: number; file_name: string; size_bytes: number | null; seasons: string | null; note: string | null; status: 'new' | 'imported' | 'declined'; admin_note: string | null; created_at: string }
const input = 'w-full border border-slate-300 bg-white px-2 py-1.5 text-sm'
const mb = (n: number | null) => (n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const STATUS: Record<Upload['status'], string> = { new: 'Waiting for Mat Whizzer', imported: 'Added to Mat Whizzer', declined: 'Not added' }

export function CoachImport({ schoolId, program }: { schoolId: number; program: 'M' | 'F' }) {
  const demo = useIsDemo()
  const [files, setFiles] = useState<File[]>([])
  const [seasons, setSeasons] = useState(''); const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [uploads, setUploads] = useState<Upload[]>([])
  const load = useCallback(() => fetch(`/api/coach/uploads?school=${schoolId}&program=${program}`, { cache: 'no-store' }).then(r => r.json()).then(d => setUploads(d.uploads ?? [])), [schoolId, program])
  useEffect(() => { load() }, [load])
  const post = async (body: object) => {
    const r = await fetch('/api/coach/uploads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, ...body }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error ?? 'Something went wrong')
    return d
  }
  const send = async () => {
    setMsg(null)
    const done: { path: string; name: string; size: number }[] = []
    try {
      const sb = createSupabaseBrowser()
      for (const [i, f] of files.entries()) {
        setBusy(`Uploading ${i + 1} of ${files.length}: ${f.name}`)
        const { path, token } = await post({ action: 'start', name: f.name, size: f.size })
        // the demo sends nothing anywhere
        const { error } = demo ? { error: null } : await sb.storage.from('school-uploads').uploadToSignedUrl(path, token, f, { contentType: f.type || 'application/octet-stream' })
        if (error) throw new Error(`${f.name}: ${error.message}`)
        done.push({ path, name: f.name, size: f.size })
      }
      await post({ action: 'done', files: done, seasons, note })
      setFiles([]); setSeasons(''); setNote('')
      setMsg({ ok: true, text: 'Sent. Thank you! We’ll look it over and add it to your history.' })
      load()
    } catch (e) {
      // what made it up still gets saved, so nothing is lost
      if (done.length) await post({ action: 'done', files: done, seasons, note }).catch(() => {})
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
      load()
    } finally { setBusy(null) }
  }
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-xl font-bold">Import</h1>
      <section className="space-y-3 border border-slate-200 bg-white p-4 text-sm">
        {/* Kyle 2026-12-11 */}
        <p>Do you want us to add results from past seasons? Export them from your TrackWrestling account and import here. Have something older than Track? Send that along, too. We&apos;ll go through everything and get it all in the system.</p>
        {/* a real button to click (Kyle 2026-12-11), over the browser's file picker */}
        <label className="inline-flex cursor-pointer items-center gap-2 bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">
          <span aria-hidden>📁</span>{files.length ? 'Choose different files' : 'Choose files'}
          <input type="file" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))} accept=".csv,.xls,.xlsx,.pdf,.txt,.doc,.docx,.jpg,.jpeg,.png,.heic,.zip" className="sr-only" />
        </label>
        {!files.length && <span className="ml-3 text-xs text-slate-500">Spreadsheets, PDFs, Word files, photos or a zip, up to 50 MB each</span>}
        <BigFile schoolId={schoolId} program={program} demo={demo} tooBig={files.find(f => f.size > 50 * 1024 * 1024) ?? null} />
        {files.length > 0 && <ul className="text-xs text-slate-600">{files.map(f => <li key={f.name}>{f.name} · {mb(f.size)}{f.size > 50 * 1024 * 1024 ? <b className="text-red-600"> too big (50 MB at most)</b> : null}</li>)}</ul>}
        <input value={seasons} onChange={e => setSeasons(e.target.value)} placeholder="Which seasons does it cover?" className={input} />
        <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} placeholder="Anything we should know (optional)" className={input} />
        <button disabled={!files.length || !!busy || files.some(f => f.size > 50 * 1024 * 1024)} onClick={send} className="bg-black px-4 py-1.5 font-semibold text-white disabled:opacity-40">Send to Mat Whizzer</button>
        {busy && <p className="text-xs text-slate-500">{busy}…</p>}
        {msg && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-700'}`}>{msg.text}</p>}
      </section>
      <section>
        <h2 className="mb-2 font-semibold">What you&apos;ve sent</h2>
        {uploads.length === 0 ? <p className="text-sm text-slate-400">Nothing yet.</p> : (
          <table className="w-full border border-slate-200 bg-white text-sm">
            <tbody className="divide-y divide-slate-100">
              {uploads.map(u => (
                <tr key={u.id}>
                  <td className="px-3 py-1">{u.file_name}<div className="text-xs text-slate-500">{[u.seasons, mb(u.size_bytes), new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })].filter(Boolean).join(' · ')}</div></td>
                  <td className={`px-3 py-1 text-xs ${u.status === 'imported' ? 'text-green-700' : u.status === 'declined' ? 'text-slate-500' : 'text-amber-700'}`}>{STATUS[u.status]}{u.admin_note ? <div className="text-slate-500">{u.admin_note}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

/** a file over 50 MB (Kyle 2026-12-11): ask Mat Whizzer to reach out and work out another way to get it */
function BigFile({ schoolId, program, demo, tooBig }: { schoolId: number; program: 'M' | 'F'; demo: boolean; tooBig: File | null }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ask = async () => {
    setBusy(true); setErr(null)
    if (!demo) {
      const r = await fetch('/api/coach/uploads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school: schoolId, program, action: 'big', name: tooBig?.name, size: tooBig?.size, note }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setBusy(false); return setErr(d.error ?? 'Something went wrong') }
    }
    setBusy(false); setDone(true)
  }
  if (done) return <p className="text-sm text-green-700">Got it. We&apos;ll reach out to you to work out another way to get it to us.</p>
  if (!open) return <p className="text-xs text-slate-600">{tooBig ? <b className="text-red-600">{tooBig.name} is over 50 MB. </b> : 'Have a file bigger than 50 MB? '}<button onClick={() => setOpen(true)} className="font-semibold text-blue-700 underline">Have us reach out</button> and we&apos;ll figure out another way.</p>
  return (
    <div className="space-y-2 border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs text-slate-600">We&apos;ll email you to work out another way to send it{tooBig ? <> (<b>{tooBig.name}</b>)</> : null}.</p>
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="What is it, and how big? (optional)" className="w-full border border-slate-300 bg-white px-2 py-1.5 text-sm" />
      <div className="flex items-center gap-2">
        <button disabled={busy} onClick={ask} className="bg-black px-3 py-1 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Sending…' : 'Have us reach out'}</button>
        <button onClick={() => setOpen(false)} className="text-sm text-slate-500 underline">Cancel</button>
        {err && <span className="text-sm text-red-700">{err}</span>}
      </div>
    </div>
  )
}
