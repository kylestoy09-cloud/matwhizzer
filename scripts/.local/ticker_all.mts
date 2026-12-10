import { scoreboard } from '../../src/lib/scoreboard'
for (const f of ['all', 'top25'] as const) {
  const sb = await scoreboard('M', f, '2026-12-07')
  console.log(`— ${f} (${sb.tiles.length} of ${sb.total})`)
  for (const t of sb.tiles) console.log(`   ${sb.ranks?.[t.away.id!] ? '#' + sb.ranks[t.away.id!] + ' ' : ''}${t.away.name} ${t.away.score ?? ''} @ ${sb.ranks?.[t.home.id!] ? '#' + sb.ranks[t.home.id!] + ' ' : ''}${t.home.name} ${t.home.score ?? ''} · ${t.status}`)
}
