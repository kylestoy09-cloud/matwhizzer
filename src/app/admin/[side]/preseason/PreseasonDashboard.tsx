'use client'

import { DashboardShell }  from '../dashboards/DashboardShell'
import { PreseasonHeader } from './PreseasonHeader'
import type { ComponentProps } from 'react'

type HeaderProps = ComponentProps<typeof PreseasonHeader>
// the school list is the frame's permanent School List tab (DashboardShell, Kyle 2026-12-04)
type Props = HeaderProps & { directorySeasonM?: number; directorySeasonF?: number; coachSeasonId?: number }

export function PreseasonDashboard({ directorySeasonM: _m, directorySeasonF: _f, coachSeasonId: _c, ...headerProps }: Props) { // eslint-disable-line @typescript-eslint/no-unused-vars
  return <DashboardShell dashboard="preseason" header={<PreseasonHeader {...headerProps} />} />
}
