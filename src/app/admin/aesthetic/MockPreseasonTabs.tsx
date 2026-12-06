'use client'
// 7 Things · Preseason Rankings, the body (Kyle 2026-12-05): 7 main tabs, one per list, each with sub tabs —
//   Conferences / Counties / Districts: Overall + each weight; top 7; a row opens to last season's district champs,
//     region placers, State qualifiers and State podium, and the top 3 wrestlers   (/api/admin/group-rank)
//   Teams: State, the 4 sections, Groups 1–5; top 25                              (/api/admin/team-rank, week 1)
//   Individuals: State + the 4 sections, each P4P + each weight; top 25            (/api/admin/whiz-rank, week 1)
//   Classes: Fr / So / Jr / Sr × State / each section, each P4P + each weight; top 7; a freshman opens to his best result in 2026
//                                                                                  (/api/admin/class-rank)
//   Off-Season: P4P + each weight; top 7; a row opens to the best off-season finish (the Offseason Hub board)
// Live data: what's saved in each tool, else its starting order. No WRR shown (Kyle 2026-12-05). Mock only.
import { useEffect, useState } from 'react'
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'
import type { OffseasonBoardData } from '@/lib/offseasonPublic'

const RED = '#d4192a'
type Main = 'conference' | 'county' | 'district' | 'teams' | 'individuals' | 'classes' | 'offseason'
const MAINS: { key: Main; label: string }[] = [
  { key: 'conference', label: 'Conferences' }, { key: 'county', label: 'Counties' }, { key: 'district', label: 'Districts' },
  { key: 'teams', label: 'Teams' }, { key: 'individuals', label: 'Individuals' }, { key: 'classes', label: 'Classes' }, { key: 'offseason', label: 'Off-Season' },
]
const GRADES = ['Fr', 'So', 'Jr', 'Sr']
const GRADE_NAME: Record<string, string> = { Fr: 'Freshmen', So: 'Sophomores', Jr: 'Juniors', Sr: 'Seniors' }

type Line = { key: string; title: string; sub?: string; value?: string; detail?: React.ReactNode }
type Post = { district_champs: number; region_placers: number; state_qualifiers: number; state_podium: number }

const cache = new Map<string, unknown>()
async function get<T>(url: string): Promise<T> {
  if (!cache.has(url)) cache.set(url, await (await fetch(url)).json())
  return cache.get(url) as T
}

