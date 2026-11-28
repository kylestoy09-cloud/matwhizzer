'use client'

import Link from 'next/link'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { ScheduleIntakeClient } from '@/app/admin/[side]/schedule-intake/ScheduleIntakeClient'

// The schedule import rounds in the dashboard's workspace (the full page has more room)
export function ScheduleIntakeWorkspace() {
  const { gender } = useAdminGender()
  const side = gender === 'F' ? 'girls' : 'boys'
  return (
    <div className="p-4">
      <Link href={`/admin/${side}/schedule-intake`} className="mb-3 inline-block text-xs text-sky-700 underline">Open the full page</Link>
      <ScheduleIntakeClient side={side} />
    </div>
  )
}
