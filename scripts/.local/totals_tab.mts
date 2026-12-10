import { createClient } from '@supabase/supabase-js'
import { snapshotTotals } from '../../src/lib/snapshot/totals'
import { schoolSections } from '../../src/lib/whizRank'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const secs = await schoolSections(db as never, 'M')
for (const name of ['North I', 'North II', 'Central', 'South']) {
  const ids = [...secs].filter(([, s]) => s === name).map(([id]) => id)
  const t = await snapshotTotals(db as never, 'M', 2027, '2026-12-07', ids); console.log(name, JSON.stringify(t.day))
}
