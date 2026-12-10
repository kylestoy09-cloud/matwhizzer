'use client'

// Every wrestler a search finds (Kyle 2026-11-29: "there is no way to even look through a clarks"; "should enter take
// you to a page to sort through any fuzzy matches with the grad year and school listed and you can sort by that to
// narrow down results?"). Enter in the header search, or its "See all", comes here. All matches load at once (up to
// 500), best match first (src/lib/wrestlerSearch.ts); sort by any column and narrow by school, active / graduated and
// class year.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { StdHeader } from '@/components/site/StdPage'
import { seasonText, type WrestlerHit, type WrestlerSearch } from '@/lib/wrestlerHit'

const PAGE = 50
const th = 'px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap cursor-pointer select-none hover:text-slate-900'
const td = 'px-3 py-1'
const sel = 'border border-slate-300 px-2 py-1 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-500'
type SortKey = 'match' | 'name' | 'school' | 'season' | 'class'

export function SearchResults({ gender }: { gender: 'M' | 'F' }) {
  const params = useSearchParams()
  const router = useRouter()
  const q = params.get('q') ?? ''
  const [text, setText] = useState(q)
  const [data, setData] = useState<WrestlerSearch | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'match', desc: false })
  const [school, setSchool] = useState('')
  const [status, setStatus] = useState<'' | 'active' | 'done'>('')
  const [cls, setCls] = useState('')
  const [page, setPage] = useState(0)
  const side = gender === 'F' ? 'girls' : 'boys'

  useEffect(() => { setText(q); setSchool(''); setStatus(''); setCls(''); setPage(0); setSort({ key: 'match', desc: false }) }, [q])
  useEffect(() => {
    if (q.trim().length < 2) { setData({ total: 0, rows: [] }); return }
    setData(null)
    fetch(`/api/search/wrestlers?q=${encodeURIComponent(q)}&gender=${gender}&limit=500`).then(r => r.json()).then(setData).catch(() => setData({ total: 0, rows: [] }))
  }, [q, gender])
  useEffect(() => { setPage(0) }, [school, status, cls, sort])

  const all = data?.rows ?? []
  const schools = useMemo(() => [...new Set(all.map(h => h.school).filter((x): x is string => !!x))].sort(), [all])
  const classes = useMemo(() => [...new Set(all.map(h => h.class_year).filter((x): x is number => x != null))].sort((a, b) => b - a), [all])
  const rows = useMemo(() => {
    const rank = new Map(all.map((h, i) => [h.id, i]))
    const v = (h: WrestlerHit): number | string => sort.key === 'match' ? rank.get(h.id)! : sort.key === 'name' ? `${h.last_name} ${h.first_name}`.toLowerCase()
      : sort.key === 'school' ? (h.school ?? '~').toLowerCase() : sort.key === 'season' ? (h.active ? 9999 : h.last_season ?? 0) : h.class_year ?? 0
    return all.filter(h => (!school || h.school === school) && (!status || (status === 'active') === h.active) && (!cls || String(h.class_year) === cls))
      .sort((a, b) => { const x = v(a), y = v(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return (sort.desc ? -c : c) || rank.get(a.id)! - rank.get(b.id)! })
  }, [all, school, status, cls, sort])
  const head = (k: SortKey, label: string, firstDesc = false) => (
    <th className={th} onClick={() => setSort(s => ({ key: k, desc: s.key === k ? !s.desc : firstDesc }))}>{label}{sort.key === k && k !== 'match' ? (sort.desc ? ' ↓' : ' ↑') : ''}</th>
  )
  const pages = Math.ceil(rows.length / PAGE)
  const filtered = !!(school || status || cls)

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <StdHeader title={`${gender === 'F' ? 'Girls' : 'Boys'} Wrestler Search`} summaryKey="h2h" hideSummary />
      <form onSubmit={e => { e.preventDefault(); router.push(`/${side}/search?q=${encodeURIComponent(text.trim())}`) }} className="flex gap-2 mt-4">
        <input value={text} onChange={e => setText(e.target.value)} placeholder="First and last name, or just a last name"
          className="flex-1 border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-500" />
        <button className="bg-slate-900 text-white px-4 py-1.5 text-sm">Search</button>
      </form>
      <p className="text-xs text-slate-500 mt-2">Nicknames count (Andy finds Andrew). Closest matches come first, then everyone else with the last name.</p>
      {!data && <p className="text-sm text-slate-400 mt-6">Searching…</p>}
      {data && q.trim().length >= 2 && (
        <>
          {all.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mt-5">
              <select className={sel} value={school} onChange={e => setSchool(e.target.value)}>
                <option value="">All schools</option>
                {schools.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className={sel} value={status} onChange={e => setStatus(e.target.value as typeof status)}>
                <option value="">Active and graduated</option>
                <option value="active">Active</option>
                <option value="done">Graduated / no longer wrestling</option>
              </select>
              {classes.length > 0 && (
                <select className={sel} value={cls} onChange={e => setCls(e.target.value)}>
                  <option value="">Any class</option>
                  {classes.map(c => <option key={c} value={c}>Class of {c}</option>)}
                </select>
              )}
              {sort.key !== 'match' && <button onClick={() => setSort({ key: 'match', desc: false })} className="text-sm text-slate-500 underline">Best match first</button>}
              {filtered && <button onClick={() => { setSchool(''); setStatus(''); setCls('') }} className="text-sm text-slate-500 underline">Clear</button>}
            </div>
          )}
          <p className="text-sm text-slate-700 mt-3">
            {data.total ? <><b>{filtered ? `${rows.length} of ${all.length}` : data.total}</b> wrestler{data.total === 1 ? '' : 's'} for “{q}”{data.total > all.length ? ` (the closest ${all.length} shown)` : ''}</> : <>No wrestlers found for “{q}”.</>}
          </p>
          {rows.length > 0 && (
            <table className="w-full text-sm mt-2 border-t border-slate-200">
              <thead>
                <tr className="border-b border-slate-200">
                  {head('name', 'Wrestler')}{head('school', 'School')}{head('season', 'Final season', true)}{head('class', 'Class', true)}
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * PAGE, page * PAGE + PAGE).map(h => (
                  <tr key={h.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className={td}><Link prefetch={false} href={`/wrestler/${h.id}`} className="font-medium text-slate-900 hover:underline">{h.name}</Link></td>
                    <td className={td}>{h.school_id ? <Link href={`/${side}/schools/${h.school_id}`} className="text-slate-700 hover:underline">{h.school}</Link> : <span className="text-slate-400">TBD</span>}</td>
                    <td className={td}>
                      {h.active ? <span className="font-semibold text-emerald-700">Active</span>
                        : h.last_season ? <span className="text-slate-600">{seasonText(h.last_season)}</span> : <span className="text-slate-400">—</span>}
                      {h.first_season && h.last_season && h.first_season !== h.last_season && <span className="text-xs text-slate-400"> (since {seasonText(h.first_season)})</span>}
                    </td>
                    <td className={`${td} text-slate-600`}>{h.class_year ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pages > 1 && (
            <div className="flex items-center gap-3 mt-3 text-sm">
              <button disabled={page === 0} onClick={() => setPage(p => p - 1)} className="border border-slate-300 px-3 py-1 disabled:opacity-40">← Previous</button>
              <span className="text-slate-500">Page {page + 1} of {pages}</span>
              <button disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)} className="border border-slate-300 px-3 py-1 disabled:opacity-40">Next →</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
