// Generic 7 (added 2026-12-08, after the editing tools came off): the badge centered under the top bar, the line along the
// bottom left beside the Jersey badge, the site fonts — locked.
import { createClient } from '@supabase/supabase-js'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const placement = { badge: { x: 260, y: 212, w: 560 }, footer: { x: 70, y: 1035, size: 26 }, fonts: { question: '', footer: '' } }
const { error } = await db.from('social_template_placements').upsert({ template_key: 'generic-7', placement, locked: true, updated_by: 'claude-code (Generic 7 placed for Kyle)' }, { onConflict: 'template_key' })
console.log(error?.message ?? 'generic-7 placed and locked')
