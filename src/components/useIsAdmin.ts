'use client'
// Admin status worked out in the browser (season-readiness review 2026-11-30): public pages are kept by Vercel's
// network and shared by every visitor, so nothing on them may depend on who is signed in when it's built on the
// server. Admin-only controls on public pages (tournament stream/score edit links) use this instead. The admin
// pages and every admin API still check on the server (src/lib/auth/isAdminUser.ts).
import { useEffect, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'

export function useIsAdmin(): boolean {
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    const sb = createSupabaseBrowser()
    let live = true
    sb.auth.getUser().then(({ data }) => {
      if (!data.user) return
      sb.from('app_users').select('role').eq('id', data.user.id).maybeSingle().then(({ data: u }) => { if (live) setAdmin(u?.role === 'admin') })
    })
    return () => { live = false }
  }, [])
  return admin
}
