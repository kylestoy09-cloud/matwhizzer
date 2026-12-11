// Each program's own page details (Kyle 2026-12-11: "the boys have one page and the girls have another ... give them
// access to only their gender's school page"). A coach sets them in the coach area (school_program_profiles); the
// public school page for that gender shows them over the school's own values (a blank keeps the school's).
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const PROGRAM_FIELDS = ['mascot', 'nickname', 'founded_year', 'website_url', 'twitter_handle', 'facebook_url', 'instagram_handle'] as const
export type ProgramFields = Partial<Record<(typeof PROGRAM_FIELDS)[number], string | number | null>>

/** the program's own values to lay over the school's (only those set); {} when none, or before the migration */
export async function programOverrides(schoolId: number, program: 'M' | 'F'): Promise<ProgramFields> {
  const { data, error } = await createSupabaseAdmin().from('school_program_profiles').select(PROGRAM_FIELDS.join(', ')).eq('school_id', schoolId).eq('program', program).maybeSingle()
  if (error || !data) return {}
  return Object.fromEntries(Object.entries(data as unknown as Record<string, unknown>).filter(([, v]) => v != null && v !== '')) as ProgramFields
}
