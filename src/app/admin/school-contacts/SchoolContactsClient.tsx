'use client'
// School Contacts (Kyle 2026-12-11, Admin Settings, universal: boys, girls, youth later). Step 1 of the School Partner
// Program (docs/plans/school_partner_program.md): every school with an active program, its AD and each program's
// coach, so every AD and coach can be invited to register the school. Laid out as a spreadsheet (Kyle: "make the
// school contact page more of a spreadsheet - address should get 3 columns ... media contact column after each
// coaches email ... same with whizzer account"). A co-op's member school shows the co-op's coach; its AD is its own.
// Click a cell to edit it (Enter or Tab saves, Esc cancels). Yellow = found by AI, not checked yet; click its ✓ to
// confirm it. Typed values count as staff-sourced. ✉ next to an email opens a Gmail draft in the admin's own Gmail
// (to, subject and body filled from the Coach or AD template); review and send it there (Kyle 2026-12-11).
import { useEffect, useMemo, useState } from 'react'
import type { ContactRow, Program, ProgramSlot, Source } from '@/lib/schoolContacts'
import { OutreachTodo } from './OutreachTodo'
import { TournamentContacts } from './TournamentContacts'
import { composeEmail, DEFAULT_TEMPLATES, GREETING, gmailDraft, stripGreeting, type Template, type TemplateKey } from '@/lib/outreach'

const PROG_LABEL: Record<Program, string> = { M: 'Boys', F: 'Girls' }
type Missing = '' | 'ad_email' | 'ad_phone' | 'coach_email' | 'any' | 'not_emailed' | 'not_reached' | 'by_email' | 'by_social'
type LogRow = { id: number; school_id: number; program: Program | null; role: 'ad' | 'coach'; email: string; drafted_at: string }
/** ✉ on a filled email cell: opens the Gmail draft; once opened, the day it was last opened (× removes that mark) */
type Mail = { open: () => void; last: LogRow | null; clear: (id: number) => void }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })
const cell = 'border border-slate-200 px-2 py-0.5 align-middle text-[13px] whitespace-nowrap'
const head = 'border border-slate-300 bg-slate-100 px-2 py-1 text-left text-xs font-semibold text-slate-700 whitespace-nowrap'

/** an empty cell's Google search (Kyle 2026-12-11: "give me a link to google that cells contents - ie - coach email -
 *  the link will google - Collingswood Wrestling Coach Dechlan Moody email") */
