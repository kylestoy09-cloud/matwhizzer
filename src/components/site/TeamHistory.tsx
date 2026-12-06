// The Team Post Season History tab (Kyle 2026-11-16): the state champion, then the sectional champions, by year — years
// across the top and scrolling sideways, as Champions by Weight does on the individual History tabs. Data: src/lib/teamHistory.ts
import { SchoolTag } from '@/components/SchoolTag'
import { NjwhLink } from '@/components/site/NjwhLink'
import type { TeamHistoryGroup } from '@/lib/teamHistory'
import { Fragment } from 'react'
import { MoreTable, PickTabs } from '@/components/site/HistoryLists'

const th = 'px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap'

export function TeamHistoryTable({ group, credit }: { group: TeamHistoryGroup; credit?: boolean }) {
  const years = [...new Set(group.champs.map(c => c.year))].sort((a, b) => b - a)
  const champ = new Map(group.champs.map(c => [`${c.row}|${c.year}`, c]))
  const label = (y: number) => `${y - 1}-${String(y).slice(-2)}`
  if (!years.length) return <p className="text-sm text-slate-500">No champions on file yet.</p>
  return (
    <section className="mb-10">
      <h2 className="mb-0.5 text-base font-semibold text-slate-800">{group.key === 'girls' ? 'Team Champions' : `${group.label} Team Champions`}</h2>
      <p className="mb-3 text-xs font-medium text-slate-500">Goes back to {label(years[years.length - 1])}.</p>
      <div className="overflow-x-auto border border-black">
        <table className="text-[12px]">
          <thead><tr className="bg-slate-900 text-white">
            <th className={`${th} sticky left-0 bg-slate-900`}>Champion</th>
            {years.map(y => <th key={y} className={th}>{label(y)}</th>)}
          </tr></thead>
          <tbody>
            {group.rows.map((r, i) => (
              <tr key={r} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                <td className={`px-3 py-1 whitespace-nowrap sticky left-0 font-bold ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>{r}</td>
                {years.map(y => { const c = champ.get(`${r}|${y}`); return (
                  <td key={y} className="px-3 py-1 align-top whitespace-nowrap">
                    {c ? (c.school_id != null ? <SchoolTag id={c.school_id} name={c.school} /> : <span>{c.school}</span>) : <span className="text-slate-300">—</span>}
                  </td>) })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {credit && (() => {
        const ours = group.champs.filter(c => !c.njwh).map(c => c.year)
        if (!group.champs.some(c => c.njwh)) return null
        return <p className="mt-2 text-xs text-slate-500">Team champions {ours.length ? `before ${label(Math.min(...ours))} ` : ''}are from <NjwhLink />.</p>
      })()}
    </section>
  )
}

// titles by school (Kyle 2026-12-06: "put the school counts here as well. sectional and state titles need to be listed
// and sortable by section and state"): each school's State titles, its sectional titles in all and in each section, its
// first and latest; click a count's header to sort by it (State first)
// Its own buttons, not the group tab at the top (Kyle 2026-12-06: "we need to be able to compare all schools not just
// schools within groups"): All Groups, then each group.
export function TeamTitlesBySchool({ groups }: { groups: TeamHistoryGroup[] }) {
  const label = (y: number) => `${y - 1}-${String(y).slice(-2)}`
  const all: TeamHistoryGroup = { key: 'all', label: 'All Groups', rows: [...new Set(groups.flatMap(g => g.rows))], champs: groups.flatMap(g => g.champs) }
  const views = groups.length > 1 ? [all, ...groups] : groups
  return (
    <section className="mb-10">
      <h2 className="mb-0.5 text-base font-semibold text-slate-800">Titles by School</h2>
      <p className="mb-3 text-xs font-medium text-slate-500">Click State, Sectional or a section to sort by it.</p>
      <PickTabs tabs={views.map(g => ({ key: g.key, label: g.label, content: <TitlesBySchool group={g} label={label} /> }))} />
    </section>
  )
}

function TitlesBySchool({ group, label }: { group: TeamHistoryGroup; label: (y: number) => string }) {
  const sections = group.rows.filter(r => r !== 'State')
  const by = new Map<string, { id: number | null; name: string; years: number[]; n: Record<string, number> }>()
  for (const c of group.champs) {
    const k = c.school_id != null ? String(c.school_id) : `n:${c.school.toLowerCase()}`
    const cur = by.get(k) ?? { id: c.school_id, name: c.school, years: [], n: {} }
    cur.years.push(c.year); cur.n[c.row] = (cur.n[c.row] ?? 0) + 1
    if (c.year === Math.max(...cur.years)) cur.name = c.school   // the school's newest name
    by.set(k, cur)
  }
  const sect = (r: { n: Record<string, number> }) => sections.reduce((t, x) => t + (r.n[x] ?? 0), 0)
  const list = [...by.values()].sort((a, b) => (b.n.State ?? 0) - (a.n.State ?? 0) || sect(b) - sect(a) || a.name.localeCompare(b.name))
  if (!list.length) return null
  const idx = list.map((_, i) => i)
  const sortBy = (f: (r: (typeof list)[number]) => number) => [...idx].sort((x, y) => f(list[y]) - f(list[x]) || x - y)
  const sorts: Record<number, number[]> = { 2: idx, 3: sortBy(sect) }
  sections.forEach((x, k) => { sorts[4 + k] = sortBy(r => r.n[x] ?? 0) })
  const td = 'px-3 py-1 whitespace-nowrap'
  const cell = (v: number) => <td className={`${td} tabular-nums ${v ? '' : 'text-slate-300'}`}>{v || '—'}</td>
  return (
    <div>
      <MoreTable head={['#', 'School', 'State', 'Sectional', ...sections, 'First', 'Latest']} first={15} step={20} sorts={sorts}
        rows={list.map((r, i) => (
          <Fragment key={i}>
            <td className={`${td} font-semibold`}>{r.id != null ? <SchoolTag id={r.id} name={r.name} /> : r.name}</td>
            {cell(r.n.State ?? 0)}
            {cell(sect(r))}
            {sections.map(x => <Fragment key={x}>{cell(r.n[x] ?? 0)}</Fragment>)}
            <td className={`${td} tabular-nums text-slate-500`}>{label(Math.min(...r.years))}</td>
            <td className={`${td} tabular-nums text-slate-500`}>{label(Math.max(...r.years))}</td>
          </Fragment>
        ))} />
    </div>
  )
}
