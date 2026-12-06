// The NJSIAA wrestling group classifications PDF (Kyle 2026-12-04: "we just got the updated group classifications ...
// we will need to update that"): every school's section and group, and its enrollment. Two columns of group blocks —
// "North I, Group V" headers, then "School Name   Northing   Enrollment" lines — then Non-Public A / B at the bottom
// (no northing number). Co-ops read as printed ("Lodi co-op w/Saddle Brook"). Works on pdf.js text runs (pdfText.ts).
import type { PageText } from '@/lib/bracketIntake/rows'

export type ClassRow = { section: string; classification: string; name: string; enrollment: number | null; page: number }
const ROMAN: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4', V: '5' }

type Run = { x: number; s: string }
/** a page's lines: runs on one baseline, left to right */
function lines(pg: PageText): Run[][] {
  const runs = [...pg.runs].sort((a, b) => a.top - b.top || a.x0 - b.x0)
  const out: { top: number; parts: Run[] }[] = []
  for (const r of runs) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.top - r.top) < 3) last.parts.push({ x: r.x0, s: r.str.trim() })
    else out.push({ top: r.top, parts: [{ x: r.x0, s: r.str.trim() }] })
  }
  return out.map(l => l.parts.filter(p => p.s).sort((a, b) => a.x - b.x))
}
const HEAD = /^(North I|North II|Central|South),\s*Group\s+(I{1,3}|IV|V)$|^Non-Public\s+(A|B)$/i

/** a line's entries: name runs, an optional northing, then the enrollment. The northing is the number right before
 *  another number (Kyle 2026-12-06: the southernmost schools' northings are 5 digits — Lower Cape May 54144, Middle
 *  Township 88311 — and were read as their enrollment) */
function entries(runs: Run[]) {
  const out: { x: number; name: string; enrollment: number }[] = []
  let name: Run[] = [], north = false
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i]
    if (/^\d{4,6}$/.test(r.s) && name.length && /^[\d,]{2,6}$/.test(runs[i + 1]?.s ?? '')) { north = true; continue }
    if (/^[\d,]{2,6}$/.test(r.s) && name.length) {
      out.push({ x: name[0].x, name: name.map(n => n.s).join(' ').replace(/\s+/g, ' ').trim(), enrollment: Number(r.s.replace(/,/g, '')) })
      name = []; north = false; continue
    }
    name.push(r)
  }
  void north
  return out
}

export function readClassifications(pages: PageText[]): { rows: ClassRow[]; problems: string[] } {
  const rows: ClassRow[] = [], problems: string[] = []
  pages.forEach((pg, n) => {
    const ls = lines(pg)
    // where the right column starts: the second entry on two-entry lines (else the right header), else the middle
    const seconds = ls.map(l => entries(l)).filter(e => e.length >= 2).map(e => e[1].x).sort((a, b) => a - b)
    const heads = ls.flatMap(l => l.filter(r => HEAD.test(r.s)).map(r => r.x)).sort((a, b) => a - b)
    const right = seconds.length ? seconds[0] - 2 : heads.length > 1 ? (heads[0] + heads[heads.length - 1]) / 2 : pg.width / 2
    const cur: Record<'L' | 'R', { section: string; classification: string } | null> = { L: null, R: null }
    for (const l of ls) {
      const hs = l.filter(r => HEAD.test(r.s))
      if (hs.length) {
        for (const h of hs) {
          const m = HEAD.exec(h.s)!
          // a header sits centred over its column: left of the right column's start + a margin is the left column
          const col = h.x < right + 40 && hs.length > 1 && h === hs[0] ? 'L' : h.x < right - 40 ? 'L' : 'R'
          cur[col] = m[1] ? { section: m[1], classification: ROMAN[m[2].toUpperCase()] } : { section: 'Non-Public', classification: m[3].toUpperCase() }
          // one header across the page (Group I, Non-Public alone): it holds both columns until the next header
          if (hs.length === 1 && Math.abs(h.x - pg.width / 2) < pg.width * 0.2) cur[col === 'L' ? 'R' : 'L'] = cur[col]
        }
        continue
      }
      const es = entries(l)
      if (!es.length) {
        const t = l.map(r => r.s).join(' ')
        if (t.length > 3 && /[a-z]/i.test(t) && !/School Name|Northing|Enrollment|NJSIAA|Notes|highlighted|School Years|Page \d/i.test(t)) problems.push(`page ${n + 1}: "${t}"`)
        continue
      }
      for (const e of es) {
        const c = cur[e.x >= right ? 'R' : 'L']
        if (!c) { problems.push(`page ${n + 1}: no group for "${e.name}"`); continue }
        rows.push({ ...c, name: e.name, enrollment: e.enrollment, page: n + 1 })
      }
    }
  })
  return { rows, problems }
}
