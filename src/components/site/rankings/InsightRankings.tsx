'use client'
// Insight → Rankings (Kyle 2026-12-06): a Preseason tab (the 7 categories of the 7 Things preseason edition) and a
// Season tab (the weekly rankings: Team by State / section; Individual by State, section, region, district; any
// published week). src/components/site/rankings/RankingLists.tsx
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { SiteTabs } from '@/components/site/SiteTabs'
import { useSiteLook } from '@/components/site/SiteLookProvider'
import { fontStack } from '@/lib/siteLook'
import { PreseasonLists, SeasonLists, type SeasonPick } from './RankingLists'

// The wrestler drop-down is on every ranking list (live 2026-12-13, Kyle: "that should always be a feature on the rankings").
// preview.card: kept for the mock's callers; no longer needed
export function InsightRankings({ gender, preview }: { gender: 'M' | 'F'; preview?: { card?: boolean } }) {
  return <Suspense fallback={<Rankings gender={gender} pick={null} card={preview?.card ?? true} />}><FromLink gender={gender} card={preview?.card ?? true} /></Suspense>
}

// a link straight to one list (Kyle 2026-12-09: a profile's News — "16th in the South's 157 rankings" links to the whole
// South list): ?tab=season&week=<id>&level=Section&list=South&wt=157; a school's team line: &kind=team&list=South
function FromLink({ gender, card }: { gender: 'M' | 'F'; card?: boolean }) {
  const q = useSearchParams()
  const level = q.get('level')
  const pick: SeasonPick | null = q.get('tab') === 'season'
    ? { week: Number(q.get('week')) || null, level: level === 'Section' || level === 'Region' || level === 'District' ? level : 'State', list: q.get('list') ?? 'State', wt: Number(q.get('wt')) || 0, kind: q.get('kind') === 'team' ? 'team' : 'individual' }
    : null
  return <Rankings key={q.toString()} gender={gender} pick={pick} card={card} />
}

function Rankings({ gender, pick, card }: { gender: 'M' | 'F'; pick: SeasonPick | null; card?: boolean }) {
  const [tab, setTab] = useState<'preseason' | 'season'>(pick ? 'season' : 'preseason')
  const look = useSiteLook()
  const numberStyle = { fontFamily: fontStack(look.font) ?? "'Stardos Stencil', serif" }
  return (
    <div className="space-y-4">
      <SiteTabs level={2} items={[{ key: 'preseason', label: 'Preseason', onClick: () => setTab('preseason') }, { key: 'season', label: 'Season', onClick: () => setTab('season') }]} active={tab} />
      <section className="border border-slate-200 bg-white">
        {tab === 'preseason' ? <PreseasonLists gender={gender} numberStyle={numberStyle} card={card} /> : <SeasonLists gender={gender} numberStyle={numberStyle} initial={pick} card={card} />}
      </section>
    </div>
  )
}
