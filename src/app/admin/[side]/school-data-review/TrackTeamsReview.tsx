'use client'
// School Data Review (preseason step 1): Track's season Teams page against our schools. See src/lib/trackIntake/.
import { useEffect, useMemo, useState } from 'react'
import { rtfToText } from '@/lib/hubFiles'
import { readTrackTeams } from '@/lib/trackIntake/teams'
import type { ReviewRow, ReviewSummary, Side } from '@/lib/trackIntake/teamReview'

type School = { id: number; name: string; program: boolean }
type Data = { season?: { id: number; label: string }; summary?: ReviewSummary; schools?: School[]; migrationPending?: boolean; error?: string }

const clean = (r: ReviewRow) => r.status === 'pending' && r.how === 'name' && !!r.schoolId && !r.noProgram && !r.skipHint && !r.diffs.length && !r.coop && !r.aliasClash.length

export function TrackTeamsReview({ side }: { side: Side }) {
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [show, setShow] = useState<'review' | 'confirmed' | 'skipped' | 'missing' | 'inactive'>('review')

  const load = () => fetch(`/api/admin/track-teams?side=${side}`).then(r => r.json()).then(setData)
  useEffect(() => { load() }, [side]) // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (body: Record<string, unknown>, label: string) => {
    setBusy(label); setMsg(null)
    try {
      const r = await fetch('/api/admin/track-teams', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ side, ...body }) })
      // a request the server cut off (time limit) answers with no JSON: say so, never just reset
      const d = await r.json().catch(() => ({ error: `The server didn’t finish (${r.status}). Reload the page to see what was saved.` }))
      if (d.error) { setMsg(d.error); return null }
      setData(prev => ({ ...prev, ...d }))
      return d
    } finally { setBusy(null) }
  }

  const read = async (text: string) => {
    const f = readTrackTeams(rtfToText(text))
    if (!f.teams.length) { setMsg('No teams found. Save Track’s Teams page (the table with Season Team, Global Team, Abbr …) as RTF, or copy the table.'); return }
    const d = await post({ action: 'load', teams: f.teams, total: f.total }, 'load')
    if (d) setMsg(`Read ${f.teams.length} teams${f.total ? ` (Track lists ${f.total})` : ''}: ${d.added} new, ${d.again} already here.${f.total && f.teams.length < f.total ? ` This file holds ${f.pages || 1} page${f.pages === 1 ? '' : 's'} of Track’s list: add the other pages (or show more rows per page on Track) to read the rest.` : ''}`)
  }

  const rows = useMemo(() => data?.summary?.rows ?? [], [data])
  const groups = useMemo(() => ({
    review: rows.filter(r => r.status === 'pending'),
    confirmed: rows.filter(r => r.status === 'confirmed' || r.status === 'added'),
    skipped: rows.filter(r => r.status === 'skipped'),
  }), [rows])
  const cleanCount = groups.review.filter(clean).length
  const readAll = data?.summary?.total != null && rows.length >= data.summary.total

  if (!data) return <p className="text-sm text-slate-500">Loading…</p>
  if (data.migrationPending) return (
    <div className="border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
      Run <code>docs/migrations/20261128_track_teams_review.sql</code> in the Supabase SQL editor first (it makes the table this review saves to).
    </div>
  )

  return (
    <div className="space-y-4 text-sm">
      <div className="border border-slate-300 bg-white p-3">
        <h2 className="mb-1 font-semibold text-slate-900">1. Track’s Teams page</h2>
        <p className="mb-2 text-xs text-slate-500">The {data.season?.label} list: Season Team, Global Team, Abbr, Gov. Body, Leagues. Each file adds what’s new; a team read again keeps its review.</p>
        <div className="flex flex-wrap items-start gap-3">
          <label className="cursor-pointer border border-slate-400 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">
            Choose the file (.rtf or .txt)
            <input type="file" accept=".rtf,.txt,text/plain,application/rtf" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) await read(await f.text()); e.target.value = '' }} />
          </label>
          <div className="flex flex-1 flex-col gap-1">
            <textarea value={paste} onChange={e => setPaste(e.target.value)} placeholder="…or paste the table here" className="h-16 w-full border border-slate-300 p-1 font-mono text-[11px]" />
            {paste.trim() && <button onClick={() => { read(paste); setPaste('') }} className="self-start bg-slate-800 px-3 py-1 text-xs font-semibold text-white">Read the pasted table</button>}
          </div>
        </div>
        {msg && <p className="mt-2 border-l-4 border-sky-500 bg-sky-50 px-2 py-1 text-xs text-sky-900">{msg}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {([['review', `To review · ${groups.review.length}`], ['confirmed', `Confirmed · ${groups.confirmed.length}`], ['skipped', `Skipped · ${groups.skipped.length}`], ['missing', `Ours, not on Track’s list${readAll ? ` · ${data.summary?.ourMissing.length ?? 0}` : ''}`], ['inactive', `Inactive this season · ${data.summary?.inactive.length ?? 0}`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setShow(k)} className={`border px-2 py-1 text-xs ${show === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{l}</button>
        ))}
        <span className="ml-auto text-xs text-slate-500">{rows.length} read{data.summary?.total ? ` of ${data.summary.total} on Track` : ''}</span>
      </div>

      {show === 'review' && (
        <>
          {cleanCount > 0 && (
            <div className="flex items-center gap-3 border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span><b>{cleanCount}</b> teams match one of our schools by name exactly, with the same district and region (or Track still showing last season’s).</span>
              <button disabled={!!busy} onClick={() => post({ action: 'confirm-clean' }, 'clean')} className="ml-auto bg-emerald-700 px-3 py-1 font-semibold text-white disabled:opacity-50">{busy === 'clean' ? 'Confirming…' : `Confirm all ${cleanCount}`}</button>
            </div>
          )}
          <p className="text-[11px] text-slate-500">Districts and regions are this season’s NJSIAA alignment (ours), not Track’s: Track still lists last season’s, so they aren’t compared. A school the NJSIAA list doesn’t place doesn’t wrestle districts: that’s a match, noted on its card.</p>
          {groups.review.filter(r => !clean(r)).map(r => <TeamCard key={r.key} row={r} schools={data.schools ?? []} busy={!!busy} post={post} season={data.season?.label ?? ''} />)}
          {groups.review.length > 0 && groups.review.every(clean) && <p className="text-xs text-slate-500">Nothing else to settle.</p>}
          {groups.review.length === 0 && <p className="text-xs text-slate-500">{rows.length ? 'Every team read so far is reviewed.' : 'Load Track’s Teams page to start.'}</p>}
        </>
      )}
      {show === 'confirmed' && <SimpleList rows={groups.confirmed} busy={!!busy} post={post} />}
      {show === 'skipped' && <SimpleList rows={groups.skipped} busy={!!busy} post={post} />}
      {show === 'inactive' && (
        <div className="space-y-1 text-xs">
          <p className="text-[11px] text-slate-500">Programs marked inactive for {data.season?.label}: co-op partners (merged into another school) and programs not wrestling. Reactivate one when a co-op splits or it’s back: it gets its own name and list place again, and the co-op it was in loses the joint name once no partner is left.</p>
          {(data.summary?.inactive ?? []).map(i => (
            <div key={i.id} className="flex items-center gap-3 border border-slate-200 bg-white px-2 py-1">
              <b className="w-56">{i.name}</b><span className="text-slate-500">{i.mergedInto ? `in the co-op with ${i.mergedInto.name}` : 'inactive'}</span>
              <button disabled={!!busy} onClick={() => { if (confirm(`Make ${i.name} active again for ${data.season?.label}?`)) post({ action: 'reactivate', schoolId: i.id }, 'reactivate') }} className="ml-auto border border-sky-600 px-2 py-0.5 text-sky-900 hover:bg-sky-50">Reactivate</button>
            </div>
          ))}
        </div>
      )}
      {show === 'missing' && (
        readAll
          ? <ul className="columns-3 text-xs">{(data.summary?.ourMissing ?? []).map(s => <li key={s.id}>{s.name}</li>)}</ul>
          : <p className="text-xs text-slate-500">Shown once every page of Track’s list is in ({rows.length} of {data.summary?.total ?? '?'} read): until then a school missing here may just be on a page not loaded yet.</p>
      )}
    </div>
  )
}

function SimpleList({ rows, busy, post }: { rows: ReviewRow[]; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown> }) {
  return (
    <table className="w-full border border-slate-200 bg-white text-xs">
      <thead><tr className="bg-slate-50 text-left"><th className="px-3 py-1">Track</th><th className="px-3 py-1">Abbr</th><th className="px-3 py-1">Ours</th><th className="px-3 py-1">Note</th><th className="px-3 py-1"></th></tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.key} className="border-t border-slate-100">
          <td className="px-3 py-1">{r.team.seasonName}{r.team.globalName !== r.team.seasonName && <span className="text-slate-400"> ({r.team.globalName})</span>}</td>
          <td className="px-3 py-1">{r.team.abbr}</td>
          <td className="px-3 py-1">{r.ourName ?? '—'}{r.status === 'added' && <span className="ml-1 text-sky-700">added</span>}</td>
          <td className="px-3 py-1 text-slate-500">{r.note}</td>
          <td className="px-3 py-1 text-right"><button disabled={busy} onClick={() => post({ action: 'reopen', key: r.key }, 'reopen')} className="text-slate-500 underline">reopen</button></td>
        </tr>
      ))}</tbody>
    </table>
  )
}

function TeamCard({ row, schools, busy, post, season = '' }: { row: ReviewRow; schools: School[]; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown>; season?: string }) {
  const [pick, setPick] = useState<number | null>(row.schoolId)
  const [q, setQ] = useState('')
  // a program with no district / region this season: Kyle picks the number (Track's are last season's)
  const [setTo, setSetTo] = useState<Record<string, number | ''>>({})
  const [newName, setNewName] = useState(row.team.seasonName)
  const t = row.team
  const picked = schools.find(s => s.id === pick)
  const hits = q.trim().length >= 2 ? schools.filter(s => s.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : []
  const settle = row.diffs
  const flags = { district: setTo.district || undefined, region: setTo.region || undefined }
  const need = settle.some(d => !setTo[d.field])
  const howText: Record<string, string> = { name: 'same name', abbreviation: 'by Track’s abbreviation', 'close name': 'by a close spelling', 'co-op part': 'by one school of the co-op', reviewed: 'reviewed before' }

  return (
    <div className={`border bg-white p-3 ${row.schoolId ? 'border-slate-300' : 'border-red-400'}`}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <b className="text-slate-900">{t.seasonName}</b>
        {t.globalName !== t.seasonName && <span className="text-xs text-slate-500">global team: {t.globalName}</span>}
        <span className="text-xs text-slate-500">{t.abbr}</span>
        <span className="text-xs text-slate-400">{t.leagues.join(' · ') || 'no leagues listed'}</span>
        {row.firstSeen && <span className="ml-auto text-[10px] text-slate-400">first read {new Date(row.firstSeen).toLocaleDateString()}</span>}
      </div>
      {row.skipHint && <p className="mt-1 text-xs text-amber-800">{row.skipHint}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Our school:</span>
        {picked ? <b>{picked.name}</b> : <span className="text-red-700">no match</span>}
        {row.schoolId && row.schoolId === pick && row.how && <span className="text-slate-400">({howText[row.how]})</span>}
        {picked && !picked.program && <span className="text-amber-800">· no program on this side yet</span>}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="find another school…" className="ml-2 w-44 border border-slate-300 px-1 py-0.5" />
        {[...row.suggestions.filter(s => s.id !== pick).map(s => ({ ...s, program: schools.find(x => x.id === s.id)?.program ?? false })), ...hits.filter(h => !row.suggestions.some(s => s.id === h.id))].slice(0, 8).map(s => (
          <button key={s.id} onClick={() => { setPick(s.id); setQ('') }} className="border border-slate-300 px-1.5 py-0.5 hover:bg-slate-50">{s.name}{!s.program && <span className="text-slate-400"> (no program)</span>}</button>
        ))}
      </div>

      {row.schoolId === pick && !row.noProgram && (
        row.alignment.district != null && <p className="mt-1 text-[11px] text-slate-600">This season: District {row.alignment.district} · Region {row.alignment.region ?? '—'} <span className="text-slate-400">(NJSIAA alignment)</span></p>
      )}
      {row.schoolId === pick && settle.map(d => (
        <div key={d.field} className="mt-2 flex flex-wrap items-center gap-3 border-l-4 border-red-500 bg-red-50 px-2 py-1 text-xs text-red-900">
          <span>No {d.field} for this season.</span>
          <span className="text-red-700">{d.last != null ? `Last season: ${d.last}. ` : ''}{d.track.length ? `Track (last season’s list): ${d.track.join(' and ')}.` : ''}</span>
          <label className="flex items-center gap-1">Set to <input type="number" min={1} max={d.field === 'district' ? 32 : 8} value={setTo[d.field] ?? ''} onChange={e => setSetTo(c => ({ ...c, [d.field]: e.target.value ? Number(e.target.value) : '' }))} className="w-14 border border-red-300 px-1 py-0.5" /></label>
        </div>
      ))}
      {row.coop?.kind === 'new' && (
        <>
          <p className="mt-2 text-xs text-sky-950"><b>New co-op?</b> Track’s team “{row.coop.name}” joins {row.coop.members.map(m => m.name).join(' and ')}, which aren’t a co-op for us this season.</p>
          <CoopBuilder schools={schools} busy={busy} post={post} season={season} rowKey={row.key} initial={row.coop.members.map(m => m.id)} initialName={row.coop.name} startOpen />
        </>
      )}
      {row.coop?.kind === 'merged' && (
        <div className="mt-2 border-l-4 border-emerald-500 bg-emerald-50 px-2 py-2 text-xs text-emerald-950">
          <b>Part of the {row.coop.mergedInto.name} co-op.</b> {row.coop.name} is inactive this season (merged into {row.coop.mergedInto.name}); Track still keeps its old team, which is why it’s listed. Nothing to change.
          <button disabled={busy} onClick={() => post({ action: 'confirm', key: row.key, schoolId: row.schoolId }, 'confirm')} className="ml-2 bg-emerald-700 px-3 py-0.5 font-semibold text-white disabled:opacity-50">Confirm as part of the co-op</button>
        </div>
      )}
      {row.coop?.kind === 'split' && (
        <div className="mt-2 border-l-4 border-sky-500 bg-sky-50 px-2 py-2 text-xs text-sky-950">
          <b>Co-op split?</b> {row.coop.name} is inactive this season{row.coop.mergedInto ? ` (in the co-op with ${row.coop.mergedInto.name})` : ''}, but Track lists it as its own team.
          <button disabled={busy} onClick={() => { if (row.coop?.kind === 'split' && confirm(`Make ${row.coop.name} active again this season?`)) post({ action: 'reactivate', schoolId: row.coop.schoolId }, 'reactivate') }} className="ml-2 bg-sky-700 px-3 py-0.5 font-semibold text-white disabled:opacity-50">Reactivate {row.coop.name}</button>
        </div>
      )}
      {row.info.map(i => <p key={i} className="mt-1 text-[11px] text-slate-500">{i}</p>)}
      {row.aliasClash.map(i => <p key={i} className="mt-1 text-[11px] text-amber-800">{i}: not saved as a name for this school</p>)}
      {row.schoolId === pick && row.newAliases.length > 0 && <p className="mt-1 text-[11px] text-slate-500">Saves {row.newAliases.map(a => `“${a}”`).join(', ')} as {row.newAliases.length === 1 ? 'a name' : 'names'} for {picked?.name}, so the roster and schedule imports find it.</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {picked && picked.program && row.coop?.kind !== 'new' && row.coop?.kind !== 'merged' && <button disabled={busy || (row.schoolId === pick && need)} onClick={() => post({ action: 'confirm', key: row.key, schoolId: pick, ...flags }, 'confirm')} className="bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-50">Confirm {picked.name}</button>}
        {picked && !picked.program && <button disabled={busy} onClick={() => post({ action: 'add-program', key: row.key, schoolId: pick, ...flags }, 'program')} className="bg-sky-700 px-3 py-1 font-semibold text-white disabled:opacity-50">Add {picked.name} as a program</button>}
        {!picked && (
          <span className="flex items-center gap-1">
            <input value={newName} onChange={e => setNewName(e.target.value)} className="w-52 border border-slate-300 px-1 py-0.5" />
            <span>District</span><input type="number" min={1} max={32} value={setTo.district ?? ''} onChange={e => setSetTo(c => ({ ...c, district: e.target.value ? Number(e.target.value) : '' }))} className="w-12 border border-slate-300 px-1 py-0.5" />
            <span>Region</span><input type="number" min={1} max={8} value={setTo.region ?? ''} onChange={e => setSetTo(c => ({ ...c, region: e.target.value ? Number(e.target.value) : '' }))} className="w-12 border border-slate-300 px-1 py-0.5" />
            <button disabled={busy || !newName.trim()} onClick={() => { if (confirm(`Add “${newName.trim()}” as a new school${setTo.district ? ` in District ${setTo.district}` : ''}${setTo.region ? `, Region ${setTo.region}` : ''}?`)) post({ action: 'new-school', key: row.key, name: newName.trim(), ...flags }, 'new') }} className="bg-sky-700 px-3 py-1 font-semibold text-white disabled:opacity-50">Add as a new school</button>
          </span>
        )}
        {row.coop?.kind !== 'new' && row.coop?.kind !== 'merged' && <CoopBuilder schools={schools} busy={busy} post={post} season={season} rowKey={row.key} initial={pick ? [pick] : []} initialName={t.seasonName} />}
        <button disabled={busy} onClick={() => post({ action: 'skip', key: row.key, note: row.skipHint ?? '' }, 'skip')} className="ml-auto border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-50">Skip (not one of ours)</button>
      </div>
    </div>
  )
}

/** build a co-op by hand, or add a school to one (Kyle 2026-12-06: "how can i merge schools then? ... combine two schools
 *  with a third and mark them inactive"): any number of schools, the one that carries it, this season's name. The others
 *  are inactive this season, merged into it (src/lib/coops.ts makeCoop); a school that carried a co-op of its own hands
 *  its partners over. Past seasons keep their own names. */
function CoopBuilder({ schools, busy, post, season, rowKey, initial = [], initialName = '', startOpen = false, label = 'Make this a co-op' }: { schools: School[]; busy: boolean; post: (b: Record<string, unknown>, l: string) => Promise<unknown>; season: string; rowKey?: string; initial?: number[]; initialName?: string; startOpen?: boolean; label?: string }) {
  const [open, setOpen] = useState(startOpen)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<number[]>(initial)
  const [carrier, setCarrier] = useState<number | null>(initial.find(id => schools.find(x => x.id === id)?.program) ?? initial[0] ?? null)
  const [name, setName] = useState(initialName)
  const [failed, setFailed] = useState(false)
  const nm = (id: number) => schools.find(x => x.id === id)?.name ?? String(id)
  const t = q.trim().toLowerCase()
  const hits = t.length >= 2 ? schools.filter(x => x.program && !picked.includes(x.id) && x.name.toLowerCase().includes(t)).slice(0, 8) : []
  const add = (id: number) => { const next = [...picked, id]; setPicked(next); setQ(''); if (carrier == null) setCarrier(id); if (!name || name === picked.map(nm).join('/')) setName(next.map(nm).join('/')) }
  const drop = (id: number) => { const next = picked.filter(x => x !== id); setPicked(next); if (carrier === id) setCarrier(next[0] ?? null) }
  if (!open) return <button onClick={() => setOpen(true)} className="border border-sky-600 px-2 py-1 text-xs text-sky-900 hover:bg-sky-50">{label}</button>
  const others = picked.filter(x => x !== carrier)
  return (
    <div className="mt-2 w-full space-y-2 border-l-4 border-sky-500 bg-sky-50 px-2 py-2 text-xs text-sky-950">
      <div className="flex items-center justify-between"><b>Co-op for {season}</b>{!startOpen && <button onClick={() => setOpen(false)} className="text-slate-500 underline">cancel</button>}</div>
      <p className="text-slate-600">Every school in it (add any Track’s name didn’t give us — for an existing co-op, its school and the new one), the one that carries it (●), and its name this season. The others become inactive this season, merged into it.</p>
      <div className="flex flex-wrap items-center gap-2">
        {picked.map(id => (
          <label key={id} className={`flex items-center gap-1 border px-1.5 py-0.5 ${carrier === id ? 'border-sky-700 bg-white font-semibold' : 'border-slate-300 bg-white'}`}>
            <input type="radio" checked={carrier === id} onChange={() => setCarrier(id)} title="carries the co-op" />{nm(id)}
            <button onClick={() => drop(id)} className="ml-1 text-slate-400 hover:text-red-600">×</button>
          </label>
        ))}
        <span className="relative">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="+ add a school" className="w-48 border border-slate-300 bg-white px-1.5 py-0.5" />
          {hits.length > 0 && <span className="absolute left-0 top-full z-10 flex w-64 flex-col border border-slate-300 bg-white shadow">{hits.map(h => <button key={h.id} onClick={() => add(h.id)} className="px-2 py-0.5 text-left hover:bg-sky-50">{h.name}</button>)}</span>}
        </span>
      </div>
      {picked.length >= 2 && carrier != null && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Name this season:</span><input value={name} onChange={e => setName(e.target.value)} className="w-64 border border-sky-300 bg-white px-1.5 py-0.5" />
          <button disabled={busy || !name.trim() || !schools.find(x => x.id === carrier)?.program} onClick={async () => {
            if (!confirm(`${nm(carrier)} becomes “${name.trim()}” for ${season}; ${others.map(nm).join(', ')} inactive this season (merged into it). Past seasons keep their own names.`)) return
            const ok = await post({ action: 'make-coop', ...(rowKey ? { key: rowKey } : {}), primaryId: carrier, partnerIds: others, name: name.trim() }, 'coop')
            setFailed(!ok)
            if (ok) { setPicked([]); setCarrier(null); setName(''); setOpen(false) }   // a failure keeps the box (the message says why)
          }} className="bg-sky-700 px-3 py-1 font-semibold text-white disabled:opacity-50">Make the co-op</button>
          {failed && <span className="font-semibold text-red-700">Didn’t save — the message at the top of the page says why.</span>}
          <span className="text-slate-500">carried by <b>{nm(carrier)}</b>{others.length ? `; ${others.map(nm).join(', ')} merged in` : ''}</span>
        </div>
      )}
    </div>
  )
}
