'use client'
// School Contacts (Kyle 2026-12-11, Admin Settings, universal: boys, girls, youth later). Step 1 of the School Partner
// Program (docs/plans/school_partner_program.md): every school with an active program, its AD (name, email, phone) and
// each program's coach, so every AD and coach can be invited to register the school. A co-op's member school shows a
// combined slot with the co-op's coach; its AD is its own. Click a value to edit it (Enter saves, Esc cancels). The
// mark next to a value says where it came from: AI (found by AI, unchecked), Staff (sourced by the team), ✓ confirmed;
// click the mark to confirm it. Media Contact on/off per program.
import { useEffect, useMemo, useState } from 'react'
import type { ContactRow, Program, ProgramSlot, Source } from '@/lib/schoolContacts'

const PROG_LABEL: Record<Program, string> = { M: 'Boys', F: 'Girls' }
type Missing = '' | 'ad_email' | 'ad_phone' | 'coach_email' | 'any'
const th = 'px-3 py-1 text-left text-xs font-semibold text-slate-600 whitespace-nowrap'
const td = 'px-3 py-1 align-top text-sm'

function Mark({ source, onClick }: { source?: Source; onClick: () => void }) {
  if (!source) return null
  const look = source === 'confirmed' ? 'bg-green-100 text-green-800 border-green-300'
    : source === 'ai' ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-blue-50 text-blue-800 border-blue-200'
  const text = source === 'confirmed' ? '✓' : source === 'ai' ? 'AI' : 'Staff'
  return (
    <button onClick={onClick} title={source === 'confirmed' ? 'Confirmed (click to unconfirm)' : 'Click to mark confirmed'}
      className={`ml-1 shrink-0 rounded border px-1 text-[10px] leading-4 ${look}`}>{text}</button>
  )
}

function Cell({ value, placeholder, source, onSave, onMark, wide }: {
  value: string | null; placeholder: string; source?: Source; wide?: boolean
  onSave: (v: string) => Promise<string | null>; onMark: (s: Source) => void
}) {
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState(value ?? '')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (draft.trim() === (value ?? '')) { setEdit(false); return }
    setBusy(true)
    const e = await onSave(draft)
    setBusy(false)
    if (e) setErr(e); else { setErr(null); setEdit(false) }
  }
  if (edit) return (
    <div>
      <input autoFocus value={draft} disabled={busy} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { setDraft(value ?? ''); setErr(null); setEdit(false) } }}
        onBlur={save} className={`border border-slate-300 px-1 py-0.5 text-sm ${wide ? 'w-64' : 'w-44'}`} />
      {err && <div className="text-xs text-red-600">{err}</div>}
    </div>
  )
  return (
    <div className="flex items-start">
      <button onClick={() => { setDraft(value ?? ''); setEdit(true) }} className={`text-left ${value ? '' : 'text-slate-300 italic'} hover:underline`}>
        {value || placeholder}
      </button>
      {value && <Mark source={source} onClick={() => onMark(source === 'confirmed' ? 'staff' : 'confirmed')} />}
    </div>
  )
}

