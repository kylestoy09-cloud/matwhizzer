// The WRR history test (Kyle 2026-12-10: "can we work the WRR backwards … we would have to splice the test cell into that
// somehow"). 2025-26 is the one season with everything on file (duals, in-season tournaments, postseason). This replays it
// twice with the real rating engine, writing nothing (dry runs):
//   full            — everything, as the rating was built;
//   postseason only — only what every season back to 2012-13 also has: the prior postseason and this season's postseason.
// How close the second comes to the first says how far a rebuilt past season can be trusted, weight by weight.
// Run: npx tsx --env-file=.env.local scripts/wrr_history_test.mts [M|F] [2025-26]
import { NextRequest } from 'next/server'

const g = (process.argv[2] ?? 'M') === 'F' ? 'F' : 'M'
const season = process.argv[3] ?? '2025-26'
process.env.CRON_SECRET = process.env.CRON_SECRET || `local-${Math.random()}`   // the route's own auth, local only
const { POST } = await import('../src/app/api/admin/recalculate-hammer-scores/route')

type Row = { wrestler_id: string; hammer_score: number; postseason_adjusted: number; tournament_score: number; match_score: number; match_count: number; weight_class: string | null }
async function run(postseasonOnly: boolean): Promise<Row[]> {
  const req = new NextRequest('http://local/api/admin/recalculate-hammer-scores', {
    method: 'POST', headers: { authorization: `Bearer ${process.env.CRON_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ gender: g, season, dryRun: true, postseasonOnly }),
  })
  const t = Date.now()
  const res = await POST(req)
  const j = await res.json()
  if (!res.ok) throw new Error(JSON.stringify(j).slice(0, 400))
  console.log(`${postseasonOnly ? 'postseason only' : 'full'}: ${j.rows.length} rated, ${j.bouts_processed} bouts, ${Math.round((Date.now() - t) / 1000)} s`)
  return j.rows
}

const full = await run(false)
const post = await run(true)
const P = new Map(post.map(r => [r.wrestler_id, r]))
const both = full.filter(r => P.has(r.wrestler_id))
const pearson = (x: number[], y: number[]) => {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2 }
  return sxy / Math.sqrt(sxx * syy)
}
const rank = (v: number[]) => { const o = v.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]); const r = new Array(v.length); o.forEach(([, i], k) => { r[i] = k + 1 }); return r }
const f2 = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '—')

console.log(`\n${g === 'F' ? 'Girls' : 'Boys'} ${season}: ${full.length} rated in full, ${post.length} postseason-only, ${both.length} in both (${full.length - both.length} only exist with regular-season bouts)`)
console.log(`All wrestlers in both: r = ${f2(pearson(both.map(r => r.hammer_score), both.map(r => P.get(r.wrestler_id)!.hammer_score)))}, mean gap ${f2(both.reduce((s, r) => s + Math.abs(r.hammer_score - P.get(r.wrestler_id)!.hammer_score), 0) / both.length)} points`)

console.log('\nBy weight (the full run\'s top 25 at each weight):')
console.log('weight | top-25 rated in rebuild | top-10 overlap | top-25 overlap | rank corr (top 25) | No. 1 same')
const weights = [...new Set(full.map(r => r.weight_class).filter(Boolean))].sort((a, b) => Number(a) - Number(b)) as string[]
let sum10 = 0, sum25 = 0, ones = 0
for (const w of weights) {
  const fw = full.filter(r => r.weight_class === w).sort((a, b) => b.hammer_score - a.hammer_score)
  const top = fw.slice(0, 25)
  const pw = post.filter(r => (full.find(x => x.wrestler_id === r.wrestler_id)?.weight_class ?? r.weight_class) === w).sort((a, b) => b.hammer_score - a.hammer_score)
  const pTop10 = new Set(pw.slice(0, 10).map(r => r.wrestler_id)), pTop25 = new Set(pw.slice(0, 25).map(r => r.wrestler_id))
  const o10 = top.slice(0, 10).filter(r => pTop10.has(r.wrestler_id)).length, o25 = top.filter(r => pTop25.has(r.wrestler_id)).length
  const inBoth = top.filter(r => P.has(r.wrestler_id))
  const rc = inBoth.length > 2 ? pearson(rank(inBoth.map(r => r.hammer_score)), rank(inBoth.map(r => P.get(r.wrestler_id)!.hammer_score))) : NaN
  const one = !!top[0] && pw[0]?.wrestler_id === top[0].wrestler_id
  sum10 += o10; sum25 += o25; if (one) ones++
  console.log(`${w.padStart(6)} | ${String(inBoth.length).padStart(2)}/25 | ${String(o10).padStart(2)}/10 | ${String(o25).padStart(2)}/25 | ${f2(rc).padStart(5)} | ${one ? 'yes' : 'no'}`)
}
console.log(`\nAverage: top-10 overlap ${(sum10 / weights.length).toFixed(1)}/10, top-25 overlap ${(sum25 / weights.length).toFixed(1)}/25, same No. 1 at ${ones}/${weights.length} weights`)
