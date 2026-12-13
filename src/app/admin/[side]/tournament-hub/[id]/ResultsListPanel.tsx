'use client'
// Results → Results list (Kyle 2026-12-13): a tournament with no bracket, whose results are listed by team. Paste the
// list here and it goes through the by-team importer (the same one as Tools → Import Hub: schools and wrestlers
// matched, each bout's round worked out with the guesses listed to review), pinned to this tournament so it can't land
// on another one by name. The CSV tab beside it is for a tournament with a bracket.
import { useState } from 'react'
import { RtfImportClient } from '@/app/admin/[side]/import-rtf/RtfImportClient'

export function ResultsListPanel({ gender, tid, name, date, registryId, onSaved }: { gender: 'M' | 'F'; tid: string; name: string; date: string | null; registryId: string; onSaved: () => void }) {
  const [text, setText] = useState('')
  const [run, setRun] = useState(0)          // each read mounts the importer fresh with the pasted list
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const read = async () => {
    if (!text.trim() || busy) return
    setBusy(true); setMsg(null)
    try {
      // the reader finds a tournament by its first line ("Name - 12/13/2026"). A list pasted without that line gets this
      // tournament's own name and date put on top
      const found = async (t: string) => { const d = await (await fetch('/api/admin/rtf/parse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t, year: new Date().getFullYear(), gender }) })).json().catch(() => ({})); return (d.tournaments ?? []) as { bout_count?: number }[] }
      let use = text, got = await found(use)
      if (!got.length && date) { use = `${name} - ${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}/${date.slice(0, 4)}\n${text}`; got = await found(use) }
      if (!got.length) { setMsg('No results could be read from that paste. It needs each school, then its weights and bouts, as the results page lists them.'); return }
      if (got.length > 1) { setMsg(`That paste holds ${got.length} tournaments. Paste one tournament's list at a time here.`); return }
      if (!got[0].bout_count) { setMsg('The list was found but no bouts could be read from it. This layout isn\'t one the reader knows yet.'); return }
      // the importer picks this up as it mounts, reads the list and pins it to this tournament
      sessionStorage.setItem('mw_pending_import', JSON.stringify({ type: 'tournament', text: use, gender, tournament_id: tid, tournament_name: name, registry_id: registryId }))
      setRun(n => n + 1)
    } finally { setBusy(false) }
  }
  if (run > 0) return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3 border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <span className="text-slate-700">Reading the pasted list for <b>{name}</b>. Review the schools, wrestlers and rounds below, then import.</span>
        <button onClick={() => { setRun(0); onSaved() }} className="ml-auto border border-slate-400 bg-white px-2 py-0.5 font-semibold">Done / paste another list</button>
      </div>
      <RtfImportClient key={run} />
    </div>
  )
  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">For a tournament with <b>no bracket</b>: paste its results as they are listed by team (each school, then each weight and bout). The list is read, its schools and wrestlers matched, and each bout&apos;s round worked out; anything it had to guess is listed to review before it is saved to this tournament.</p>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={14} spellCheck={false} placeholder="Paste the results list here…"
        className="w-full resize-y border border-black bg-white px-3 py-2 font-mono text-xs outline-none focus:ring-1 focus:ring-black" />
      {msg && <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{msg}</p>}
      <div className="flex items-center gap-3">
        <button onClick={read} disabled={!text.trim() || busy} className="bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Reading…' : 'Read the list'}</button>
        {text.trim() && <span className="text-xs text-slate-500">{text.split('\n').filter(l => l.trim()).length} lines</span>}
      </div>
    </div>
  )
}