const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q.replace(/\s+/g, ' ').trim())}`

function Cell({ value, source, onSave, onMark, w = 'min-w-[9rem]', search, mail }: {
  value: string | null; source?: Source; w?: string; search?: string; mail?: Mail
  onSave: (v: string) => Promise<string | null>; onMark: (s: Source) => void
}) {
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState(value ?? '')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (draft.trim() === (value ?? '')) { setEdit(false); setErr(null); return }
    setBusy(true)
    const e = await onSave(draft)
    setBusy(false)
    if (e) setErr(e); else { setErr(null); setEdit(false) }
  }
  const ai = value && source === 'ai'
  return (
    <td className={`${cell} ${w} ${ai ? 'bg-amber-50' : ''} ${edit ? 'p-0' : 'cursor-text hover:bg-sky-50'}`}
      onClick={() => { if (!edit && (value || !search)) { setDraft(value ?? ''); setEdit(true) } }} title={err ?? (ai ? 'Found by AI — not checked yet' : source === 'confirmed' ? 'Confirmed' : undefined)}>
      {edit ? (
        <input autoFocus value={draft} disabled={busy} onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Tab') save(); if (e.key === 'Escape') { setDraft(value ?? ''); setErr(null); setEdit(false) } }}
          onBlur={save} className={`w-full px-2 py-0.5 text-[13px] outline outline-2 ${err ? 'outline-red-500' : 'outline-sky-500'}`} />
      ) : (
        <span className="flex items-center gap-1">
          {/* empty: a Google link for what goes here, and × to paste instead; leaving it empty brings the link back */}
          {!value && search && <>
            <a href={google(search)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title={search}
              className="rounded border border-sky-200 bg-sky-50 px-1 text-[11px] leading-4 text-sky-700 hover:bg-sky-100">Google</a>
            <button onClick={e => { e.stopPropagation(); setDraft(''); setEdit(true) }} title="Paste a value instead"
              className="rounded border border-slate-200 px-1 text-[11px] leading-4 text-slate-500 hover:bg-slate-100">×</button>
          </>}
          {value && mail && (
            <button onClick={e => { e.stopPropagation(); mail.open() }} title="Open a Gmail draft to this address"
              className="rounded border border-sky-300 bg-sky-50 px-1 text-[11px] leading-4 text-sky-700 hover:bg-sky-100">✉</button>
          )}
          <span>{value ?? ''}</span>
          {value && mail?.last && (
            <span className="rounded bg-green-100 px-1 text-[10px] leading-4 text-green-800" title={`Draft opened ${new Date(mail.last.drafted_at).toLocaleString()}`}>
              emailed {day(mail.last.drafted_at)}
              <button onClick={e => { e.stopPropagation(); mail.clear(mail.last!.id) }} title="Not sent — remove this mark" className="ml-1 text-green-900">×</button>
            </span>
          )}
          {ai && <button onClick={e => { e.stopPropagation(); onMark('confirmed') }} title="Mark confirmed" className="ml-auto rounded border border-amber-300 px-1 text-[10px] leading-4 text-amber-800 hover:bg-amber-100">✓</button>}
          {value && source === 'confirmed' && <button onClick={e => { e.stopPropagation(); onMark('staff') }} title="Confirmed (click to undo)" className="ml-auto text-[11px] text-green-700">✓</button>}
        </span>
      )}
      {err && edit && <div className="px-2 text-[11px] text-red-600">{err}</div>}
    </td>
  )
}

function Check({ on, onChange, title }: { on: boolean; onChange: (v: boolean) => void; title: string }) {
  return (
    <td className={`${cell} text-center ${on ? 'bg-green-50' : ''}`} title={title}>
      <input type="checkbox" checked={on} title={title} onChange={e => onChange(e.target.checked)} />
    </td>
  )
}

export function SchoolContactsClient() {
  const [rows, setRows] = useState<ContactRow[] | null>(null)
  const [season, setSeason] = useState('')
  const [needsMigration, setNeedsMigration] = useState(false)
  const [needsSocial, setNeedsSocial] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [prog, setProg] = useState<'' | Program>('')
  const [missing, setMissing] = useState<Missing>('')
  const [me, setMe] = useState<string | null>(null)
  const [templates, setTemplates] = useState<Record<TemplateKey, Template>>(DEFAULT_TEMPLATES)
  const [log, setLog] = useState<LogRow[]>([])
  const [outreachReady, setOutreachReady] = useState(true)
  // Contacts (the table) or To do (Kyle 2026-12-11: the scroll-down email list)
  const [view, setView] = useState<'contacts' | 'todo' | 'tournaments'>('contacts')
  // ?tab=tournaments (the link on a tournament's Overview) opens that tab
  useEffect(() => { const t = new URLSearchParams(window.location.search).get('tab'); if (t === 'tournaments' || t === 'todo') setView(t) }, [])
  const [showTemplates, setShowTemplates] = useState(false)
  useEffect(() => {
    fetch('/api/admin/school-contacts/outreach', { cache: 'no-store' }).then(r => r.json()).then(d => {
      if (d.error) return
      setMe(d.me); setTemplates(d.templates); setLog(d.log); setOutreachReady(!d.needsMigration)
    }).catch(() => {})
  }, [view])   // back from To do: the emailed marks catch up
  // newest draft per contact: school + role + program + address
  const lastSent = useMemo(() => {
    const m = new Map<string, LogRow>()
    for (const l of log) { const k = `${l.school_id}:${l.role}:${l.program ?? ''}:${l.email}`; if (!m.has(k)) m.set(k, l) }
    return m
  }, [log])
  const mailFor = (schoolId: number, role: 'ad' | 'coach', program: Program | null, email: string | null, name: string | null, school: string): Mail | undefined => {
    if (!email) return undefined
    return {
      last: lastSent.get(`${schoolId}:${role}:${program ?? ''}:${email.toLowerCase()}`) ?? null,
      open: () => {
        const t = templates[role]
        const f = { name, school, program }
        // open first (a popup blocker allows it only straight from the click), then log it
        window.open(gmailDraft({ from: me, to: email, ...composeEmail(role, t, f) }), '_blank', 'noopener')
        if (!outreachReady) return
        fetch('/api/admin/school-contacts/outreach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school_id: schoolId, program, role, email }) })
          .then(r => r.json()).then(d => { if (d.row) setLog(l => [d.row, ...l]) }).catch(() => {})
      },
      clear: id => {
        fetch(`/api/admin/school-contacts/outreach?id=${id}`, { method: 'DELETE' }).then(r => { if (r.ok) setLog(l => l.filter(x => x.id !== id)) })
      },
    }
  }
  // the Emailed check (Kyle 2026-12-12): a coach counts as emailed once any email to them is on the log, whether the
  // draft was opened here (✉, To do) or the box was checked by hand for an email sent elsewhere
  const coachEmailed = useMemo(() => { const m = new Map<string, LogRow>(); for (const l of log) if (l.role === 'coach' && l.program) { const k = `${l.school_id}:${l.program}`; if (!m.has(k)) m.set(k, l) } return m }, [log])
  const setCoachEmailed = (schoolId: number, p: Program, email: string | null, on: boolean) => {
    if (!outreachReady) return
    if (on) fetch('/api/admin/school-contacts/outreach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ school_id: schoolId, program: p, role: 'coach', email: email ?? '', manual: true }) })
      .then(r => r.json()).then(d => { if (d.row) setLog(l => [d.row, ...l]) }).catch(() => {})
    else fetch(`/api/admin/school-contacts/outreach?school_id=${schoolId}&program=${p}`, { method: 'DELETE' })
      .then(r => { if (r.ok) setLog(l => l.filter(x => !(x.role === 'coach' && x.school_id === schoolId && x.program === p))) })
  }
  const emailed = (schoolId: number, role: 'ad' | 'coach', program: Program | null, email: string | null) =>
    !!email && lastSent.has(`${schoolId}:${role}:${program ?? ''}:${email.toLowerCase()}`)

  const load = () => fetch('/api/admin/school-contacts', { cache: 'no-store' }).then(r => r.json()).then(d => {
    if (d.error) { setError(d.error); return }
    setRows(d.rows); setSeason(d.season); setNeedsMigration(!!d.needsMigration); setNeedsSocial(!!d.needsSocial)
  }).catch(e => setError(String(e)))
  useEffect(() => { load() }, [])

  const patch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/admin/school-contacts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    return r.ok ? null : (d.error ?? 'Couldn’t save')
  }
  // save, then refresh the list (a co-op's coach shows on every member school's row)
  const saveField = async (schoolId: number, field: string, value: string | boolean, extra?: Record<string, unknown>) => {
    const e = await patch({ school_id: schoolId, field, value, ...extra })
    if (!e) await load()
    return e
  }
  const mark = async (schoolId: number, field: string, source: Source) => { if (!(await patch({ school_id: schoolId, field, source }))) await load() }

  const progs: Program[] = prog ? [prog] : ['M', 'F']
  const shown = useMemo(() => {
    if (!rows) return []
    const t = q.trim().toLowerCase()
    return rows.filter(r => {
      const slots = progs.map(p => r.programs[p]).filter(Boolean) as ProgramSlot[]
      if (prog && !slots.length) return false
      if (t && !`${r.name} ${r.county ?? ''} ${r.town ?? ''} ${r.adName ?? ''} ${slots.map(p => `${p.coach ?? ''} ${p.coopName ?? ''}`).join(' ')}`.toLowerCase().includes(t)) return false
      if (missing === 'ad_email') return !r.adEmail
      if (missing === 'ad_phone') return !r.adPhone
      if (missing === 'coach_email') return slots.some(p => !p.coachEmail)
      if (missing === 'not_emailed') return (!!r.adEmail && !emailed(r.id, 'ad', null, r.adEmail))
        || progs.some(p => { const sl = r.programs[p]; return !!sl && sl.kind !== 'member' && !!sl.coachEmail && !emailed(sl.coachSchoolId, 'coach', p, sl.coachEmail) })
      // coaches by how they were reached (Kyle 2026-12-12): by email (a draft opened), by socials (the check), or not yet.
      // A co-op's coach is looked at on the co-op's own row.
      const coachSlots = progs.map(p => ({ p, sl: r.programs[p] })).filter((x): x is { p: Program; sl: ProgramSlot } => !!x.sl && x.sl.kind !== 'member')
      const byEmail = (x: { p: Program; sl: ProgramSlot }) => coachEmailed.has(`${x.sl.coachSchoolId}:${x.p}`)
      if (missing === 'not_reached') return coachSlots.some(x => !x.sl.social && !byEmail(x))
      if (missing === 'by_email') return coachSlots.some(byEmail)
      if (missing === 'by_social') return coachSlots.some(x => x.sl.social)
      if (missing === 'any') return !r.adEmail || !r.adPhone || !r.adName || !r.street || !r.town || !r.zip || slots.some(p => !p.coach || !p.coachEmail)
      return true
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, prog, missing, lastSent, coachEmailed])

  const stats = useMemo(() => {
    const rs = rows ?? []
    const slots = (p: Program) => rs.map(r => r.programs[p]).filter(Boolean) as ProgramSlot[]
    const coaches = (p: Program) => slots(p).filter(s => s.kind !== 'member')   // a co-op's coach counts once
    return {
      schools: rs.length,
      adName: rs.filter(r => r.adName).length, adEmail: rs.filter(r => r.adEmail).length, adPhone: rs.filter(r => r.adPhone).length,
      prog: (['M', 'F'] as Program[]).map(p => ({ p, n: coaches(p).length, email: coaches(p).filter(s => s.coachEmail).length,
        social: coaches(p).filter(s => s.social).length, media: slots(p).filter(s => s.media).length, whizzer: slots(p).filter(s => s.whizzer).length, partner: coaches(p).filter(s => s.partner).length })),
    }
  }, [rows])

  const csv = () => {
    const head = ['School', 'County', 'Street', 'Town', 'Zip', 'AD', 'AD email', 'AD phone',
      ...progs.flatMap(p => [`${PROG_LABEL[p]} co-op`, `${PROG_LABEL[p]} coach`, `${PROG_LABEL[p]} coach email`, `${PROG_LABEL[p]} coach emailed`, `${PROG_LABEL[p]} socials`, `${PROG_LABEL[p]} media contact`, `${PROG_LABEL[p]} Whizzer account`, `${PROG_LABEL[p]} partner`])]
    const slot = (p: Program, s?: ProgramSlot) => s ? [s.kind === 'own' ? '' : `${s.kind === 'coop' ? 'Co-op' : 'Combined'}: ${s.coopName}`, s.coach ?? '', s.coachEmail ?? '', coachEmailed.has(`${s.coachSchoolId}:${p}`) ? `Yes (${day(coachEmailed.get(`${s.coachSchoolId}:${p}`)!.drafted_at)})` : '', s.social ? `Yes${s.socialAt ? ` (${day(s.socialAt)})` : ''}` : '', s.media ? 'Yes' : '', s.whizzer ? 'Yes' : '', s.partner ? (s.partnerVia === 'login' ? 'Yes (logged in)' : 'Yes (media contact)') : ''] : ['No program', '', '', '', '', '', '', '']
    const lines = [head, ...shown.map(r => [r.name, r.county ?? '', r.street ?? '', r.town ?? '', r.zip ?? '', r.adName ?? '', r.adEmail ?? '', r.adPhone ?? '', ...progs.flatMap(p => slot(p, r.programs[p]))])]
    const text = lines.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
    a.download = `school-contacts-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  if (error) return <div className="p-6 text-red-600">{error}</div>
  if (!rows) return <div className="p-6 text-slate-500">Loading…</div>

  const progCells = (r: ContactRow, p: Program) => {
    const s = r.programs[p]
    if (!s) return [<td key={`${p}-none`} colSpan={8} className={`${cell} bg-slate-50 text-slate-400`}>No program</td>]
    // a member school's coach is the co-op's (saved on the co-op's school)
    const src = (f: string) => (s.kind === 'member' ? rows.find(x => x.id === s.coachSchoolId)?.sources[f] : r.sources[f]) as Source | undefined
    const team = `${s.kind === 'own' ? r.name : s.coopName ?? r.name} ${p === 'F' ? 'Girls ' : ''}Wrestling`
    const coopTitle = s.kind === 'own' ? undefined : `${s.coopName}${s.partners.length ? ` — with ${s.partners.join(', ')}` : ''}`
    return [
      <td key={`${p}-coop`} className={`${cell} min-w-[6rem]`} title={coopTitle}>
        {s.kind === 'coop' && <span className="rounded bg-violet-100 px-1 text-[11px] text-violet-800">Co-op</span>}
        {s.kind === 'member' && <span className="rounded bg-violet-100 px-1 text-[11px] text-violet-800">Combined</span>}
        {s.kind !== 'own' && <span className="ml-1 text-[11px] text-slate-600">{s.coopName}</span>}
        {s.kind === 'coop' && !s.partners.length && <span className="ml-1 text-[11px] text-amber-600" title="The other schools in this co-op aren't recorded">⚠</span>}
      </td>,
      <Cell key={`${p}-coach`} search={`${team} Head Coach`} value={s.coach} source={src(`coach_name_${p}`)} onSave={v => saveField(s.coachSchoolId, `coach_name_${p}`, v)} onMark={m => mark(s.coachSchoolId, `coach_name_${p}`, m)} />,
      <Cell key={`${p}-email`} w="min-w-[13rem]" mail={s.kind === 'member' ? undefined : mailFor(s.coachSchoolId, 'coach', p, s.coachEmail, s.coach, s.kind === 'own' ? r.name : s.coopName ?? r.name)} search={`${team} Coach ${s.coach ?? ''} email`} value={s.coachEmail} source={src(`coach_email_${p}`)} onSave={v => saveField(s.coachSchoolId, `coach_email_${p}`, v)} onMark={m => mark(s.coachSchoolId, `coach_email_${p}`, m)} />,
      // emailed (Kyle 2026-12-12): checked by ✉ / To do, or by hand for an email sent elsewhere; the coach's, so a co-op's
      // is one check shown on every member row
      (() => { const em = coachEmailed.get(`${s.coachSchoolId}:${p}`); return (
        <td key={`${p}-emailed`} className={`${cell} text-center ${em ? 'bg-green-50' : ''}`}
          title={!outreachReady ? 'Run the outreach migration to turn this on' : em ? `${PROG_LABEL[p]} coach emailed ${new Date(em.drafted_at).toLocaleDateString()}${em.email === 'manual' ? ' (checked by hand)' : ` (${em.email})`}` : `Check when the ${PROG_LABEL[p].toLowerCase()} coach has been emailed`}>
          <input type="checkbox" checked={!!em} disabled={!outreachReady} onChange={e => setCoachEmailed(s.coachSchoolId, p, s.coachEmail, e.target.checked)} />
          {em && <div className="text-[10px] leading-none text-slate-500">{day(em.drafted_at)}</div>}
        </td>
      ) })(),
      // contacted on social media (Kyle 2026-12-12): the coach's, so a co-op's is one check shown on every member row
      <td key={`${p}-social`} className={`${cell} text-center ${s.social ? 'bg-green-50' : ''}`}
        title={needsSocial ? 'Run the 2026-12-12 migration to turn this on' : s.social ? `${PROG_LABEL[p]} coach contacted on social media${s.socialAt ? ` ${new Date(s.socialAt).toLocaleDateString()}` : ''}` : `Check when the ${PROG_LABEL[p].toLowerCase()} coach has been contacted on social media`}>
        <input type="checkbox" checked={s.social} disabled={needsSocial} onChange={e => saveField(s.coachSchoolId, `social_${p}`, e.target.checked)} />
        {s.social && s.socialAt && <div className="text-[10px] leading-none text-slate-500">{day(s.socialAt)}</div>}
      </td>,
      <Check key={`${p}-media`} on={s.media} title={`${PROG_LABEL[p]} media contact`} onChange={v => saveField(r.id, `media_${p}`, v, { partner_school: s.coachSchoolId })} />,
      <Check key={`${p}-whizzer`} on={s.whizzer} title={`${PROG_LABEL[p]} Whizzer account`} onChange={v => saveField(r.id, `whizzer_${p}`, v)} />,
      // partner (Kyle 2026-12-11): marked when the coach logs in, or by checking Media contact (results come by email).
      // Shown only; a co-op's is the co-op's school's.
      <td key={`${p}-partner`} className={`${cell} text-center ${s.partner ? 'bg-green-50' : ''}`}
        title={s.partner ? `${PROG_LABEL[p]} partner since ${s.partnerSince ? new Date(s.partnerSince).toLocaleDateString() : '?'} (${s.partnerVia === 'login' ? 'logged in' : 'media contact'})` : 'Becomes a partner when the coach logs in or Media contact is checked'}>
        {s.partner ? <><span className="text-green-700">✓</span><div className="text-[10px] leading-none text-slate-500">{s.partnerVia === 'login' ? 'login' : 'media'}</div></> : ''}
      </td>,
    ]
  }

  const pct = (a: number, b: number) => `${a} of ${b}`
  const sticky = 'sticky left-0 z-10 bg-white'
  // To do (Kyle 2026-12-11): the scroll-down email list, with To do / Completed
  // Tournament contacts (Kyle 2026-12-13): each tournament's director, and the email to all of them
  if (view === 'tournaments') return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">School Contacts</h1>
      <div className="mt-3 flex border-b border-slate-300 text-sm">
        {([['contacts', 'Contacts'], ['todo', 'To do'], ['tournaments', 'Tournament contacts']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={`-mb-px border-b-2 px-4 py-1.5 ${view === k ? 'border-black font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      {showTemplates && <Templates start="tournament" templates={templates} sample={rows.find(r => r.programs.M?.coach && r.adName) ?? rows[0]} canSave={outreachReady}
        onSaved={(k, t) => { setTemplates(x => ({ ...x, [k]: t })); setShowTemplates(false) }} />}
      <TournamentContacts me={me} templates={templates} onTemplates={() => setShowTemplates(v => !v)} />
    </div>
  )
  if (view === 'todo') return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">School Contacts</h1>
      <div className="mt-3 flex border-b border-slate-300 text-sm">
        {([['contacts', 'Contacts'], ['todo', 'To do'], ['tournaments', 'Tournament contacts']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={`-mb-px border-b-2 px-4 py-1.5 ${view === k ? 'border-black font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      {/* the templates live on To do only and fold away once saved (Kyle 2026-12-11) */}
      {showTemplates && <Templates templates={templates} sample={rows.find(r => r.programs.M?.coach && r.adName) ?? rows[0]} canSave={outreachReady}
        onSaved={(k, t) => { setTemplates(x => ({ ...x, [k]: t })); setShowTemplates(false) }} />}
      <OutreachTodo me={me} templates={templates} onTemplates={() => setShowTemplates(v => !v)} />
    </div>
  )
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">School Contacts</h1>
      <div className="mt-3 flex border-b border-slate-300 text-sm">
        {([['contacts', 'Contacts'], ['todo', 'To do'], ['tournaments', 'Tournament contacts']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={`-mb-px border-b-2 px-4 py-1.5 ${view === k ? 'border-black font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Every school with an active program in {season}. Combined schools show the co-op&apos;s coach; every school&apos;s AD is its own.
        <span className="ml-2 inline-block bg-amber-50 px-1 border border-amber-200">yellow</span> = found by AI, not checked yet (✓ to confirm).
      </p>
      {needsMigration && (
        <div className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Run <code>docs/migrations/20261211_school_contacts_address_whizzer.sql</code> in the Supabase SQL editor to save addresses in three parts and turn on the Whizzer Account column.
        </div>
      )}

      {needsSocial && (
        <div className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Run <code>docs/migrations/20261212_school_contacts_social.sql</code> in the Supabase SQL editor to turn on the Socials column.
        </div>
      )}

      {!outreachReady && (
        <div className="mt-3 border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Run <code>docs/migrations/20261211_school_outreach.sql</code> in the Supabase SQL editor to save templates and keep track of who has been emailed. ✉ already opens drafts (with the starting templates).
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <span className="border border-slate-200 px-2 py-1"><b>{stats.schools}</b> schools</span>
        <span className="border border-slate-200 px-2 py-1">AD name {pct(stats.adName, stats.schools)}</span>
        <span className="border border-slate-200 px-2 py-1">AD email {pct(stats.adEmail, stats.schools)}</span>
        <span className="border border-slate-200 px-2 py-1">AD phone {pct(stats.adPhone, stats.schools)}</span>
        <span className="border border-slate-200 px-2 py-1">Emailed: {new Set(log.map(l => `${l.school_id}:${l.role}:${l.program ?? ''}`)).size} contacts</span>
        {stats.prog.map(s => (
          <span key={s.p} className="border border-slate-200 px-2 py-1">{PROG_LABEL[s.p]}: {s.n} programs · coach email {pct(s.email, s.n)} · socials {s.social} · media {s.media} · Whizzer {s.whizzer} · partners {s.partner}</span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search school, town, county, AD, coach" className="w-72 border border-slate-300 px-2 py-1 text-sm" />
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
          <option value="not_emailed">Has an email, not emailed yet</option>
          <option value="not_reached">Coach not reached yet (no email, no socials)</option>
          <option value="by_email">Coach reached by email</option>
          <option value="by_social">Coach reached by socials</option>
        </select>
        <span className="text-sm text-slate-500">{shown.length} shown</span>

        <button onClick={csv} className="ml-auto border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">Download CSV</button>
      </div>

      <div className="mt-3 max-h-[75vh] overflow-auto border border-slate-300">
        <table className="border-collapse">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className={`${head} ${sticky} bg-slate-100`} rowSpan={2}>School</th>
              <th className={head} rowSpan={2}>County</th>
              <th className={`${head} text-center`} colSpan={3}>Address</th>
              <th className={`${head} text-center`} colSpan={3}>Athletic Director</th>
              {progs.map(p => <th key={p} className={`${head} text-center`} colSpan={8}>{PROG_LABEL[p]}</th>)}
            </tr>
            <tr>
              <th className={head}>Street</th><th className={head}>Town</th><th className={head}>Zip</th>
              <th className={head}>Name</th><th className={head}>Email</th><th className={head}>Phone</th>
              {progs.flatMap(p => [
                <th key={`${p}c`} className={head}>Co-op</th>, <th key={`${p}n`} className={head}>Coach</th>, <th key={`${p}e`} className={head}>Coach email</th>, <th key={`${p}x`} className={head} title="The coach was emailed">Emailed</th>, <th key={`${p}s`} className={head} title="The coach was contacted on social media">Socials</th>,
                <th key={`${p}m`} className={head}>Media contact</th>, <th key={`${p}w`} className={head}>Whizzer account</th>, <th key={`${p}p`} className={head}>Partner</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id}>
                <td className={`${cell} ${sticky} font-medium`}>{r.name}</td>
                <Cell w="min-w-[7rem]" search={`${r.name} High School ${r.town ?? ''} NJ county`} value={r.county} source={r.sources.county} onSave={v => saveField(r.id, 'county', v)} onMark={m => mark(r.id, 'county', m)} />
                <Cell w="min-w-[13rem]" search={`${r.name} High School NJ address`} value={r.street} source={r.sources.street} onSave={v => saveField(r.id, 'street', v)} onMark={m => mark(r.id, 'street', m)} />
                <Cell search={`${r.name} High School NJ address`} value={r.town} source={r.sources.town} onSave={v => saveField(r.id, 'town', v)} onMark={m => mark(r.id, 'town', m)} />
                <Cell w="min-w-[4rem]" search={`${r.name} High School NJ zip code`} value={r.zip} source={r.sources.zip} onSave={v => saveField(r.id, 'zip', v)} onMark={m => mark(r.id, 'zip', m)} />
                <Cell search={`${r.name} High School NJ Athletic Director`} value={r.adName} source={r.sources.ad_name} onSave={v => saveField(r.id, 'ad_name', v)} onMark={m => mark(r.id, 'ad_name', m)} />
                <Cell w="min-w-[13rem]" mail={mailFor(r.id, 'ad', null, r.adEmail, r.adName, r.name)} search={`${r.name} High School Athletic Director ${r.adName ?? ''} email`} value={r.adEmail} source={r.sources.ad_email} onSave={v => saveField(r.id, 'ad_email', v)} onMark={m => mark(r.id, 'ad_email', m)} />
                <Cell w="min-w-[8rem]" search={`${r.name} High School Athletic Director ${r.adName ?? ''} phone`} value={r.adPhone} source={r.sources.ad_phone} onSave={v => saveField(r.id, 'ad_phone', v)} onMark={m => mark(r.id, 'ad_phone', m)} />
                {progs.flatMap(p => progCells(r, p))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** the two email templates (Kyle 2026-12-11), each with a live preview on a real school */
function Templates({ templates, sample, canSave, onSaved, start = 'coach' }: {
  templates: Record<TemplateKey, Template>; sample: ContactRow; canSave: boolean; onSaved: (k: TemplateKey, t: Template) => void; start?: TemplateKey
}) {
  const [key, setKey] = useState<TemplateKey>(start)
  const [draft, setDraft] = useState<Template>({ ...templates[start], body: stripGreeting(templates[start].body) })
  const [msg, setMsg] = useState<string | null>(null)
  // the greeting is automatic (Kyle 2026-12-11), so the editor holds what comes after it
  const pick = (k: TemplateKey) => { setKey(k); setDraft({ ...templates[k], body: stripGreeting(templates[k].body) }); setMsg(null) }
  const f = key === 'coach' ? { name: sample.programs.M?.coach ?? null, school: sample.name, program: 'M' as const } : key === 'tournament' ? { name: 'Pat Director', school: sample.name, program: null, tournament: 'Sample Holiday Tournament' } : { name: sample.adName, school: sample.name, program: null }
  const save = async () => {
    const r = await fetch('/api/admin/school-contacts/outreach', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ...draft }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setMsg(d.error ?? 'Couldn’t save'); return }
    onSaved(key, draft); setMsg('Saved')
  }
  return (
    <div className="mt-4 border border-slate-300 p-4">
      <div className="flex items-center gap-2">
        {(['coach', 'ad', 'tournament'] as const).map(k => (
          <button key={k} onClick={() => pick(k)} className={`border px-3 py-1 text-sm ${key === k ? 'border-black bg-black text-white' : 'border-slate-300'}`}>{k === 'coach' ? 'Coach email' : k === 'ad' ? 'AD email' : 'Tournament director email'}</button>
        ))}
        <span className="text-xs text-slate-500">{key === 'tournament' ? <>Fills in: {'{tournament}'} (its name) {'{first}'} {'{last}'} {'{name}'}</> : <>Fills in: {'{name}'} {'{first}'} {'{last}'} {'{school}'} {'{team}'} (e.g. Collingswood Girls Wrestling) {'{program}'}</>}</span>
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <input value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} className="w-full border border-slate-300 px-2 py-1 text-sm" />
          <div className="mt-2 border border-dashed border-slate-300 bg-slate-50 px-2 py-1 font-mono text-[13px] text-slate-500" title="Added by itself to every email">{GREETING[key]} <span className="font-sans text-[11px]">(automatic)</span></div>
          <textarea value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} rows={16} className="mt-2 w-full border border-slate-300 px-2 py-1 font-mono text-[13px]" />
          <div className="mt-2 flex items-center gap-2">
            <button onClick={save} disabled={!canSave} className="bg-black px-3 py-1 text-sm text-white disabled:opacity-40">Save template</button>
            {msg && <span className="text-sm text-slate-600">{msg}</span>}
          </div>
        </div>
        <div className="border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="text-xs text-slate-500">Preview: {key === 'tournament' ? 'a sample tournament' : sample.name}</div>
          <div className="mt-1 font-semibold">{composeEmail(key, draft, f).subject}</div>
          <div className="mt-2 whitespace-pre-wrap">{composeEmail(key, draft, f).body}</div>
        </div>
      </div>
    </div>
  )
}
