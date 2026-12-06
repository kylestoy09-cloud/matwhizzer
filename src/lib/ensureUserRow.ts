// A signed-in account's fan profile row (public.users), made if missing (Kyle 2026-12-06: his follows "showed" but never
// saved). Accounts invited by an admin have no username, so the sign-up trigger skips them; an update to a row that
// doesn't exist changes nothing and reports no error. The username comes from the account (its sign-up username, else
// the email's name part), with a number added if it's taken. RLS lets a signed-in account insert only its own row.
import type { SupabaseClient, User } from '@supabase/supabase-js'

export async function ensureUserRow(sb: SupabaseClient, user: User): Promise<boolean> {
  const { data: have } = await sb.from('users').select('id').eq('id', user.id).maybeSingle()
  if (have) return true
  const base = String(user.user_metadata?.username ?? (user.email ?? 'fan').split('@')[0]).replace(/[^A-Za-z0-9._-]/g, '').slice(0, 24) || 'fan'
  for (const name of [base, ...Array.from({ length: 5 }, () => `${base}${Math.floor(Math.random() * 9000) + 1000}`)]) {
    const { error } = await sb.from('users').insert({ id: user.id, username: name, wrestling_preference: 'both' })
    if (!error) return true
    if (!/duplicate|unique/i.test(error.message)) return false
  }
  return false
}
