// Builds the H2H connection graph (src/lib/h2hChain.ts) for boys and girls and saves it to Storage (h2h-graph).
// Run: npx tsx --env-file=.env.local scripts/build_h2h_chain_graph.mts [M|F]
import { createClient } from '@supabase/supabase-js'
import { buildChainGraph, saveChainGraph } from '../src/lib/h2hChain'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
for (const g of (process.argv[2] ? [process.argv[2]] : ['M', 'F']) as ('M' | 'F')[]) {
  const t = Date.now()
  const graph = await buildChainGraph(db, g)
  const bytes = await saveChainGraph(db, graph)
  const seasons = new Map<number, number>()
  for (let i = 2; i < graph.e.length; i += 5) { const s = graph.e[i] < 2013 ? 0 : graph.e[i]; seasons.set(s, (seasons.get(s) ?? 0) + 1) }
  console.log(`${g}: ${graph.e.length / 5} wins, ${graph.ids.length} wrestlers, ${(bytes / 1e6).toFixed(2)} MB, ${Math.round((Date.now() - t) / 1000)} s`)
  console.log('  by season (0 = before 2013):', [...seasons].sort((a, b) => a[0] - b[0]).map(([s, n]) => `${s}:${n}`).join(' '))
}
