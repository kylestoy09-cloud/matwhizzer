'use client'
// Parent-scored duals: the monitor (Kyle 2026-12-14: "I need a way to monitor parent scored matches and they need to be
// verified against the match result that comes in - any disputes need to be resolved"). Every dual a parent scored and
// where it stands, and the differences found when the official result came in. The result that came in is already on
// the site; each difference is settled here: keep it, or put the parent's version back. src/lib/parentDualCheck.ts
import { useCallback, useEffect, useState } from 'react'

type Dual = { card: string; gender: 'M' | 'F'; date: string; away: string; home: string; away_score: number; home_score: number; by: string | null; state: 'scoring' | 'waiting' | 'unchecked' | 'match' | 'differs' | 'settled'; open: number; differences: number; checked_at: string | null; checked_source: string | null; dual_meet_id: string | null }
type Diff = { id: number; gender: 'M' | 'F'; dual: string; meet_date: string; what: string; live_value: string | null; import_value: string | null; source: string | null; posted: boolean; card_id: string }
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const STATE: Record<Dual['state'], { label: string; cls: string }> = {
  scoring: { label: 'Being scored', cls: 'bg-slate-100 text-slate-700' },
  waiting: { label: 'Sent in: approve it above', cls: 'bg-amber-100 text-amber-800' },
  unchecked: { label: 'Approved · no official result yet', cls: 'bg-slate-100 text-slate-700' },
  match: { label: 'Checked · matches', cls: 'bg-green-100 text-green-800' },
  differs: { label: 'Checked · differences open', cls: 'bg-red-100 text-red-800' },
  settled: { label: 'Checked · differences settled', cls: 'bg-green-100 text-green-800' },
}

// On the Dual Result Import since 2026-12-14, this side only; the day's duals first, every other day below them.
export function ParentDualMonitor({ gender, date }: { gender: 'M' | 'F'; date: string | null }) {
  const [duals, setDuals] = useState<Dual[] | null>(null)
  const [diffs, setDiffs] = useState<Diff[]>([])
  const [needs, setNeeds] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => { fetch('/api/admin/parent-dual-checks', { cache: 'no-store' }).then(r => r.json()).then(d => { setDuals(((d.duals ?? []) as Dual[]).filter(x => x.gender === gender).sort((a, b) => Number(b.date === date) - Number(a.date === date) || b.date.localeCompare(a.date))); setDiffs(((d.differences ?? []) as Diff[]).filter(x => x.gender === gender)); setNeeds(!!d.needsMigration) }) }, [gender, date])
  useEffect(() => { load() }, [load])
  const post = async (key: string, body: unknown) => {
    setBusy(key); setMsg(null)
    const r = await fetch('/api/admin/parent-dual-checks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    setBusy(null)
    if (!r.ok) setMsg(d.error ?? 'Couldn’t do that')
    else if (d.checked === false) setMsg(d.why ?? 'Nothing to check it against yet')
    else if (d.checked) setMsg(d.result === 'match' ? 'Checked: it matches the official result.' : `Checked: ${d.differences} difference${d.differences === 1 ? '' : 's'} (${d.posted} posted from the official result).`)
    load()
  }
  const td = 'px-3 py-1'
  return (
    <section>
      <h2 className="font-bold text-slate-900">Parent-scored duals: monitor {diffs.length ? `(${diffs.length} to settle)` : ''}</h2>
      <p className="text-sm text-slate-500">Every dual a parent scored. When the official result comes in (by email or the Dual Result Import) the two are compared bout by bout. Where they differ, the official result goes on the site at once and the difference is listed here to settle.</p>
      {needs && <p className="mt-1 text-sm text-amber-700">Run docs/migrations/20261214_parent_dual_checks.sql first.</p>}
      {msg && <p className="mt-1 text-sm text-slate-700">{msg}</p>}
      {diffs.length > 0 && (
        <div className="mt-3 border border-red-200 bg-white">
          <div className="border-b border-red-200 bg-red-50 px-3 py-1 text-sm font-semibold text-red-900">Differences to settle</div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {diffs.map(x => (
                <tr key={x.id} className="align-top">
                  <td className={`${td} whitespace-nowrap text-slate-500`}>{day(x.meet_date)}</td>
                  <td className={td}><b>{x.dual}</b><div className="text-xs text-slate-500">{x.what}</div></td>
                  <td className={td}><div className="text-xs uppercase text-slate-400">Parent</div>{x.live_value}</td>
                  <td className={td}><div className="text-xs uppercase text-slate-400">{x.source === 'email' ? 'Email result' : 'Imported result'}{x.posted ? ' · on the site' : ' · not posted'}</div>{x.import_value}</td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    <button disabled={!!busy} onClick={() => post(`s${x.id}`, { id: x.id, keep: 'source' })} className="border border-slate-900 bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white disabled:opacity-40">{x.posted ? 'Keep the official result' : 'Use the official result'}</button>
                    <button disabled={!!busy} onClick={() => post(`p${x.id}`, { id: x.id, keep: 'parent' })} className="ml-1.5 border border-slate-300 px-2 py-0.5 text-xs disabled:opacity-40">{x.posted ? 'Parent was right: put it back' : 'Keep the parent’s'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {duals && !duals.length && <p className="mt-2 text-sm text-slate-400">No parent has scored a dual yet.</p>}
      {!!duals?.length && (
        <table className="mt-3 w-full border border-slate-200 bg-white text-sm">
          <tbody className="divide-y divide-slate-100">
            {duals.map(d => (
              <tr key={d.card}>
                <td className={`${td} whitespace-nowrap ${d.date === date ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{d.date === date ? 'This day' : day(d.date)}</td>
                <td className={td}><b>{d.away} {d.away_score} – {d.home_score} {d.home}</b> <span className="text-xs text-slate-500">by {d.by ?? 'a parent'}</span></td>
                <td className={td}><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATE[d.state].cls}`}>{STATE[d.state].label}</span>{d.checked_source && <span className="ml-1.5 text-xs text-slate-500">vs {d.checked_source === 'email' ? 'the email' : 'the import'}</span>}</td>
                <td className={`${td} whitespace-nowrap text-right text-xs`}>
                  {d.state !== 'scoring' && d.state !== 'waiting' && <button disabled={!!busy} onClick={() => post(`r${d.card}`, { action: 'recheck', card: d.card })} className="border border-slate-300 px-2 py-0.5 disabled:opacity-40">{busy === `r${d.card}` ? 'Checking…' : 'Check against emails'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
