// The Tournament Hub's 5 tabs (Kyle 2026-11-26): In-season tournaments · Team postseason · District · Region · State,
// each with a History switch where past seasons exist (docs/plans/tournament_hub_5_tabs.md)
import Link from 'next/link'

export const HUB_TABS = [
  { id: 'inseason', label: 'In-season tournaments', history: true },
  // girls only (boys have no jamborees): the season's jamborees, each opening on its results import (Kyle 2026-12-13)
  { id: 'jamborees', label: 'Jamborees', history: false },
  { id: 'team', label: 'Team postseason', history: false },
  { id: 'district', label: 'District', history: true },
  { id: 'region', label: 'Region', history: true },
  { id: 'state', label: 'State', history: true },
  // memorial write-ups: review, edit, Go live (Kyle 2026-12-03)
  { id: 'memorials', label: 'Memorials', history: false },
  // the rating scale in full (Kyle 2026-12-14): the field count → point value cutoffs, every tournament against them,
  // and the points each place earns
  { id: 'rating', label: 'Rating scale', history: false },
] as const
export type HubTab = (typeof HUB_TABS)[number]['id']

export function HubTabs({ side, tab, history }: { side: string; tab: HubTab; history: boolean }) {
  const href = (t: string, h: boolean) => `/admin/${side}/tournament-hub?tab=${t}${h ? '&history=1' : ''}`
  const cur = HUB_TABS.find(t => t.id === tab)!
  return (
    <div className="px-4 pt-4 flex items-end justify-between gap-4">
      <div className="flex gap-1 border-b border-slate-200">
        {HUB_TABS.filter(t => t.id !== 'jamborees' || side === 'girls').map(t => (
          <Link key={t.id} href={href(t.id, false)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${t.id === tab ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t.label}</Link>
        ))}
      </div>
      <div className="flex items-center gap-3">
      {cur.history && (
        <div className="flex border border-slate-300 text-xs font-semibold">
          <Link href={href(tab, false)} className={`px-3 py-1 ${!history ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>This season</Link>
          <Link href={href(tab, true)} className={`px-3 py-1 ${history ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>History</Link>
        </div>
      )}
      </div>
    </div>
  )
}

// steps inside a tab (Kyle 2026-12-03): Set up · Seed · Results — in-season, team postseason, district, region, state
export const STEPS: Record<string, { id: string; label: string }[]> = {
  inseason: [{ id: 'setup', label: 'Set up' }, { id: 'seed', label: 'Seed' }, { id: 'results', label: 'Results' }],
  team: [{ id: 'setup', label: 'Set up' }, { id: 'seed', label: 'Seed' }, { id: 'results', label: 'Results' }],
  district: [{ id: 'setup', label: 'Set up' }, { id: 'seed', label: 'Seed' }, { id: 'results', label: 'Results' }],
  region: [{ id: 'setup', label: 'Set up' }, { id: 'seed', label: 'Seed' }, { id: 'results', label: 'Results' }],
  state: [{ id: 'setup', label: 'Set up' }, { id: 'seed', label: 'Seed' }, { id: 'results', label: 'Results' }],
}
export function StepTabs({ side, tab, step }: { side: string; tab: string; step: string }) {
  const steps = STEPS[tab]
  if (!steps) return null
  return (
    <div className="px-4 pt-3 flex gap-1">
      {steps.map(s => (
        <Link key={s.id} href={`/admin/${side}/tournament-hub?tab=${tab}&step=${s.id}`}
          className={`px-3 py-1 text-xs font-semibold border ${s.id === step ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-600'}`}>{s.label}</Link>
      ))}
    </div>
  )
}
