'use client'
// One page of the coach-area demo: the real coach page, for Collingswood boys (src/lib/demo/demoServer.ts answers it).
import { notFound, useParams } from 'next/navigation'
import { DEMO_ME, DEMO_SCHOOL } from '@/lib/demo/demoServer'
import { CoachUsers } from '@/components/coach/CoachUsers'
import { CoachSchoolEditor } from '@/components/coach/CoachSchoolEditor'
import { CoachRoster } from '@/components/coach/CoachRoster'
import { CoachSchedule } from '@/components/coach/CoachSchedule'
import { CoachScoreList } from '@/components/coach/CoachScore'
import { CoachResults } from '@/components/coach/CoachResults'
import { CoachStats } from '@/components/coach/CoachStats'
import { CoachCorner } from '@/components/coach/CoachCorner'
import { CoachImport } from '@/components/coach/CoachImport'
import { CoachDownloads } from '@/components/coach/CoachDownloads'
import { CoachSettings } from '@/components/coach/CoachSettings'
import { CoachHelp } from '@/components/coach/CoachHelp'
import { CoachSponsors } from '@/components/coach/CoachSponsors'

export default function Page() {
  const { page } = useParams<{ page: string }>()
  const p = { schoolId: DEMO_SCHOOL, program: 'M' as const, side: 'boys' }
  switch (page) {
    case 'users': return <CoachUsers {...p} />
    case 'school': return <CoachSchoolEditor {...p} />
    case 'roster': return <CoachRoster {...p} />
    case 'schedule': return <CoachSchedule {...p} />
    case 'score': return <CoachScoreList {...p} />
    case 'results': return <CoachResults schoolId={p.schoolId} program={p.program} />
    case 'stats': return <CoachStats schoolId={p.schoolId} program={p.program} />
    case 'corner': return <CoachCorner schoolId={p.schoolId} program={p.program} />
    case 'import': return <CoachImport schoolId={p.schoolId} program={p.program} />
    case 'downloads': return <CoachDownloads schoolId={p.schoolId} program={p.program} schoolName="Collingswood" />
    case 'sponsors': return <CoachSponsors schoolId={p.schoolId} program={p.program} demo />
    case 'help': return <CoachHelp schoolId={p.schoolId} program={p.program} demo />
    case 'settings': return <CoachSettings schoolId={p.schoolId} program={p.program} email={DEMO_ME} scoringMode="estimate" />
  }
  notFound()
}
