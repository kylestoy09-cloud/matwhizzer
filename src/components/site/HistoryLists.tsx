'use client'
// The long lists on a History tab (Kyle 2026-11-16): the first rows, then a button for the next batch; the
// multi-time champions under 4x / 3x / 2x tabs. Rows come rendered from the server.
import { useState, type ReactNode } from 'react'
import { SiteTabs } from '@/components/site/SiteTabs'

const th = 'px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap'

// sorts (Kyle 2026-12-06: "let me sort that by medal"): column index → the rows' order when that column is clicked (worked
// out on the server); the first one listed is the starting order. With sorts, the # column is numbered here and the rows
// come without it.
export function MoreTable({ head, rows, first = 10, step = 10, empty = 'None', sorts }: { head: string[]; rows: ReactNode[]; first?: number; step?: number; empty?: string; sorts?: Record<number, number[]> }) {
  const [shown, setShown] = useState(first)
  const [by, setBy] = useState<number | null>(sorts ? Number(Object.keys(sorts)[0]) : null)
  const order = sorts && by != null ? sorts[by] : null
  const list = order ? order.map((k, i) => <Numbered key={k} n={i + 1} odd={i % 2 === 1}>{rows[k]}</Numbered>) : rows
  const left = list.length - shown
  return (
    <div>
      <div className="overflow-x-auto border border-black">
        <table className="w-full text-[13px]">
          <thead><tr className="bg-slate-900 text-white">{head.map((h, i) => sorts?.[i]
            ? <th key={i} className={th}><button onClick={() => setBy(i)} className={`uppercase hover:underline ${by === i ? 'text-white' : 'text-white/70'}`}>{h}{by === i ? ' ▼' : ''}</button></th>
            : <th key={i} className={th}>{h}</th>)}</tr></thead>
          <tbody>{list.length ? list.slice(0, shown) : <tr><td className="px-3 py-1 text-slate-400" colSpan={head.length}>{empty}</td></tr>}</tbody>
        </table>
      </div>
      {left > 0 && (
        <button onClick={() => setShown(s => s + step)}
          className="mt-3 w-full py-2 text-sm font-medium text-slate-500 hover:text-slate-800 border border-slate-200 rounded-none hover:bg-slate-50 transition-colors">
          Show more ({Math.min(step, left)} more)
        </button>
      )}
    </div>
  )
}

// a sorted row: its rank in front, the stripe by its new place (sorted rows come as their cells, without the <tr>)
function Numbered({ n, odd, children }: { n: number; odd: boolean; children: ReactNode }) {
  return <tr className={odd ? 'bg-slate-50' : 'bg-white'}><td className="px-3 py-1 tabular-nums">{n}</td>{children}</tr>
}

export function MultiChampTabs({ groups }: { groups: { key: string; label: string; rows: ReactNode[] }[] }) {
  const [tab, setTab] = useState(groups[0]?.key ?? '')
  const g = groups.find(x => x.key === tab)
  return (
    <div>
      <SiteTabs level={2} active={tab} items={groups.map(x => ({ key: x.key, label: `${x.label} (${x.rows.length})`, onClick: () => setTab(x.key) }))} />
      <div className="mt-2"><MoreTable key={tab} head={['#', 'Wrestler', 'Years']} rows={g?.rows ?? []} /></div>
    </div>
  )
}

// buttons that switch between tables rendered on the server (Kyle 2026-12-06: Titles by School's All Groups / group buttons)
export function PickTabs({ tabs }: { tabs: { key: string; label: string; content: ReactNode }[] }) {
  const [tab, setTab] = useState(tabs[0]?.key ?? '')
  const t = tabs.find(x => x.key === tab) ?? tabs[0]
  return (
    <div>
      {tabs.length > 1 && <SiteTabs level={2} active={t?.key ?? ''} items={tabs.map(x => ({ key: x.key, label: x.label, onClick: () => setTab(x.key) }))} />}
      <div className="mt-2" key={t?.key}>{t?.content}</div>
    </div>
  )
}
