'use client'
// The 7 Things List on the site (Kyle 2026-12-09): the Settings section (boys / girls, and when), the "Sign up for the
// 7 Things List" button under the 7 Things, and the footer's one-click unsubscribe for anyone on a list. Data:
// /api/me/seven-things-list (src/lib/sevenThingsList.ts). Testing: only admins see any of it (allowed: false hides it).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { LIST_TESTING } from '@/lib/sevenThingsListFlag'

type Mode = 'all' | 'mine' | 'section'
type Pick = { on: boolean; mode: Mode; section: string | null }
type State = { signedIn: boolean; allowed: boolean; testing: boolean; sections: Record<'M' | 'F', string[]>; lists?: Record<'M' | 'F', Pick>; error?: string }
const API = '/api/me/seven-things-list'
const load = () => fetch(API).then(r => r.json() as Promise<State>)
const save = (body: Record<string, unknown>) => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'Could not save'); return j as { lists: Record<'M' | 'F', Pick> } })
// tell the footer and the buttons to re-read
const changed = () => window.dispatchEvent(new Event('mw-7list'))

/** Settings → 7 Things List */
export function SevenListSettings() {
  const [s, setS] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { load().then(setS).catch(() => {}) }, [])
  if (!s || !s.allowed || !s.lists) return null
  const set = (g: 'M' | 'F', p: Pick) => {
    setBusy(true); setErr(null)
    save({ gender: g, ...p }).then(j => { setS(x => (x ? { ...x, lists: j.lists } : x)); changed() }).catch(e => setErr(e.message)).finally(() => setBusy(false))
  }
  return (
    <section id="seven-things-list" className="mt-6 bg-white border border-black rounded-none shadow-none p-6">
      <h2 className="text-sm font-semibold text-slate-800 mb-1">7 Things List</h2>
      <p className="mb-4 text-xs text-slate-500">The 7 Things by email at noon, the whole article and Daily Report. Nothing else ever goes to this list.{s.testing ? ' (Testing — admins only for now.)' : ''}</p>
      <div className="space-y-4">
        {(['M', 'F'] as const).map(g => {
          const p = s.lists![g]
          return (
            <div key={g} className="border border-slate-200 px-3 py-2.5">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <input type="checkbox" checked={p.on} disabled={busy} onChange={e => set(g, { ...p, on: e.target.checked, mode: p.mode ?? 'all' })} />
                {g === 'M' ? 'Boys' : 'Girls'} 7 Things
              </label>
              {p.on && (
                <div className="mt-2 space-y-1 pl-6 text-sm text-slate-700">
                  {([['all', 'Every edition'], ['mine', 'Only when it mentions my schools or wrestlers'], ['section', 'Only when it has my section']] as const).map(([m, l]) => (
                    <label key={m} className="flex items-center gap-2">
                      <input type="radio" name={`mode-${g}`} checked={p.mode === m} disabled={busy}
                        onChange={() => set(g, { on: true, mode: m, section: m === 'section' ? p.section ?? s.sections[g][0] : null })} />
                      {l}
                    </label>
                  ))}
                  {p.mode === 'section' && (
                    <select value={p.section ?? ''} disabled={busy} onChange={e => set(g, { on: true, mode: 'section', section: e.target.value })} className="ml-6 border border-slate-300 px-2 py-1 text-sm">
                      {s.sections[g].map(x => <option key={x} value={x}>{x}</option>)}
                    </select>
                  )}
                  {p.mode === 'mine' && <p className="pl-6 text-xs text-slate-500">Your school and the schools and wrestlers you follow (above).</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </section>
  )
}

/** "Sign up for the 7 Things List" under the 7 Things. Signed out: create an account first (only accounts can join). */
export function SevenListButton({ gender }: { gender: 'M' | 'F' }) {
  const [s, setS] = useState<State | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    // signed out: no call (the home page is busy) — the button to create an account, unless the list is still in testing
    const read = () => createSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!data.session) { setS(LIST_TESTING ? null : { signedIn: false, allowed: true, testing: false, sections: { M: [], F: [] } }); return }
      load().then(setS).catch(() => {})
    })
    read(); window.addEventListener('mw-7list', read)
    return () => window.removeEventListener('mw-7list', read)
  }, [])
  if (!s || !s.allowed) return null
  const label = gender === 'F' ? 'Girls' : 'Boys'
  const box = 'flex flex-wrap items-center justify-center gap-2 border-t border-slate-200 px-4 py-3 text-sm'
  if (!s.signedIn) return <div className={box}><Link href="/signup" className="bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-700">Sign up for the 7 Things List</Link><span className="text-xs text-slate-500">Create a free account, then get it by email.</span></div>
  const p = s.lists?.[gender]
  if (p?.on) return <div className={box}><span className="font-semibold text-emerald-700">✓ You&apos;re on the {label} 7 Things List</span><Link href="/settings#seven-things-list" className="text-xs text-slate-500 underline">Change or unsubscribe</Link></div>
  return (
    <div className={box}>
      <button disabled={busy} onClick={() => { setBusy(true); save({ gender, on: true, mode: 'all' }).then(j => { setS(x => (x ? { ...x, lists: j.lists } : x)); changed() }).catch(() => {}).finally(() => setBusy(false)) }}
        className="bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-700 disabled:opacity-50">Sign up for the 7 Things List</button>
      <span className="text-xs text-slate-500">The {label} 7 Things by email at noon.</span>
    </div>
  )
}

/** the footer's line for anyone on a list (Kyle 2026-12-09: "if people are subscribed, put a link at the bottom of every
 *  page so they can unsubscribe"): one click takes them off both */
export function SevenListFooter() {
  const [on, setOn] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    const read = () => createSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!data.session) { setOn(false); return }   // signed out: no list, no call
      load().then(s => setOn(!!(s.lists?.M.on || s.lists?.F.on))).catch(() => {})
    })
    read(); window.addEventListener('mw-7list', read)
    return () => window.removeEventListener('mw-7list', read)
  }, [])
  if (done) return <span>You&apos;re off the 7 Things List.</span>
  if (!on) return null
  return <button onClick={() => save({ action: 'off-all' }).then(() => { setDone(true); changed() }).catch(() => {})} className="underline underline-offset-2 hover:text-slate-200">Unsubscribe from the 7 Things List</button>
}