export function SchoolContactsClient() {
  const [rows, setRows] = useState<ContactRow[] | null>(null)
  const [season, setSeason] = useState('')
  const [needsMigration, setNeedsMigration] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [prog, setProg] = useState<'' | Program>('')
  const [missing, setMissing] = useState<Missing>('')

  const load = () => fetch('/api/admin/school-contacts', { cache: 'no-store' }).then(r => r.json()).then(d => {
    if (d.error) { setError(d.error); return }
    setRows(d.rows); setSeason(d.season); setNeedsMigration(!!d.needsMigration)
  }).catch(e => setError(String(e)))
  useEffect(() => { load() }, [])

  const patch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/admin/school-contacts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return d.error ?? 'Couldn’t save'
    return null
  }
  // save, then refresh the list (a co-op's coach shows on every member school's row)
  const saveField = async (schoolId: number, field: string, value: string | boolean) => {
    const e = await patch({ school_id: schoolId, field, value })
    if (!e) await load()
    return e
  }
  const mark = async (schoolId: number, field: string, source: Source) => { if (!(await patch({ school_id: schoolId, field, source }))) await load() }

  const shown = useMemo(() => {
    if (!rows) return []
    const t = q.trim().toLowerCase()
    return rows.filter(r => {
      const progs = (prog ? [prog] : (['M', 'F'] as Program[])).map(p => r.programs[p]).filter(Boolean) as ProgramSlot[]
      if (prog && !progs.length) return false
      if (t && !`${r.name} ${r.county ?? ''} ${r.adName ?? ''} ${progs.map(p => `${p.coach ?? ''} ${p.coopName ?? ''}`).join(' ')}`.toLowerCase().includes(t)) return false
      if (missing === 'ad_email') return !r.adEmail
      if (missing === 'ad_phone') return !r.adPhone
      if (missing === 'coach_email') return progs.some(p => !p.coachEmail)
      if (missing === 'any') return !r.adEmail || !r.adPhone || !r.adName || progs.some(p => !p.coach || !p.coachEmail)
      return true
    })
  }, [rows, q, prog, missing])

  const stats = useMemo(() => {
    const rs = rows ?? []
    const slots = (p: Program) => rs.map(r => r.programs[p]).filter(Boolean) as ProgramSlot[]
    // a co-op's coach counts once, for the co-op's school
    const coaches = (p: Program) => slots(p).filter(s => s.kind !== 'member')
    return {
      schools: rs.length,
      adName: rs.filter(r => r.adName).length, adEmail: rs.filter(r => r.adEmail).length, adPhone: rs.filter(r => r.adPhone).length,
      prog: (['M', 'F'] as Program[]).map(p => ({ p, n: coaches(p).length, email: coaches(p).filter(s => s.coachEmail).length, media: slots(p).filter(s => s.media).length })),
    }
  }, [rows])

  const csv = () => {
    const head = ['School', 'County', 'Address', 'AD', 'AD email', 'AD phone', 'Boys program', 'Boys coach', 'Boys coach email', 'Boys media contact', 'Girls program', 'Girls coach', 'Girls coach email', 'Girls media contact']
    const slot = (s?: ProgramSlot) => s ? [s.kind === 'own' ? 'Own' : s.kind === 'coop' ? `Co-op: ${s.coopName}` : `Member of ${s.coopName}`, s.coach ?? '', s.coachEmail ?? '', s.media ? 'Yes' : ''] : ['None', '', '', '']
    const lines = [head, ...shown.map(r => [r.name, r.county ?? '', r.address ?? '', r.adName ?? '', r.adEmail ?? '', r.adPhone ?? '', ...slot(r.programs.M), ...slot(r.programs.F)])]
    const text = lines.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
    a.download = `school-contacts-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>
  if (!rows) return <div className="p-6 text-slate-500">Loading…</div>

  const progCell = (r: ContactRow, p: Program) => {
    const s = r.programs[p]
    if (!s) return <td key={p} className={`${td} text-slate-300`}>No program</td>
    const coachSrc = (f: string) => (s.kind === 'member' ? rows.find(x => x.id === s.coachSchoolId)?.sources[f] : r.sources[f]) as Source | undefined
    return (
      <td key={p} className={td}>
        {s.kind !== 'own' && (
          <div className="mb-0.5 text-[11px] leading-4">
            <span className="rounded bg-violet-100 px-1 text-violet-800">{s.kind === 'coop' ? 'Co-op' : 'Combined'}</span>{' '}
            <span className="text-slate-600">{s.coopName}</span>
            {s.partners.length > 0 && <div className="text-slate-400">with {s.partners.join(', ')}</div>}
            {s.kind === 'coop' && !s.partners.length && <div className="text-amber-600">member schools not recorded</div>}
          </div>
        )}
        <Cell value={s.coach} placeholder="+ coach" source={coachSrc(`coach_name_${p}`)}
          onSave={v => saveField(s.coachSchoolId, `coach_name_${p}`, v)} onMark={m => mark(s.coachSchoolId, `coach_name_${p}`, m)} />
        <Cell value={s.coachEmail} placeholder="+ coach email" source={coachSrc(`coach_email_${p}`)}
          onSave={v => saveField(s.coachSchoolId, `coach_email_${p}`, v)} onMark={m => mark(s.coachSchoolId, `coach_email_${p}`, m)} />
        <label className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
          <input type="checkbox" checked={s.media} onChange={e => saveField(r.id, `media_${p}`, e.target.checked)} /> Media contact
        </label>
      </td>
    )
  }

  const pct = (a: number, b: number) => `${a} of ${b}`
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">School Contacts</h1>
      <p className="mt-1 text-sm text-slate-600">
        Every school with an active program in {season}. Boys, girls (youth later). Combined schools show the co-op&apos;s coach; every school&apos;s AD is its own.
      </p>
      {needsMigration && (
        <div className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Run <code>docs/migrations/20261211_school_contacts.sql</code> in the Supabase SQL editor to turn on AD phone, Media Contact and source marks.
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <span className="border border-slate-200 px-2 py-1"><b>{stats.schools}</b> schools</span>
        <span className="border border-slate-200 px-2 py-1">AD name {pct(stats.adName, stats.schools)}</span>
        <span className="border border-slate-200 px-2 py-1">AD email {pct(stats.adEmail, stats.schools)}</span>
        <span className="border border-slate-200 px-2 py-1">AD phone {pct(stats.adPhone, stats.schools)}</span>
        {stats.prog.map(s => (
          <span key={s.p} className="border border-slate-200 px-2 py-1">{PROG_LABEL[s.p]}: {s.n} programs · coach email {pct(s.email, s.n)} · media {s.media}</span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search school, county, AD, coach" className="w-72 border border-slate-300 px-2 py-1 text-sm" />
        <div className="flex border border-slate-300 text-sm">
          {([['', 'All'], ['M', 'Boys'], ['F', 'Girls']] as const).map(([v, l]) => (
            <button key={l} onClick={() => setProg(v)} className={`px-3 py-1 ${prog === v ? 'bg-black text-white' : ''}`}>{l}</button>
          ))}
          <button disabled title="Youth programs come later" className="px-3 py-1 text-slate-300">Youth</button>
        </div>
        <select value={missing} onChange={e => setMissing(e.target.value as Missing)} className="border border-slate-300 px-2 py-1 text-sm">
          <option value="">Everything</option>
          <option value="any">Missing anything</option>
          <option value="ad_email">Missing AD email</option>
          <option value="ad_phone">Missing AD phone</option>
          <option value="coach_email">Missing coach email</option>
        </select>
        <span className="text-sm text-slate-500">{shown.length} shown</span>
        <button onClick={csv} className="ml-auto border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">Download CSV</button>
      </div>

      <div className="mt-3 overflow-x-auto border border-slate-200">
        <table className="min-w-full">
          <thead className="sticky top-0 bg-slate-50">
            <tr>
              <th className={th}>School</th><th className={th}>County</th><th className={th}>Address</th>
              <th className={th}>AD</th><th className={th}>AD email</th><th className={th}>AD phone</th>
              {(!prog || prog === 'M') && <th className={th}>Boys</th>}
              {(!prog || prog === 'F') && <th className={th}>Girls</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className={`${td} font-medium whitespace-nowrap`}>{r.name}</td>
                <td className={td}><Cell value={r.county} placeholder="+ county" source={r.sources.county} onSave={v => saveField(r.id, 'county', v)} onMark={m => mark(r.id, 'county', m)} /></td>
                <td className={td}><Cell wide value={r.address} placeholder="+ address" source={r.sources.address} onSave={v => saveField(r.id, 'address', v)} onMark={m => mark(r.id, 'address', m)} /></td>
                <td className={td}><Cell value={r.adName} placeholder="+ AD" source={r.sources.ad_name} onSave={v => saveField(r.id, 'ad_name', v)} onMark={m => mark(r.id, 'ad_name', m)} /></td>
                <td className={td}><Cell value={r.adEmail} placeholder="+ AD email" source={r.sources.ad_email} onSave={v => saveField(r.id, 'ad_email', v)} onMark={m => mark(r.id, 'ad_email', m)} /></td>
                <td className={td}>{needsMigration ? <span className="text-slate-300">—</span> : <Cell value={r.adPhone} placeholder="+ AD phone" source={r.sources.ad_phone} onSave={v => saveField(r.id, 'ad_phone', v)} onMark={m => mark(r.id, 'ad_phone', m)} />}</td>
                {(!prog || prog === 'M') && progCell(r, 'M')}
                {(!prog || prog === 'F') && progCell(r, 'F')}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
