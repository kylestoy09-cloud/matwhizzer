'use client'
// User Profiles (was Admin Profiles; Kyle 2026-12-11): "we have admin, school and user". Tabs: Admins, Schools (school
// accounts and the school programs each controls), Users (fans), Messages (the message center: pop-ups on sign-in).

import { Fragment, useEffect, useState, useCallback } from 'react'
import { MessageCenter } from './MessageCenter'
import { SchoolPicker } from './SchoolPicker'
import InviteTemplate from './InviteTemplate'

type Profile = {
  id: string
  role: string
  display_name: string | null
  username?: string | null
  email: string | null
  last_sign_in: string | null
  created_at: string
  access?: { school_id: number; school: string; program: 'M' | 'F' | 'Y'; access: string }[]
}

type Tab = 'admins' | 'schools' | 'all' | 'messages'
const TAB_LABEL: Record<Tab, string> = { admins: 'Admins', schools: 'Schools', all: 'Users', messages: 'Messages' }
const PROGRAM: Record<string, string> = { M: 'Boys', F: 'Girls', Y: 'Youth' }

export function UserProfilesClient() {
  const [tab, setTab] = useState<Tab>('admins')
  const [profiles, setProfiles] = useState<Profile[]>([])
  // All Users: the sign-up card, and the delete steps (✕ → are you sure? → are you sure, sure? → delete)
  const [stats, setStats] = useState<{ total: number; last7: number } | null>(null)
  const [delStep, setDelStep] = useState<Record<string, 1 | 2>>({})
  const [deleting, setDeleting] = useState<string | null>(null)
  const [delError, setDelError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Password reset
  const [resetting, setResetting] = useState<string | null>(null)
  const [resetDone, setResetDone] = useState<Record<string, boolean>>({})

  // Inline display name editing
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)


  // Add form
  const [showAdd, setShowAdd] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [addSuccess, setAddSuccess] = useState(false)

  // Users → "Make school account": the row being set up
  const [schoolFor, setSchoolFor] = useState<string | null>(null)
  // Schools → "+ Invite a coach"
  const [inviting, setInviting] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteMsg, setInviteMsg] = useState<string | null>(null)

  const load = useCallback(async (view: Tab) => {
    if (view === 'messages') { setLoading(false); return }
    setLoading(true)
    setError(null)
    try {
      const url = view === 'admins' ? '/api/admin/admin-profiles' : `/api/admin/admin-profiles?view=${view}`
      const res = await fetch(url)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed to load')
      setProfiles(json.profiles)
      setStats(json.stats ?? null)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(tab) }, [tab, load])

  function switchTab(t: Tab) {
    setTab(t)
    setEditingId(null)
    setResetDone({})
  }

  async function handleReset(email: string) {
    setResetting(email)
    try {
      const res = await fetch('/api/admin/admin-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setResetDone(prev => ({ ...prev, [email]: true }))
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Error generating reset link')
    } finally {
      setResetting(null)
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setAdding(true)
    setAddError(null)
    setAddSuccess(false)
    try {
      const res = await fetch('/api/admin/admin-profiles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newEmail.trim(), display_name: newName.trim() || undefined }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setAddSuccess(true)
      setNewEmail('')
      setNewName('')
      await load(tab)
    } catch (e: unknown) {
      setAddError(e instanceof Error ? e.message : 'Error')
    } finally {
      setAdding(false)
    }
  }

  async function handleSaveName(id: string) {
    setSavingId(id)
    try {
      const res = await fetch('/api/admin/admin-profiles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, display_name: editName.trim() }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed')
      setProfiles(prev => prev.map(p => p.id === id ? { ...p, display_name: editName.trim() || null } : p))
      setEditingId(null)
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Error saving')
    } finally {
      setSavingId(null)
    }
  }


  function fmt(iso: string | null) {
    if (!iso) return '—'
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-700">
        {(['admins', 'schools', 'all', 'messages'] as Tab[]).map(t => (
          <button
            key={t}
            onClick={() => switchTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>

      {/* the sign-up card — All Users only (Kyle 2026-12-07) */}
      {tab === 'all' && stats && (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded border border-slate-200 bg-slate-200 text-center dark:border-slate-700 dark:bg-slate-700 sm:max-w-md">
          <div className="bg-white px-4 py-3 dark:bg-slate-900"><p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{stats.total.toLocaleString()}</p><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Signed-up users</p></div>
          <div className="bg-white px-4 py-3 dark:bg-slate-900"><p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{stats.last7.toLocaleString()}</p><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Sign-ups, last 7 days</p></div>
        </div>
      )}
      {delError && <p className="text-sm text-red-500">{delError}</p>}

      {/* Add Admin button / form — only on Admins tab */}
      {tab === 'admins' && (
        <div>
          {!showAdd ? (
            <button
              onClick={() => { setShowAdd(true); setAddSuccess(false); setAddError(null) }}
              className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
            >
              + Add Admin User
            </button>
          ) : (
            <form onSubmit={handleAdd} className="border border-slate-200 dark:border-slate-700 rounded p-4 max-w-sm space-y-3">
              <p className="text-sm font-semibold">Add Admin User</p>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Email <span className="text-red-500">*</span></label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="w-full border border-slate-300 dark:border-slate-600 rounded px-2 py-1.5 text-sm bg-white dark:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Display Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="Optional"
                  className="w-full border border-slate-300 dark:border-slate-600 rounded px-2 py-1.5 text-sm bg-white dark:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              {addError && <p className="text-xs text-red-500">{addError}</p>}
              {addSuccess && <p className="text-xs text-green-600">Invite sent! User added.</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={adding}
                  className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded transition-colors"
                >
                  {adding ? 'Sending…' : 'Send Invite'}
                </button>
                <button
                  type="button"
                  onClick={() => { setShowAdd(false); setAddError(null); setAddSuccess(false) }}
                  className="px-3 py-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === 'messages' && <MessageCenter />}
      {tab === 'schools' && (
        <div className="space-y-2">
          <p className="text-sm text-slate-500">Coach accounts run their own school and program from the coach area (/coach) and never get into the admin side. Invite only.</p>
          <InviteTemplate />
          {!inviting ? (
            <button onClick={() => { setInviting(true); setInviteMsg(null) }} className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded">+ Invite a coach</button>
          ) : (
            <div className="space-y-2 border border-slate-200 p-3">
              <input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="Coach's email" className="w-72 border border-slate-300 px-2 py-1 text-sm" />
              <SchoolPicker action="Send invite" onCancel={() => setInviting(false)} onPick={async (schoolId, programs) => {
                const r = await fetch('/api/admin/admin-profiles/school-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: inviteEmail, school_id: schoolId, programs }) })
                const j = await r.json().catch(() => ({}))
                if (!r.ok) return j.error ?? 'Couldn’t invite'
                setInviting(false); setInviteEmail('')
                setInviteMsg(j.invited ? 'Invite sent: they set a password and land in their coach area.' : 'That email already had an account: it’s now a coach account (no email sent).')
                await load(tab); return null
              }} />
            </div>
          )}
          {inviteMsg && <p className="text-sm text-green-700">{inviteMsg}</p>}
        </div>
      )}

      {/* Table */}
      {tab === 'messages' ? null : loading ? (
        <p className="text-slate-400 text-sm">Loading…</p>
      ) : error ? (
        <p className="text-red-400 text-sm">{error}</p>
      ) : profiles.length === 0 ? (
        <p className="text-slate-400 text-sm">No users found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700">
                <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">Display Name</th>
                <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">Username</th>
                <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">Email</th>
                {tab === 'schools' && <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">School</th>}
                <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">Last Sign-in</th>
                <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">Created</th>
                <th className="px-3 py-1 text-left font-semibold text-slate-600 dark:text-slate-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {profiles.map(p => (
                <Fragment key={p.id}>
                <tr>
                  <td className="px-3 py-1 text-slate-800 dark:text-slate-200">
                    {editingId === p.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          autoFocus
                          type="text"
                          value={editName}
                          onChange={e => setEditName(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') handleSaveName(p.id); if (e.key === 'Escape') setEditingId(null) }}
                          className="border border-slate-300 dark:border-slate-600 rounded px-2 py-0.5 text-sm bg-white dark:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 w-36"
                        />
                        <button
                          onClick={() => handleSaveName(p.id)}
                          disabled={savingId === p.id}
                          className="px-1.5 py-0.5 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded"
                        >
                          {savingId === p.id ? '…' : 'Save'}
                        </button>
                        <button onClick={() => setEditingId(null)} className="text-xs text-slate-400 hover:text-slate-600 px-1">✕</button>
                      </div>
                    ) : (
                      <button
                        onClick={() => { setEditingId(p.id); setEditName(p.display_name ?? '') }}
                        className="text-left hover:underline hover:text-blue-600 transition-colors"
                      >
                        {p.display_name ?? <span className="text-slate-400 italic">— click to set</span>}
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-1 text-slate-700 dark:text-slate-300">{p.username ?? <span className="text-slate-400">—</span>}</td>
                  <td className="px-3 py-1 text-slate-700 dark:text-slate-300 font-mono text-xs">
                    {p.email ?? '—'}
                  </td>
                  {tab === 'schools' && (
                    <td className="px-3 py-1 text-slate-700">
                      {(p.access ?? []).length ? Object.entries((p.access ?? []).reduce<Record<string, string[]>>((m, a) => { (m[a.school] ??= []).push(PROGRAM[a.program] ?? a.program); return m }, {}))
                        .map(([school, progs]) => <div key={school}>{school} · {progs.join(', ')}</div>) : <span className="text-slate-400">No school</span>}
                      {(p.access ?? []).map(a => <a key={`${a.school_id}${a.program}`} href={`/coach/${a.school_id}/${a.program === 'F' ? 'girls' : 'boys'}`} className="mr-2 text-xs text-blue-700 underline">Open {PROGRAM[a.program]?.toLowerCase()} coach area</a>)}
                    </td>
                  )}
                  <td className="px-3 py-1 text-slate-600 dark:text-slate-400">{fmt(p.last_sign_in)}</td>
                  <td className="px-3 py-1 text-slate-600 dark:text-slate-400">{fmt(p.created_at)}</td>
                  <td className="px-3 py-1">
                    <div className="flex items-center gap-2">
                      {tab === 'all' && (
                        <button onClick={() => setSchoolFor(schoolFor === p.id ? null : p.id)} className="whitespace-nowrap rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50">Make school account</button>
                      )}
                      {tab === 'schools' && (
                        <button onClick={async () => {
                          if (!confirm(`Make ${p.email ?? 'this account'} a user again? Its school access is removed.`)) return
                          const r = await fetch('/api/admin/admin-profiles/school-access', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: p.id }) })
                          const j = await r.json().catch(() => ({}))
                          if (!r.ok) alert(j.error ?? 'Couldn’t change it'); else await load(tab)
                        }} className="whitespace-nowrap rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50">Make user</button>
                      )}
                      {/* delete: an account, or a school invite (Kyle 2026-12-11: "let me delete a school invite email") */}
                      {(tab === 'all' || tab === 'schools') && p.role !== 'admin' && (
                        <button onClick={() => { setDelError(null); setDelStep(st => (st[p.id] ? (() => { const n = { ...st }; delete n[p.id]; return n })() : { ...st, [p.id]: 1 })) }} title="Delete this account" className={`px-1.5 text-sm font-bold ${delStep[p.id] ? 'text-red-600' : 'text-slate-400 hover:text-red-600'}`}>✕</button>
                      )}
                      {p.email && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleReset(p.email!)}
                            disabled={resetting === p.email}
                            className="px-2 py-0.5 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded transition-colors"
                          >
                            {resetting === p.email ? 'Sending…' : 'Reset Password'}
                          </button>
                          {resetDone[p.email] && (
                            <span className="text-xs text-green-600 dark:text-green-400">Email sent.</span>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
                {tab === 'all' && schoolFor === p.id && (
                  <tr className="bg-slate-50">
                    <td colSpan={6} className="px-3 py-2">
                      <SchoolPicker onCancel={() => setSchoolFor(null)} onPick={async (schoolId, programs) => {
                        const r = await fetch('/api/admin/admin-profiles/school-access', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: p.id, school_id: schoolId, programs }) })
                        const j = await r.json().catch(() => ({}))
                        if (!r.ok) return j.error ?? 'Couldn’t set it up'
                        setSchoolFor(null); await load(tab); return null
                      }} />
                    </td>
                  </tr>
                )}
                {/* the delete confirmation on its own line under the row (Kyle 2026-12-07: a long email pushed it off the screen) */}
                {(tab === 'all' || tab === 'schools') && delStep[p.id] && (
                  <tr className="bg-red-50 dark:bg-red-950/30">
                    <td colSpan={7} className="px-3 py-1.5 text-xs">
                      {delStep[p.id] === 1 ? (
                        <span className="flex flex-wrap items-center gap-2"><span className="text-red-700">Delete <b className="break-all">{p.email ?? p.display_name ?? 'this account'}</b>? Are you sure?</span>
                          <button onClick={() => setDelStep(st => ({ ...st, [p.id]: 2 }))} className="rounded bg-red-600 px-2 py-0.5 text-white">Yes</button>
                          <button onClick={() => setDelStep(st => { const n = { ...st }; delete n[p.id]; return n })} className="px-1 text-slate-500 underline">No</button></span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-red-700">Are you sure, sure? It’s deleted for good.</span>
                          <button disabled={deleting === p.id} onClick={async () => {
                            setDeleting(p.id); setDelError(null)
                            const r = await fetch('/api/admin/admin-profiles', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id }) })
                            const j = await r.json().catch(() => ({}))
                            setDeleting(null); setDelStep(st => { const n = { ...st }; delete n[p.id]; return n })
                            if (!r.ok) setDelError(j.error ?? 'Couldn’t delete'); else await load(tab)
                          }} className="rounded bg-red-700 px-2 py-0.5 font-semibold text-white disabled:opacity-50">{deleting === p.id ? 'Deleting…' : 'Yes — delete'}</button>
                          <button onClick={() => setDelStep(st => { const n = { ...st }; delete n[p.id]; return n })} className="px-1 text-slate-500 underline">No</button></span>
                      )}
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
