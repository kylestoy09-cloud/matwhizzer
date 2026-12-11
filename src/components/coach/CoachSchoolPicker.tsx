'use client'
// Admin preview of the coach area: pick a school and program (schools from School Contacts).
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { ContactRow } from '@/lib/schoolContacts'

export function CoachSchoolPicker() {
  const [rows, setRows] = useState<ContactRow[]>([])
  const [q, setQ] = useState('')
  useEffect(() => { fetch('/api/admin/school-contacts').then(r => r.json()).then(d => setRows(d.rows ?? [])).catch(() => {}) }, [])
  const hits = useMemo(() => { const t = q.trim().toLowerCase(); return t ? rows.filter(r => r.name.toLowerCase().includes(t)).slice(0, 10) : [] }, [q, rows])
  return (
    <div className="mt-4">
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Find a school" className="w-full border border-slate-300 px-3 py-2" />
      <div className="mt-2 space-y-1">
        {hits.map(r => (
          <div key={r.id} className="flex items-center gap-3 border border-slate-200 bg-white px-3 py-2 text-sm">
            <span className="flex-1 font-medium">{r.name}</span>
            {r.programs.M?.kind !== 'member' && r.programs.M && <Link href={`/coach/${r.id}/boys`} className="text-blue-700 underline">Boys</Link>}
            {r.programs.F?.kind !== 'member' && r.programs.F && <Link href={`/coach/${r.id}/girls`} className="text-blue-700 underline">Girls</Link>}
          </div>
        ))}
      </div>
    </div>
  )
}
