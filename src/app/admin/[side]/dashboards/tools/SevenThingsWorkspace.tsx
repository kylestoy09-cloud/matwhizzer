'use client'
// 7 Things · From Yesterday (Kyle 2026-12-10: "import the results and then open the 7 things tab and work from there
// instead of going into the 7 things hub"): the 7 Things Hub itself, inside the Season dashboard task, starting on From
// Yesterday with the task's match day. Publishing that day's From Yesterday completes the task
// (src/app/api/admin/seven-things/route.ts).
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { SevenThingsHubClient } from '@/app/admin/[side]/content/article-hub/SevenThingsHubClient'
import type { Task } from '../GlobalTaskPanel'

export function SevenThingsWorkspace({ task }: { task?: Task | null }) {
  const { gender } = useAdminGender()
  const day = /(\d{4}-\d\d-\d\d)$/.exec(task?.process_key ?? '')?.[1]
  return <div className="p-4"><SevenThingsHubClient gender={gender} matchDay={day} /></div>
}
