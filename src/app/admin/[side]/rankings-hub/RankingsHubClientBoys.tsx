'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { RankingsClientBoys } from '../rankings/RankingsClientBoys'
import { HammerScoresPageClientBoys } from '../hammer-scores/HammerScoresPageClientBoys'
import { DistrictPreseedClientBoys } from '../district-preseed/DistrictPreseedClientBoys'
import { TeamRankingsClientBoys } from '../rankings/team/TeamRankingsClientBoys'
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
  // Kyle 2026-12-05: the old individual rankings stripped down to its District Pre-Seeds (the workbench and upsets
  // review were never used; Whiz Rank ranks)
  { id: 'preseed',    label: 'District Pre-Seeds' },
  // Kyle 2026-12-05: team rankings are team wrestler quality (team WRR), sorted by state, section and group; the old
  // power-points tool (and its freeze button) stays as Old Team Rankings
  { id: 'team',       label: 'Team Rankings' },
  // Kyle 2026-12-04: preseason county / conference / region rankings, top 7 overall and by weight
  { id: 'groups',     label: 'Counties · Conferences · Regions · Districts' },
  // Kyle 2026-12-06: class rankings by grade, State and each section
  { id: 'classes',    label: 'Classes' },
  { id: 'oldteam',    label: 'Old Team Rankings' },
  { id: 'archive',    label: 'Archive' },
  // Kyle 2026-12-05: the freshman starting points tool is a tab here (was its own page, /freshman-start)
  { id: 'freshman',   label: 'Freshman Starting Points' },
]

export function RankingsHubClientBoys({ currentSeason }: { currentSeason: string }) {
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
            <RankingsClientBoys />
            <HammerScoresPageClientBoys />
          </div>
        )}
        {tool === 'preseed' && <DistrictPreseedClientBoys season={currentSeason} />}
        {tool === 'team' && <TeamRankWorkbench />}
        {tool === 'groups' && <GroupRankWorkbench />}
        {tool === 'classes' && <ClassRankWorkbench />}
        {tool === 'oldteam' && <TeamRankingsClientBoys />}
        {tool === 'archive' && <ArchiveClient />}
        {tool === 'freshman' && (
          <div className="max-w-5xl">
            <p className="mb-6 text-sm text-slate-500">Freshmen with a scored middle school or offseason result start with postseason points instead of 0, kept until this season&apos;s postseason replaces them. The result&apos;s score only suggests a band; it has no bearing on WRR. Set each one by weight.</p>
            <FreshmanStartClient gender="M" />
          </div>
        )}
      </div>
    </div>
  )
}
