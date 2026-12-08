import { ScheduleClient } from '@/app/(site)/schedule/ScheduleClient'

export default function GirlsSchedulePage() {
  return <ScheduleClient gender="F" preview={{ splitTables: true, groups: true, ranks: true, yourSchools: true, results: true }} />
}
