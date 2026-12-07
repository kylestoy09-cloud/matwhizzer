'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { RankingsClientGirls } from '../rankings/RankingsClientGirls'
import { HammerScoresPageClientGirls } from '../hammer-scores/HammerScoresPageClientGirls'
import { DistrictPreseedClientGirls } from '../district-preseed/DistrictPreseedClientGirls'
import { TeamRankingsClientGirls } from '../rankings/team/TeamRankingsClientGirls'
import { ArchiveClient } from '../rankings/archive/ArchiveClient'
import { RATING_NAME } from '@/lib/rating'
import { WhizRankWorkbench } from './WhizRankWorkbench'
import { FreshmanStartClient } from '../freshman-start/FreshmanStartClient'
import { TeamRankWorkbench } from './TeamRankWorkbench'
import { GroupRankWorkbench } from './GroupRankWorkbench'
import { ClassRankWorkbench } from './ClassRankWorkbench'

type Tool = 'whiz' | 'hammer' | 'preseed' | 'team' | 'groups' | 'classes' | 'oldteam' | 'archive' | 'freshman'

const TABS: { id: Tool; label: string }[] = [
  { id: 'whiz',       label: 'Whiz Rank' },
  { id: 'hammer',     label: RATING_NAME },
  // the girls hub as the boys' (Kyle 2026-12-07: "girl's ranking hub has none of the 7 things preseason tools"): the
  // old individual rankings down to its District Pre-Seeds; team WRR rankings (State, North, South); counties,
  // conferences, regions and districts; classes. The old power-points team tool stays as Old Team Rankings
  { id: 'preseed',    label: 'District Pre-Seeds' },
  { id: 'team',       label: 'Team Rankings' },
  { id: 'groups',     label: 'Counties · Conferences · Regions · Districts' },
  { id: 'classes',    label: 'Classes' },
  { id: 'oldteam',    label: 'Old Team Rankings' },
  { id: 'archive',    label: 'Archive' },
  // Kyle 2026-12-05: the freshman starting points tool is a tab here (was its own page, /freshman-start)
  { id: 'freshman',   label: 'Freshman Starting Points' },
]

export function RankingsHubClientGirls({ currentSeason }: { currentSeason: string }) {
  // ?tab=freshman opens that tab (the old /freshman-start address forwards here)
  const asked = useSearchParams().get('tab')
  const [tool, setTool] = useState<Tool>(TABS.some(x => x.id === asked) ? asked as Tool : 'whiz')

  return (
    <div className="flex flex-col h-full">
      <div className="flex border-b border-slate-200 overflow-x-auto shrink-0">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTool(t.id)}
            className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap -mb-px border-b-2 transition-colors ${
              tool === t.id
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {tool === 'whiz' && <WhizRankWorkbench />}
        {tool === 'hammer' && (
          <div className="space-y-6">
            <RankingsClientGirls />
            <HammerScoresPageClientGirls />
          </div>
        )}
        {tool === 'preseed' && <DistrictPreseedClientGirls season={currentSeason} />}
        {tool === 'team' && <TeamRankWorkbench />}
        {tool === 'groups' && <GroupRankWorkbench />}
        {tool === 'classes' && <ClassRankWorkbench />}
        {tool === 'oldteam' && <TeamRankingsClientGirls />}
        {tool === 'archive' && <ArchiveClient />}
        {tool === 'freshman' && (
          <div className="max-w-5xl">
            <p className="mb-6 text-sm text-slate-500">Freshmen with a scored middle school or offseason result start with postseason points instead of 0, kept until this season&apos;s postseason replaces them. The result&apos;s score only suggests a band; it has no bearing on WRR. Set each one by weight.</p>
            <FreshmanStartClient gender="F" />
          </div>
        )}
      </div>
    </div>
  )
}
