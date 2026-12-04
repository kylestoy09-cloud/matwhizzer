// The classifications PDF's school names → our schools (Kyle 2026-12-04). "Bloomfield High School" → Bloomfield;
// "Lodi co-op w/Saddle Brook" → the co-op program (Lodi/Saddle Brook), else its host school. Tries the name as printed,
// then without "High School", then the co-op forms — the first confident match wins; anything else goes to review.
import { matchSchoolNames } from '@/lib/matchSchools'

export type ClassMatch = { name: string; school_id: number | null; display_name: string | null; confidence: string; alternates: { schoolId: number; displayName: string }[] }

// the PDF's long forms → ours: "Middletown High School South" → "Middletown South", "Saint" → "St.", "Preparatory
// School" → "Prep", "Township" / "Senior" / "Memorial" / "Reg" / "Regional" dropped one at a time
const strip = (n: string) => n.replace(/\s+High School\b/gi, '').replace(/\s+H\.?S\.?$/i, '').replace(/\s+School$/i, '').replace(/\s+/g, ' ').trim()
function variants(n: string): string[] {
  const base = strip(n).replace(/^Saint\s+/i, 'St. ').replace(/[’`]/g, "'").replace(/\s+Preparatory(\s+School)?$/i, ' Prep').replace(/\s+Prep School$/i, ' Prep')
  const out = [n, strip(n), base]
  for (const w of ['Township', 'Senior', 'Memorial', 'Reg', 'Regional', 'Central', 'Academy']) out.push(base.replace(new RegExp(`\\s+${w}\\b`, 'i'), '').trim())
  out.push(base.replace(/\s+(Township|Senior|Memorial|Reg|Regional)\b/gi, '').trim())
  out.push(base.replace(/\s+Prep$/i, '').trim())   // "Bishop Eustace Preparatory" → Bishop Eustace
  return [...new Set(out.filter(Boolean))]
}

export async function matchClassificationName(name: string, g: 'M' | 'F', seasonId: number): Promise<ClassMatch> {
  const coop = /^(.*?)\s+co-op\s+w\/\s*(.*)$/i.exec(name)
  const tries = coop ? [`${strip(coop[1])}/${strip(coop[2])}`, `${strip(coop[1])}-${strip(coop[2])}`, ...variants(coop[1]), name] : variants(name)
  let first: Awaited<ReturnType<typeof matchSchoolNames>> | null = null
  for (const t of [...new Set(tries)]) {
    const m = await matchSchoolNames(t, { gender: g, seasonId })
    first ??= m
    if (m.schoolId && (m.confidence === 'exact' || m.confidence === 'high')) return { name, school_id: m.schoolId, display_name: m.displayName, confidence: m.confidence, alternates: [] }
  }
  return { name, school_id: null, display_name: null, confidence: first?.confidence ?? 'none', alternates: (first?.alternates ?? []).slice(0, 5).map(a => ({ schoolId: a.schoolId, displayName: a.displayName })) }
}
