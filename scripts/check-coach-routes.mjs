// Build check (2026-12-11): every coach API route must check the coach's own school and program (requireCoach from
// src/lib/auth/coachAccess.ts). The proxy only lets school accounts and admins in; this makes sure a coach of one
// school can never reach another school's data.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const ROOT = 'src/app/api/coach'
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] })
const files = existsSync(ROOT) ? walk(ROOT).filter(p => p.endsWith('route.ts')) : []
// requireScorer (src/lib/auth/parentScorer.ts) calls requireCoach first, then a parent the program switched on to score
const bad = files.filter(f => !/require(Coach|Scorer)\(/.test(readFileSync(f, 'utf8')))
const proxy = readFileSync('src/proxy.ts', 'utf8')
const proxyOk = proxy.includes("'/coach/:path*'") && proxy.includes("'/api/coach/:path*'") && /isCoachOrAdmin/.test(proxy)
if (bad.length || !proxyOk) {
  if (bad.length) console.error('✖ coach routes without requireCoach:\n  ' + bad.join('\n  '))
  if (!proxyOk) console.error('✖ src/proxy.ts must gate /coach and /api/coach with isCoachOrAdmin')
  process.exit(1)
}
console.log(`✓ ${files.length} coach routes check the coach's school; the proxy guards /coach`)
