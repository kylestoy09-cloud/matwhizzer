'use client'
// Coach area → Downloads (Kyle 2026-12-11: "give them the ability to download their roster, schedule, results, or entire
// season with all of the information. let's export to csv or pdf"). Built in the browser from the coach APIs.
import { useState } from 'react'
import { downloadCsv, downloadPdf, type Table } from '@/lib/exportTables'
import { averages, clock, type SeasonBout, type SeasonDual, type WrestlerStats } from '@/lib/coachStatsCore'

type What = 'roster' | 'schedule' | 'results' | 'stats' | 'season'
const ITEMS: [What, string, string][] = [
  ['roster', 'Roster', 'Every wrestler with grade and weight'],
  ['schedule', 'Schedule', 'Every event this season'],
  ['results', 'Results', 'Every dual and every bout'],
  ['stats', 'Stats', 'Each wrestler’s record and scoring stats'],
  ['season', 'Entire season', 'All of the above in one file'],
]

export function CoachDownloads({ schoolId, program, schoolName }: { schoolId: number; program: 'M' | 'F'; schoolName: string }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const q = `school=${schoolId}&program=${program}`
  const get = (path: string) => fetch(`${path}?${q}`, { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.error) throw new Error(d.error); return d })

  const roster = async (): Promise<Table[]> => {
    const d = await get('/api/coach/roster')
    const rows = [...d.lines].sort((a: { weight: number | null }, b: { weight: number | null }) => (a.weight ?? 999) - (b.weight ?? 999))
    return [{ title: 'Roster', columns: ['Name', 'Grade', 'Weight', 'Status'], rows: rows.map((l: { name: string; grade: string | null; weight: number | null; waiting: boolean }) => [l.name, l.grade, l.weight, l.waiting ? 'Waiting for Mat Whizzer' : 'On the roster']) }]
  }
  const schedule = async (): Promise<Table[]> => {
    const d = await get('/api/coach/schedule')
    return [{ title: 'Schedule', columns: ['Date', 'Time', 'Event', 'Type'], rows: d.events.map((e: { date: string; dateEnd: string | null; time: string | null; label: string; kind: string }) => [e.dateEnd && e.dateEnd !== e.date ? `${e.date} – ${e.dateEnd}` : e.date, e.time, e.label, e.kind]) }]
  }
  const stats = () => get('/api/coach/stats') as Promise<{ season: string; duals: SeasonDual[]; bouts: SeasonBout[]; wrestlers: WrestlerStats[] }>
  const results = (s: Awaited<ReturnType<typeof stats>>): Table[] => [
    { title: 'Duals', columns: ['Date', 'Opponent', 'Result', 'Score', 'How', 'Edited later'], rows: s.duals.map(d => [d.date, d.opponent, d.result, d.us != null ? `${d.us}-${d.them}` : '', d.how, d.edited ? '*' : '']) },
    { title: 'Bouts', columns: ['Date', 'Opponent', 'Weight', 'Wrestler', 'Result', 'How', 'Score / time', 'Opponent wrestler', 'Team pts', 'Edited later'],
      rows: s.bouts.map(b => [b.date, b.opponent, b.weight, b.wrestler ?? 'Open', b.result, b.how, b.score, b.opp_wrestler ?? 'Open', `${b.team_points}-${b.opp_team_points}`, b.edited ? '*' : '']) },
  ]
  const statTable = (s: Awaited<ReturnType<typeof stats>>): Table[] => [{
    title: 'Wrestler stats', columns: ['Wrestler', 'Weight', 'W', 'L', 'Pins', 'TF', 'MD', 'Dec', 'For', 'Pinned', 'Bouts with stats', 'TD', 'TD allowed', 'AFTT', 'AFTTGU', 'Scored first', 'Won scoring first', 'Scored on first', 'Won scored on first', 'Avg first score', 'Esc', 'Rev', 'Back pts', 'ABP', 'Pen pts', 'Pts for', 'Pts against'],
    rows: s.wrestlers.map(w => {
      const a = averages(w), na = (v: number) => (w.logged ? v : 'n/a')
      return [w.name, w.weights.join(' / '), w.w, w.l, w.falls, w.tf, w.md, w.dec, w.forfeits, w.lost_by_fall, w.logged, na(w.td), na(w.td_against), clock(a.aftt), clock(a.afttgu), na(w.sf), na(w.sf_w), na(w.sof), na(w.sof_w), clock(a.afs), na(w.esc), na(w.rev), na(w.back_pts), a.abp ?? 'n/a', na(w.pen), na(w.pts_for), na(w.pts_against)]
    }),
  }]

  const run = async (what: What, as: 'csv' | 'pdf') => {
    setBusy(`${what}-${as}`); setErr(null)
    try {
      let tables: Table[] = [], season = ''
      if (what === 'roster') tables = await roster()
      else if (what === 'schedule') tables = await schedule()
      else {
        const s = await stats(); season = s.season
        tables = what === 'results' ? results(s) : what === 'stats' ? statTable(s) : [...(await roster()), ...(await schedule()), ...results(s), ...statTable(s)]
      }
      const label = ITEMS.find(i => i[0] === what)![1]
      const file = `${schoolName} ${program === 'F' ? 'Girls' : 'Boys'} ${label}`.replace(/[^\w -]+/g, '').replace(/\s+/g, ' ').trim()
      if (as === 'csv') downloadCsv(file, tables)
      else await downloadPdf(file, `${schoolName} ${program === 'F' ? 'Girls' : 'Boys'} Wrestling · ${label}`, `${season ? `${season} · ` : ''}From Mat Whizzer, ${new Date().toLocaleDateString('en-US')}`, tables)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(null) }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">Downloads</h1>
      {err && <p className="border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      <div className="divide-y divide-slate-200 border border-slate-200 bg-white">
        {ITEMS.map(([k, label, hint]) => (
          <div key={k} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="flex-1"><div className="font-semibold">{label}</div><div className="text-xs text-slate-500">{hint}</div></div>
            {(['csv', 'pdf'] as const).map(as => (
              <button key={as} disabled={!!busy} onClick={() => run(k, as)} className="border border-slate-900 px-3 py-1 text-sm font-semibold disabled:opacity-40">
                {busy === `${k}-${as}` ? '…' : as.toUpperCase()}</button>
            ))}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">CSV opens in Excel or Google Sheets. PDF is ready to print or send.</p>
    </div>
  )
}
