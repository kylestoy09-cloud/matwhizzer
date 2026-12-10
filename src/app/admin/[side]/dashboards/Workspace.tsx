'use client'

import type React from 'react'
import type { Task } from './GlobalTaskPanel'
import { RosterRolloverWorkspace }    from './tools/RosterRolloverWorkspace'
import { TransfersWorkspace }         from './tools/TransfersWorkspace'
import { CoachesImportWorkspace }     from './tools/CoachesImportWorkspace'
import { TournamentScheduleWorkspace } from './tools/TournamentScheduleWorkspace'
import { SchoolDataReviewWorkspace }  from './tools/SchoolDataReviewWorkspace'
import { RosterImportWorkspace }      from './tools/RosterImportWorkspace'
import { ScheduleIntakeWorkspace }    from './tools/ScheduleIntakeWorkspace'
import { DualDayWorkspace }           from './tools/DualDayWorkspace'
import { SevenThingsWorkspace }       from './tools/SevenThingsWorkspace'
import { TournamentDayWorkspace }     from './tools/TournamentDayWorkspace'
import { DistrictFollowupWorkspace }  from './tools/DistrictFollowupWorkspace'

function Empty() {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-64 gap-2 text-center px-8">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1} className="w-10 h-10 text-slate-200">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.042 21.672L13.684 16.6m0 0l-2.51 2.225.569-9.47 5.227 7.917-3.286-.672zM12 2.25V4.5m5.834.166l-1.591 1.591M20.25 10.5H18M7.757 14.743l-1.59 1.59M6 10.5H3.75m4.007-4.243l-1.59-1.59"/>
      </svg>
      <p className="text-slate-400 text-sm mt-1">Select a task to load its tool here</p>
    </div>
  )
}

// the schedule's day tasks get their task (its date) — src/lib/scheduleTasks.ts
const TOOL_COMPONENTS: Record<string, React.ComponentType<{ task?: Task | null }>> = {
  dual_day:           DualDayWorkspace,
  seven_things:       SevenThingsWorkspace,
  tournament_seed:    ({ task }) => <TournamentDayWorkspace task={task} mode="seed" />,
  tournament_results: ({ task }) => <TournamentDayWorkspace task={task} mode="results" />,
  roster_rollover:    RosterRolloverWorkspace,
  transfers:          TransfersWorkspace,
  coaches_import:     CoachesImportWorkspace,
  tournament_schedule: TournamentScheduleWorkspace,
  schedule_import:    ScheduleIntakeWorkspace,
  school_data_review: SchoolDataReviewWorkspace,
  roster_import:      RosterImportWorkspace,
  district_followup:  DistrictFollowupWorkspace,
}

export function Workspace({ task, defaultContent }: { task: Task | null; defaultContent?: React.ReactNode }) {
  if (!task) return defaultContent ? <div className="p-6">{defaultContent}</div> : <Empty />

  const Tool = task.workspace_tool ? TOOL_COMPONENTS[task.workspace_tool] : null

  if (!Tool) {
    return (
      <div className="flex items-center justify-center h-full min-h-64 text-sm text-slate-400">
        No tool linked to this task yet.
      </div>
    )
  }

  return <Tool key={task.id} task={task} />
}
