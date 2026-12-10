import { createClient } from '@supabase/supabase-js'
import { seasonRosters } from '../../src/lib/rolledRoster'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const [g, s, sid] of [['M', 2027, 37], ['M', 2027, 153], ['F', 2027, 224]] as const) {
  const r = (await seasonRosters(g, s, [sid], db as never)).get(sid)
  console.log(g, sid, r?.source, r?.wrestlers.size)
}
