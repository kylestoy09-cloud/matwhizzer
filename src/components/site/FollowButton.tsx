'use client'
// Follow a school or a wrestler (Kyle 2026-12-06: follow buttons on wrestlers and schools; the review found the old school
// button flipped to "Following" even when the save failed, showed nothing while loading, and only offered sign-in after a
// click). Square, in the header's colors. Signed out: "Follow" links to sign-in. A fan's follows are their own row in
// users (followed_school_ids / followed_wrestler_ids; RLS: own row, these columns only). They feed the home page's My
// Schools / My Wrestlers cards and the score ticker.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUserRow'

type Kind = 'school' | 'wrestler'
const COL: Record<Kind, 'followed_school_ids' | 'followed_wrestler_ids'> = { school: 'followed_school_ids', wrestler: 'followed_wrestler_ids' }

// showCount: the follower count under the button (Kyle 2026-12-09; approved in the Aesthetic Tool and shipped the same day)
// noLabel (Kyle 2026-12-10, school header mock): no "Your school" words; the fan's own school simply reads ✓ Following
export function FollowButton({ kind, id, color = '#ffffff', showCount = true, noLabel = false }: { kind: Kind; id: number | string; color?: string; showCount?: boolean; noLabel?: boolean }) {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    if (!showCount) return
    fetch(`/api/follow-count?kind=${kind}&id=${encodeURIComponent(String(id))}`).then(r => r.json()).then(d => { if (typeof d.count === 'number') setCount(d.count) }).catch(() => {})
  }, [kind, id, showCount])
  const countEl = showCount && count != null
    ? <span className="text-[10px] font-semibold leading-none tabular-nums" style={{ color, opacity: 0.85 }}>{count.toLocaleString()} follower{count === 1 ? '' : 's'}</span> : null
  // the count under the button (Kyle 2026-12-09: "move it to under the button")
  const withCount = (btn: React.ReactNode) => (countEl ? <span className="inline-flex flex-col items-center gap-1">{btn}{countEl}</span> : btn)
  const [state, setState] = useState<'loading' | 'out' | 'in'>('loading')
  const [userId, setUserId] = useState<string | null>(null)
  const [following, setFollowing] = useState(false)
  const [primary, setPrimary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const sb = createSupabaseBrowser()
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setState('out'); return }
      setUserId(data.user.id)
      const { data: u } = await sb.from('users').select('primary_school_id, followed_school_ids, followed_wrestler_ids').eq('id', data.user.id).maybeSingle()
      const list = ((u?.[COL[kind]] ?? []) as (number | string)[]).map(String)
      setFollowing(list.includes(String(id)))
      setPrimary(kind === 'school' && u?.primary_school_id === Number(id))
      setState('in')
    })
  }, [kind, id])

  async function toggle() {
    if (!userId) return
    setBusy(true); setErr(null)
    const sb = createSupabaseBrowser()
    // an account with no fan profile row gets one first (else the save changes nothing)
    const { data: { user } } = await sb.auth.getUser()
    if (!user || !(await ensureUserRow(sb, user))) { setErr('Could not save — try again'); setBusy(false); return }
    // read, change, write: the newest list, so a follow made in another tab isn't lost
    const { data: u, error: rErr } = await sb.from('users').select(COL[kind]).eq('id', userId).maybeSingle()
    if (rErr || !u) { setErr('Could not save — try again'); setBusy(false); return }
    const cur = ((u as Record<string, unknown>)[COL[kind]] ?? []) as (number | string)[]
    const val = kind === 'school' ? Number(id) : String(id)
    const next = following ? cur.filter(x => String(x) !== String(id)) : [...cur.filter(x => String(x) !== String(id)), val]
    const { data: saved, error } = await sb.from('users').update({ [COL[kind]]: next }).eq('id', userId).select('id')
    if (error || !saved?.length) setErr('Could not save — try again')   // no row updated = not saved
    else {
      setFollowing(!following); window.dispatchEvent(new Event('mw-follows'))
      // a school picked as the fan's school counts already: following it too doesn't add one
      if (!primary) setCount(c => (c == null ? c : Math.max(0, c + (following ? -1 : 1))))
    }   // the ticker and cards re-read
    setBusy(false)
  }

  const base = 'border px-2.5 py-1 text-xs font-semibold transition-colors'
  if (state === 'loading') return withCount(<span className={`${base} opacity-40`} style={{ color, borderColor: color }}>Follow</span>)
  if (state === 'out') return withCount(<Link href="/signin" className={`${base} hover:opacity-80`} style={{ color, borderColor: color }} title="Sign in to follow">Follow</Link>)
  return (
    <span className="inline-flex items-center gap-2">
      {primary && !noLabel && <span className="text-[11px] font-semibold" style={{ color, opacity: 0.8 }}>Your school</span>}
      {primary && noLabel && !following ? withCount(<Link href="/settings" className={base} style={{ color, borderColor: color, background: `${color}26` }} title="Your school (change it in Settings)">✓ Following</Link>) : withCount(<button onClick={toggle} disabled={busy} className={`${base} disabled:opacity-50`}
        style={following ? { color, borderColor: color, background: `${color}26` } : { color, borderColor: color }}>
        {following ? '✓ Following' : 'Follow'}
      </button>)}
      {err && <span className="text-[11px] font-semibold text-red-300">{err}</span>}
    </span>
  )
}
