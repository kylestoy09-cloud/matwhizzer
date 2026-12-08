// 7 Things Hub — the database side (Kyle 2026-12-07). The rules and the browser-safe parts: src/lib/sevenThingsShared.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { schoolSections, WHIZ_SECTIONS } from '@/lib/whizRank'
import { schoolGroups } from '@/lib/groupRank'
import type { ExtraScope } from '@/lib/snapshot/extra'
import { parseKey, type Side, type TabOptions } from '@/lib/sevenThingsShared'
export * from '@/lib/sevenThingsShared'

// ── the tabs a blank edition can add, and each tab's schools for its report ──────────────────────────────────────────


const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })

/** Every tab a blank edition can add for this side, grouped by kind */
export async function tabOptions(db: SupabaseClient, g: Side, seasonId: number): Promise<TabOptions> {
  const groups = await schoolGroups(db, g, seasonId)
  const vals = (k: 'county' | 'conference' | 'region' | 'district') => [...new Set([...groups.values()].map(s => s[k]).filter((v): v is string => !!v))].sort(byName)
  const out: TabOptions = [
    { kind: 'state', label: 'State', options: [{ key: 'state', label: 'State' }] },
    { kind: 'section', label: 'Sections', options: WHIZ_SECTIONS[g].map(s => ({ key: `section:${s}`, label: s })) },
  ]
  if (g === 'M') {
    // groups (boys only — there are no girls groups): Public 1–5, Non-Public A / B
    const { data } = await db.from('schools').select('classification').eq('is_nj', true).not('classification', 'is', null)
    const cls = [...new Set((data ?? []).map(r => String(r.classification)))].filter(c => /^[1-5AB]$/.test(c)).sort(byName)
    out.push({ kind: 'group', label: 'Groups', options: cls.map(c => ({ key: `group:${c}`, label: /^[AB]$/.test(c) ? `Non-Public ${c}` : `Group ${c}` })) })
  }
  out.push(
    { kind: 'district', label: 'Districts', options: vals('district').map(v => ({ key: `district:${v}`, label: v })) },
    { kind: 'region', label: 'Regions', options: vals('region').map(v => ({ key: `region:${v}`, label: v })) },
    { kind: 'county', label: 'Counties', options: vals('county').map(v => ({ key: `county:${v}`, label: `${v} County` })) },
    { kind: 'conference', label: 'Conferences', options: vals('conference').map(v => ({ key: `conference:${v}`, label: v })) },
  )
  return out.filter(k => k.options.length)
}

/** The Snap Shot scope for a tab: a saved section key (boys sections, State) or an extra scope with its schools */
export async function tabScope(db: SupabaseClient, g: Side, seasonId: number, key: string): Promise<{ section: 'state' | 'north_i' | 'north_ii' | 'central' | 'south' } | { extra: ExtraScope }> {
  const { kind, value } = parseKey(key)
  if (kind === 'state') return { section: 'state' }
  if (kind === 'section' && g === 'M') {
    const m: Record<string, 'north_i' | 'north_ii' | 'central' | 'south'> = { 'North I': 'north_i', 'North II': 'north_ii', Central: 'central', South: 'south' }
    if (!m[value]) throw new Error(`No section ${value}`)
    return { section: m[value] }
  }
  let ids: number[] = []
  let rank: ExtraScope['rank']
  if (kind === 'section') {   // girls North / South (North I + North II, Central + South: as Whiz Rank sorts them)
    const secs = await schoolSections(db, g)
    ids = [...secs].filter(([, s]) => s === value).map(([id]) => id)
    rank = { scope: 'section', id: value }
  } else if (kind === 'group') {
    const { data, error } = await db.from('schools').select('id').eq('is_nj', true).eq('classification', value)
    if (error) throw new Error(`schools: ${error.message}`)
    ids = (data ?? []).map(r => r.id as number)
  } else if (['district', 'region', 'county', 'conference'].includes(kind)) {
    const groups = await schoolGroups(db, g, seasonId)
    ids = [...groups].filter(([, s]) => s[kind as 'district' | 'region' | 'county' | 'conference'] === value).map(([id]) => id)
  } else throw new Error(`Unknown tab ${key}`)
  return { extra: { key, schoolIds: ids, rank } }
}