function Tabs({ items, active, onPick, small }: { items: { key: string; label: string }[]; active: string; onPick: (k: string) => void; small?: boolean }) {
  return (
    <div className="flex gap-1 overflow-x-auto pb-1">
      {items.map(t => (
        <button key={t.key} onClick={() => onPick(t.key)}
          className={`shrink-0 border ${small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'} font-semibold ${t.key === active ? 'border-[#0c1729] bg-[#0c1729] text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>{t.label}</button>
      ))}
    </div>
  )
}

export function MockPreseasonTabs({ gender, mobile, offseason, numberStyle }: { gender: 'M' | 'F'; mobile: boolean; offseason: OffseasonBoardData | null; numberStyle: React.CSSProperties }) {
  const weights = gender === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS
  const weightTabs = [{ key: '0', label: 'P4P' }, ...weights.map(w => ({ key: String(w), label: String(w) }))]
  const overallTabs = [{ key: '0', label: 'Overall' }, ...weights.map(w => ({ key: String(w), label: String(w) }))]
  const [main, setMain] = useState<Main>('conference')
  const [wt, setWt] = useState('0')
  const [list, setList] = useState('')          // Teams list / Individuals section / Classes grade
  const [scope, setScope] = useState('State')   // Classes: State or a section (Kyle 2026-12-06)
  const [meta, setMeta] = useState<{ week: number | null; teamLists: string[]; sections: string[] } | null>(null)
  // the loaded list, by what it's for (main tab, sub tabs, side); a list for anything else shows Loading
  const [result, setResult] = useState<{ key: string; lines?: Line[]; err?: string } | null>(null)
  const want = `${gender}|${main}|${wt}|${list}|${scope}`
  const [open, setOpen] = useState<string | null>(null)

  // week 1 (the preseason edition), the team lists and the Whiz Rank sections
  useEffect(() => {
    Promise.all([get<{ weeks?: { id: number; week_number: number }[]; sections?: string[]; error?: string }>(`/api/admin/whiz-rank?gender=${gender}`), get<{ lists?: string[] }>(`/api/admin/team-rank?gender=${gender}`)])
      .then(([w, t]) => setMeta({ week: w.weeks?.find(x => x.week_number === 1)?.id ?? null, teamLists: (t.lists ?? []).filter(l => !l.startsWith('Non-Public')), sections: w.sections ?? [] }))
      .catch(() => setResult({ key: 'meta', err: 'Could not load' }))
  }, [gender])

  const pickMain = (m: Main) => { setMain(m); setWt('0'); setOpen(null); setList(m === 'teams' ? 'State' : m === 'individuals' ? 'State' : m === 'classes' ? 'Fr' : '') }

  useEffect(() => {
    let live = true
    const done = (l: Line[]) => { if (live) setResult({ key: want, lines: l }) }
    const fail = (e: unknown) => { if (live) setResult({ key: want, err: e instanceof Error ? e.message : 'Could not load' }) }
    if (main === 'conference' || main === 'county' || main === 'district') {
      get<{ rows?: { name: string; avg: number; post: Post | null; top: { wrestler_id: string; name: string; school: string; wrr: number; weight: string | null }[] }[]; error?: string }>(`/api/admin/group-rank?gender=${gender}&kind=${main}&weight=${wt}`)
        .then(d => { if (d.error) throw new Error(d.error); done((d.rows ?? []).slice(0, 7).map(r => ({
          key: r.name, title: r.name,
          detail: <div className="space-y-2">
            {r.post && <div className="grid grid-cols-4 gap-1 text-center">{([['District champs', r.post.district_champs], ['Region placers', r.post.region_placers], ['State qualifiers', r.post.state_qualifiers], ['State podium', r.post.state_podium]] as const).map(([l, n]) => <div key={l} className="bg-slate-50 py-1"><p className="text-lg font-black tabular-nums text-slate-900">{n}</p><p className="text-[10px] uppercase tracking-wide text-slate-500">{l}</p></div>)}</div>}
            <ol className="text-sm">{r.top.slice(0, 3).map((w, i) => <li key={w.wrestler_id} className="flex gap-2"><span className="w-4 text-slate-400">{i + 1}.</span><span className="font-semibold text-slate-800">{w.name}</span><span className="text-slate-500">{w.school}{wt === '0' && w.weight ? ` · ${w.weight}` : ''}</span></li>)}</ol>
          </div>,
        }))) }).catch(fail)
    } else if (main === 'teams') {
      if (!meta?.week || !list) return
      get<{ rows?: { school_id: number; school: string; team_wrr: number }[]; error?: string }>(`/api/admin/team-rank?gender=${gender}&week=${meta.week}&list=${encodeURIComponent(list)}`)
        .then(d => { if (d.error) throw new Error(d.error); done((d.rows ?? []).slice(0, 25).map(r => ({ key: String(r.school_id), title: r.school }))) }).catch(fail)
    } else if (main === 'individuals') {
      if (!meta?.week || !list) return
      get<{ rows?: { wrestler_id: string; name: string; school: string | null; whiz: number | null; wrr: number; grade: string | null }[]; error?: string }>(`/api/admin/whiz-rank?gender=${gender}&week=${meta.week}&weight=${wt}&section=${encodeURIComponent(list)}`)
        .then(d => { if (d.error) throw new Error(d.error); done((d.rows ?? []).filter(r => r.whiz != null).map(r => ({ key: r.wrestler_id, title: r.name, sub: [r.school, r.grade].filter(Boolean).join(' · ') }))) }).catch(fail)
    } else if (main === 'classes') {
      if (!list) return
      get<{ rows?: { wrestler_id: string; name: string; school: string | null; weight: string | null; rank: number | null; best_2026?: string | null }[]; error?: string }>(`/api/admin/class-rank?gender=${gender}&grade=${list}&scope=${encodeURIComponent(scope)}&weight=${wt}`)
        .then(d => { if (d.error) throw new Error(d.error); done((d.rows ?? []).filter(r => r.rank != null).map(r => ({ key: r.wrestler_id, title: r.name, sub: [r.school, wt === '0' ? r.weight : null].filter(Boolean).join(' · '),
          detail: list === 'Fr' ? <p className="text-sm text-slate-700"><span className="font-semibold">Best result in 2026:</span> {r.best_2026 ?? 'none in 2026'}</p> : undefined }))) }).catch(fail)
    } else {
      const ids = offseason?.lists[wt === '0' ? 'overall' : wt] ?? []
      const by = new Map((offseason?.entries ?? []).map(e => [e.wrestler_id, e]))
      Promise.resolve().then(() => done(ids.slice(0, 7).map(id => by.get(id)).filter(e => !!e).map(e => ({ key: e!.wrestler_id, title: e!.name, sub: [e!.school, wt === '0' ? e!.weight : null].filter(Boolean).join(' · '),
        detail: <p className="text-sm text-slate-700"><span className="font-semibold">Best off-season finish:</span> {e!.best_result ?? 'none on file'}</p> }))))
    }
    return () => { live = false }
  }, [main, wt, list, scope, gender, meta, offseason, want])

  const lines = result?.key === want ? result.lines ?? null : null
  return (
    <div>
      <div className={`space-y-1.5 border-b border-slate-200 ${mobile ? 'px-3 py-3' : 'px-6 py-4'}`}>
        <Tabs items={MAINS} active={main} onPick={k => pickMain(k as Main)} />
        {main === 'teams' && <Tabs small items={(meta?.teamLists ?? []).map(l => ({ key: l, label: l }))} active={list} onPick={k => { setList(k); setOpen(null) }} />}
        {main === 'individuals' && <Tabs small items={(meta?.sections ?? []).map(l => ({ key: l, label: l }))} active={list} onPick={k => { setList(k); setOpen(null) }} />}
        {main === 'classes' && <Tabs small items={GRADES.map(g => ({ key: g, label: GRADE_NAME[g] }))} active={list} onPick={k => { setList(k); setOpen(null) }} />}
        {main === 'classes' && <Tabs small items={(meta?.sections ?? []).map(l => ({ key: l, label: l }))} active={scope} onPick={k => { setScope(k); setOpen(null) }} />}
        {main !== 'teams' && <Tabs small items={main === 'conference' || main === 'county' || main === 'district' ? overallTabs : weightTabs} active={wt} onPick={k => { setWt(k); setOpen(null) }} />}
      </div>
      {result?.key === want && result.err ? <p className="px-6 py-6 text-sm text-red-600">{result.err}</p> : result?.key === 'meta' && result.err ? <p className="px-6 py-6 text-sm text-red-600">{result.err}</p> : !lines ? <p className="px-6 py-6 text-sm text-slate-400">Loading…</p> : !lines.length ? <p className="px-6 py-6 text-sm text-slate-400">Nothing on this list yet.</p> : (
        <ol className="divide-y divide-slate-100">
          {lines.map((l, i) => {
            const isOpen = open === l.key
            return (
              <li key={l.key} className={`flex ${mobile ? 'gap-3 px-4 py-3' : 'gap-4 px-6 py-3'}`}>
                <span style={{ background: RED, ...numberStyle }} className={`mt-0.5 flex ${mobile ? 'h-7 w-7 text-sm' : 'h-8 w-8 text-base'} shrink-0 items-center justify-center text-white`}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={`${mobile ? 'text-sm' : 'text-base'} font-bold leading-snug text-slate-900`}>{l.title}</p>
                    {l.value && <span className="shrink-0 text-[11px] font-semibold text-slate-500 tabular-nums">{l.value}</span>}
                  </div>
                  {l.sub && <p className="text-xs text-slate-500">{l.sub}</p>}
                  {l.detail && <>
                    {isOpen && <div className="mt-2 border-l-2 pl-3" style={{ borderColor: RED }}>{l.detail}</div>}
                    <button onClick={() => setOpen(isOpen ? null : l.key)} className="mt-1 text-xs font-semibold" style={{ color: RED }}>{isOpen ? '▲ Less' : '▼ More'}</button>
                  </>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
