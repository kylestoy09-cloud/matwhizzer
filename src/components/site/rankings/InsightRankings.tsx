'use client'
// Insight → Rankings (Kyle 2026-12-06): a Preseason tab (the 7 categories of the 7 Things preseason edition) and a
// Season tab (the weekly rankings: Team by State / section; Individual by State, section, region, district; any
// published week). src/components/site/rankings/RankingLists.tsx
import { useState } from 'react'
import { SiteTabs } from '@/components/site/SiteTabs'
import { useSiteLook } from '@/components/site/SiteLookProvider'
import { fontStack } from '@/lib/siteLook'
import { PreseasonLists, SeasonLists } from './RankingLists'

export function InsightRankings({ gender }: { gender: 'M' | 'F' }) {
  const [tab, setTab] = useState<'preseason' | 'season'>('preseason')
  const look = useSiteLook()
  const numberStyle = { fontFamily: fontStack(look.font) ?? "'Stardos Stencil', serif" }
  return (
    <div className="space-y-4">
      <SiteTabs level={2} items={[{ key: 'preseason', label: 'Preseason', onClick: () => setTab('preseason') }, { key: 'season', label: 'Season', onClick: () => setTab('season') }]} active={tab} />
      <section className="border border-slate-200 bg-white">
        {tab === 'preseason' ? <PreseasonLists gender={gender} numberStyle={numberStyle} /> : <SeasonLists gender={gender} numberStyle={numberStyle} />}
      </section>
    </div>
  )
}
