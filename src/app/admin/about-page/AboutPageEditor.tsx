'use client'
// The Mat Whizzer tab's text, with a live preview (Markdown: # heading, **bold**, [link](https://…), - list)
import { useEffect, useRef, useState } from 'react'
import { marked } from 'marked'

export function AboutPageEditor() {
  const [body, setBody] = useState<string | null>(null)
  const [saved, setSaved] = useState('')
  const [meta, setMeta] = useState<{ by: string | null; at: string | null; missing?: boolean }>({ by: null, at: null })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  // Bold (Kyle 2026-12-07): wraps the selected words in ** ** — or takes the ** ** off if they're already bold
  function bold() {
    const t = box.current
    if (!t || body == null) return
    const a = t.selectionStart, b = t.selectionEnd
    if (a === b) return
    const before = body.slice(0, a), sel = body.slice(a, b), after = body.slice(b)
    let next: string, s0: number, s1: number
    if (sel.startsWith('**') && sel.endsWith('**') && sel.length > 4) { next = before + sel.slice(2, -2) + after; s0 = a; s1 = b - 4 }
    else if (before.endsWith('**') && after.startsWith('**')) { next = before.slice(0, -2) + sel + after.slice(2); s0 = a - 2; s1 = b - 2 }
    else { next = `${before}**${sel}**${after}`; s0 = a + 2; s1 = b + 2 }
    setBody(next)
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(s0, s1) })
  }
  useEffect(() => {
    fetch('/api/admin/about-page').then(r => r.json()).then(d => { setBody(d.body ?? ''); setSaved(d.body ?? ''); setMeta({ by: d.updated_by ?? null, at: d.updated_at ?? null, missing: d.missing }) })
  }, [])
  async function save() {
    setBusy(true); setMsg(null)
    const r = await fetch('/api/admin/about-page', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) return setMsg({ ok: false, text: d.error ?? 'Couldn’t save' })
    setSaved(body ?? ''); setMeta({ by: 'you', at: new Date().toISOString() }); setMsg({ ok: true, text: 'Saved — it’s live on the About page.' })
  }
  if (body == null) return <p className="text-sm text-slate-400">Loading…</p>
  const dirty = body !== saved
  return (
    <div className="space-y-3">
      {meta.missing && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Run docs/migrations/20261207_site_content.sql to save.</p>}
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy || !dirty} className="bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
        {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
        {msg && <span className={`text-xs ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</span>}
        {meta.at && !dirty && <span className="ml-auto text-xs text-slate-400">Last saved {new Date(meta.at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{meta.by ? ` by ${meta.by}` : ''}</span>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Write</p>
            <button onMouseDown={e => e.preventDefault()} onClick={bold} title="Bold the selected words (Ctrl/⌘ + B)" className="ml-auto border border-slate-300 bg-white px-2.5 py-0.5 text-sm font-bold text-slate-800 hover:bg-slate-50">B</button>
          </div>
          <textarea ref={box} value={body} onChange={e => setBody(e.target.value)} onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); bold() } }} rows={26} placeholder={'## Who we are\n\nMat Whizzer covers **NJSIAA wrestling** …\n\n- Rankings every week\n- [Contact us](mailto:…)'}
            className="w-full border border-slate-300 p-3 font-mono text-sm" />
          <p className="mt-1 text-[11px] text-slate-500">Select words and press <b>B</b> (or Ctrl/⌘+B) to make them bold · # Heading · ## Smaller heading · *italic* · [link text](https://…) · - list item · a blank line starts a new paragraph</p>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Preview</p>
          <div className="min-h-[200px] border border-slate-200 p-4">
            {body.trim() ? <div className="article-body text-sm leading-relaxed text-slate-800" dangerouslySetInnerHTML={{ __html: marked(body, { async: false }) as string }} /> : <p className="text-sm text-slate-400">Coming soon. (Nothing written yet — the tab shows this.)</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
