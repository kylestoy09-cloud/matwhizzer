// A school's grads (Kyle 2026-12-01): its NJSIAA wrestlers who went on to the college championships (a tab per level)
// or to the senior Worlds / Olympics, for the school profile's Grads tab. Built from the college pages' level data
// and the world list (each wrestler's high school by the same rule: src/lib/ncaa/stats.ts highSchools), cached 5
// minutes like them — so every college or world upload shows here with no extra step.
import { COLLEGE_LEVELS, type Side } from '@/lib/ncaa/stats'
import { loadLevel } from '@/lib/ncaa/collegePublic'
import { loadWorldRoster } from '@/lib/world/public'
import { worldTotals } from '@/lib/world/career'

export type GradCollegeRow = { wrestler_id: string; name: string; college: string; years: string; wl: string; aa: number; titles: number; best: number | null; finishes: string }
export type GradWorldRow = { wrestler_id: string; name: string; olympics: string; worlds: string; gold: number; silver: number; bronze: number; wl: string }
export type GradYearRow = { year: number; level: string; tab: string; wrestler_id: string; name: string; college: string; weight: number; place: number | null }
export type SchoolGrads = {
  college: { level: string; tab: string; full: string; rows: GradCollegeRow[] }[]
  // By year (2026-12-01): every year with any college result, each level's wrestlers that year; and the totals
  byYear: { year: number; rows: GradYearRow[] }[]
  totals: { wrestlers: number; podiums: number; titles: number }
  world: GradWorldRow[]
}

const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10 > 3 ? 0 : n % 10] ?? 'th'}`

export async function loadSchoolGrads(schoolId: number, g: Side, fresh = false): Promise<SchoolGrads> {
  const yearRows: GradYearRow[] = []
  const levels = await Promise.all(COLLEGE_LEVELS[g].map(async l => {
    const { careers } = await loadLevel(g, l.level, fresh)
    const mine = careers.filter(c => c.hs?.id === schoolId)
    for (const c of mine) for (const e of c.entries ?? []) yearRows.push({ year: e.year, level: l.level, tab: l.tab, wrestler_id: c.wrestler_id, name: c.name, college: e.college, weight: e.weight, place: e.place })
    const rows: GradCollegeRow[] = mine.map(c => {
      const ys = c.finishes.map(f => f.year)
      return {
        wrestler_id: c.wrestler_id, name: c.name, college: c.colleges.map(x => x.name).join(' / ') || 'TBD',
        years: c.totals.years ? `${c.totals.years}` : '', wl: c.totals.wins + c.totals.losses ? `${c.totals.wins}-${c.totals.losses}` : '—',
        aa: c.totals.aa, titles: c.totals.titles, best: c.totals.best,
        finishes: c.finishes.map(f => `${f.year} ${f.place === 1 ? 'Champion' : ord(f.place)} (${f.weight})`).join(', ') || (ys.length ? '' : 'Qualifier'),
      }
    }).sort((a, b) => b.titles - a.titles || b.aa - a.aa || (a.best ?? 99) - (b.best ?? 99) || a.name.localeCompare(b.name))
    return { level: l.level, tab: l.tab, full: l.full, rows }
  }))
  const world = g === 'M' ? (await loadWorldRoster(fresh)).filter(r => r.school?.id === schoolId).map(r => {
    const t = worldTotals(r.spots)
    return { wrestler_id: r.wrestler_id, name: r.name, olympics: [...t.olympics, ...t.boycott.map(y => `${y}*`)].sort().join(', '), worlds: t.worlds.join(', '),
      gold: t.olympicGold + t.worldGold, silver: t.olympicSilver + t.worldSilver, bronze: t.olympicBronze + t.worldBronze, wl: t.wins + t.losses ? `${t.wins}-${t.losses}` : '—' }
  }) : []
  const order = COLLEGE_LEVELS[g].map(l => l.level)
  const years = [...new Set(yearRows.map(r => r.year))].sort((a, b) => b - a)
  const byYear = years.map(y => ({ year: y, rows: yearRows.filter(r => r.year === y).sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || (a.place ?? 99) - (b.place ?? 99) || a.name.localeCompare(b.name)) }))
  const totals = { wrestlers: new Set(yearRows.map(r => r.wrestler_id)).size, podiums: yearRows.filter(r => r.place != null).length, titles: yearRows.filter(r => r.place === 1).length }
  return { college: levels.filter(l => l.rows.length > 0), byYear, totals, world }
}
