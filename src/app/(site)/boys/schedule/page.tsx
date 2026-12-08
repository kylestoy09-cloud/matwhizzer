import { ScheduleClient } from '@/app/(site)/schedule/ScheduleClient'

export default function BoysSchedulePage() {
  return <ScheduleClient gender="M" preview={{ splitTables: true, groups: true, ranks: true, yourSchools: true, results: true }} />
}
