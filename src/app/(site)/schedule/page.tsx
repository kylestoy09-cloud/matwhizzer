import { ScheduleClient } from './ScheduleClient'

export default function SchedulePage() {
  return <ScheduleClient gender="M" preview={{ splitTables: true, groups: true }} />
}
