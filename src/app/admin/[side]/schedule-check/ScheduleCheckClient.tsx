'use client'
// Schedule Check (Kyle 2026-12-06): TrackWrestling's master dual list against our schedule. Paste the list (Track →
// Results, the dates you want) or upload the saved file; the check reports, nothing is changed. Fixes are made in the
// Schedule Import review (hold / push / pairings) or by a new Schedule Import round.
import Link from 'next/link'
import { useState } from 'react'
import type { ScheduleCheck, CheckRow } from '@/lib/scheduleCheck'

const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

export function ScheduleCheckClient({ gender, side }: { gender: 'M' | 'F'; side: string }) {
  const [text, setText] = useState('')
  const [res, setRes] = useState<ScheduleCheck | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function run(t = text) {
    setBusy(true); setErr(null); setRes(null)
    const d = await fetch('/api/admin/schedule-check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, text: t }) }).then(r => r.json()).catch(() => ({ error: 'The check failed — try again' }))
    setBusy(false)
    if (d.error) setErr(d.error); else setRes(d)
  }
  async function file(f: File | undefined) { if (!f) return; const t = await f.text(); setText(t); run(t) }

  const section = (title: string, hint: string, rows: CheckRow[], tone: string) => (
    <section className="border border-slate-200 bg-white">
      <div className={`flex items-baseline justify-between gap-3 border-b border-slate-200 px-4 py-2 ${tone}`}>
        <h2 className="text-sm font-bold text-slate-900">{title} <span className="font-normal text-slate-500">({rows.length})</span></h2>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      {rows.length ? (
        <table className="w-full text-[13px]">
          <tbody>{rows.map((r, i) => (
            <tr key={i} className={`border-t border-slate-100 ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>
              <td className="w-32 whitespace-nowrap px-4 py-1.5 text-xs text-slate-500">{day(r.date)}</td>
              <td className="px-3 py-1.5 text-slate-800">{r.away.name} <span className="text-slate-400">@</span> {r.home.name}</td>
              <td className="px-3 py-1.5 text-xs text-slate-500">{[r.ours, r.note].filter(Boolean).join(' · ')}</td>
              <td className="px-4 py-1.5 text-right text-xs">{r.card && <Link href={`/meets/${r.card}`} target="_blank" className="underline">card</Link>}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="px-4 py-2 text-xs text-emerald-700">None.</p>}
    </section>
  )

  return (
    <div className="space-y-4">
      <div className="space-y-2 border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm text-slate-700">Paste TrackWrestling’s dual list (Results, for the dates you want: each date, then “Away @ Home”), or upload the saved file (.rtf or .txt).</p>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={6} placeholder={'12/07/2026\nWaldwick / Midland Park, NJ @ Leonia/Palisades Park, NJ'} className="w-full border border-slate-300 bg-white p-2 font-mono text-xs" />
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => run()} disabled={busy || !text.trim()} className="bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? 'Checking…' : 'Check'}</button>
          <label className="cursor-pointer border border-slate-300 bg-white px-3 py-2 text-sm">Upload file<input type="file" accept=".rtf,.txt,text/plain" className="hidden" onChange={e => { file(e.target.files?.[0]); e.target.value = '' }} /></label>
          <Link href={`/admin/${side}/schedule-intake`} className="ml-auto text-xs underline text-slate-500">Schedule Import →</Link>
        </div>
        {err && <p className="text-xs text-red-600">{err}</p>}
      </div>

      {res && (
        <>
          <div className="grid grid-cols-2 gap-px border border-slate-200 bg-slate-200 text-center sm:grid-cols-4">
            {[['Track duals', res.track], ['On both', res.matched], ['Track only', res.trackOnly.length], ['Ours only', res.oursOnly.length]].map(([l, n]) => (
              <div key={l as string} className="bg-white px-3 py-2"><p className="text-xl font-bold tabular-nums text-slate-900">{n}</p><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{l}</p></div>
            ))}
          </div>
          <p className="text-xs text-slate-500">{day(res.from)} – {day(res.to)}. Nothing is changed here: fix in the Schedule Import review, or run a new Schedule Import round.</p>
          {res.unmatched.length > 0 && (
            <section className="border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <b>Names we couldn’t match ({res.unmatched.length}):</b> {res.unmatched.map(u => `${u.name}${u.count > 1 ? ` ×${u.count}` : ''}`).join('; ')} — their duals aren’t checked. Add the name as an alias (School Review) and check again.
            </section>
          )}
          {section('On Track’s list, not on our schedule', 'add in a Schedule Import round, or create it', res.trackOnly, 'bg-red-50')}
          {section('Same two schools, a different date', 'one side has the wrong date', res.otherDate, 'bg-amber-50')}
          {section('Home team differs', 'check who hosts', res.homeDiff, 'bg-amber-50')}
          {section('On ours but held', 'push it in the Schedule Import review if it’s real', res.notPushed, 'bg-amber-50')}
          {section('Inside our tri / quad, pairing not set', 'set the pairing in the review', res.inGroup, 'bg-amber-50')}
          {section('On our schedule, not on Track’s list', 'a dual here may be cancelled or moved — or past the end of the list', res.oursOnly, 'bg-slate-50')}
          {res.groupNotListed > 0 && <p className="text-xs text-slate-500">{res.groupNotListed} tri / quad / dual tournament pairings on our schedule weren’t compared: Track’s list is duals only.</p>}
          {res.track >= 250 && <p className="text-xs font-semibold text-amber-700">Track’s list may stop at 250 results — this one has {res.track}. Pull shorter date ranges so the last days aren’t cut off.</p>}
          {res.trackProblems.length > 0 && section('Track’s own slips', 'listed twice, or a school against itself — not counted', res.trackProblems, 'bg-slate-50')}
        </>
      )}
    </div>
  )
}
