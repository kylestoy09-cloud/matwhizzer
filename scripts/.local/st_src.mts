import { createClient } from '@supabase/supabase-js'
import { computeSnapshotGirls } from '../../src/lib/snapshot/compute-girls'
import { computeSnapshot } from '../../src/lib/snapshot/compute'
import { tabScope } from '../../src/lib/sevenThings'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const [g, key, date] = process.argv.slice(2) as ['M'|'F', string, string]
const { data: s } = await db.from('seasons').select('id,label').order('id',{ascending:false})
console.log('seasons', s?.slice(0,3))
const season = s!.find((x:any)=>x.id===Number(process.argv[5]??2027))!
const t0 = Date.now()
try {
  const scope: any = await tabScope(db as never, g, season.id, key)
  console.log('scope', JSON.stringify(scope).slice(0,300))
  const extra = 'extra' in scope ? [scope.extra] : undefined
  const { payload } = g === 'F' ? await computeSnapshotGirls(date, season.label, season.id, db as never, undefined, extra) : await computeSnapshot(date, season.label, season.id, db as never, undefined, extra)
  const data = 'extra' in scope ? (payload as any).extra?.[key] : (payload as any)[scope.section]
  console.log('ms', Date.now()-t0, 'data', data ? JSON.stringify(data).slice(0,600) : data)
} catch (e) { console.log('ERR', Date.now()-t0, e) }
