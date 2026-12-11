'use client'
// Make school account (User Profiles → Users, Kyle 2026-12-11): pick the school and which of its programs the account
// controls. Schools come from School Contacts (every school with an active program).
import { useEffect, useMemo, useState } from 'react'
import type { ContactRow } from '@/lib/schoolContacts'

export function SchoolPicker({ onPick, onCancel, action = 'Make school account' }: { onPick: (schoolId: number, programs: ('M' | 'F')[]) => Promise<string | null>; onCancel: () => void; action?: string }) {
  const [rows, setRows] = useState<ContactRow[]>([])
  const [q, setQ] = useState('')
  const [school, setSchool] = useState<ContactRow | null>(null)
  const [progs, setProgs] = useState<('M' | 'F')[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { fetch('/api/admin/school-contacts').then(r => r.json()).then(d => setRows(d.rows ?? [])).catch(() => {}) }, [])
  const hits = useMemo(() => { const t = q.trim().toLowerCase(); return t ? rows.filter(r => r.name.toLowerCase().includes(t)).slice(0, 8) : [] }, [q, rows])
  const has = (p: 'M' | 'F') => !!school?.programs[p]
  return (
    <div className="space-y-2 text-sm">
      {!school ? (
        <div>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Find the school" className="w-64 border border-slate-300 px-2 py-1" />
          <button onClick={onCancel} className="ml-2 text-xs text-slate-500 underline">Cancel</button>
          {hits.length > 0 && (
            <div className="mt-1 w-64 border border-slate-200 bg-white">
              {hits.map(r => <button key={r.id} onClick={() => { setSchool(r); setProgs((['M', 'F'] as const).filter(p => r.programs[p])) }} className="block w-full px-2 py-1 text-left hover:bg-slate-50">{r.name}</button>)}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <b>{school.name}</b>
          {(['M', 'F'] as const).map(p => (
            <label key={p} className={`flex items-center gap-1 ${has(p) ? '' : 'text-slate-300'}`}>
              <input type="checkbox" disabled={!has(p)} checked={progs.includes(p)} onChange={e => setProgs(x => e.target.checked ? [...x, p] : x.filter(y => y !== p))} />
              {p === 'M' ? 'Boys' : 'Girls'}{!has(p) && ' (no program)'}
            </label>
          ))}
          <button disabled={busy || !progs.length} onClick={async () => { setBusy(true); setErr(await onPick(school.id, progs)); setBusy(false) }}
            className="bg-black px-3 py-1 text-xs font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : action}</button>
          <button onClick={() => { setSchool(null); setErr(null) }} className="text-xs text-slate-500 underline">Other school</button>
          <button onClick={onCancel} className="text-xs text-slate-500 underline">Cancel</button>
          {err && <span className="text-xs text-red-600">{err}</span>}
        </div>
      )}
    </div>
  )
}
