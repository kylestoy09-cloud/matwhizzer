'use client'
// Youth tournament mock, step 2: teams and rosters (Kyle 2026-12-12: "invite teams, invited teams are asked to import
// rosters, let's use a standard format that flo uses so if they have flo, they can just pull and import seamlessly").
// There is no single Flo format (docs/research/youth_tournament_software.md §7), so any paste is read: TrackWrestling's
// "weight, last, first, team, grade, wins, losses", USA Wrestling's export, or a plain list. The columns are guessed and
// the coach can fix them. A team name that doesn't match asks instead of failing. Nothing is saved (a mock).
import { useMemo, useState } from 'react'

export type RosterDivision = { name: string; who: 'Boys' | 'Girls' | 'Mixed' }
type Field = 'skip' | 'name' | 'first' | 'last' | 'team' | 'weight' | 'dob' | 'grade' | 'wins' | 'losses'
const FIELD_LABEL: Record<Field, string> = { skip: '(leave out)', name: 'Full name', first: 'First name', last: 'Last name', team: 'Team', weight: 'Weight', dob: 'Birth date', grade: 'Grade', wins: 'Wins', losses: 'Losses' }
const FIELDS = Object.keys(FIELD_LABEL) as Field[]
type Kid = { name: string; team: string; weight: number | null; dob: Date | null; grade: string | null; record: string | null }
type Team = { id: number; name: string; coach: string; kids: number | null; paid: boolean; reminded?: boolean }

const th = 'px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap'
const td = 'px-3 py-1'
const label = 'block text-[11px] font-bold uppercase tracking-wide text-slate-500'
const input = 'border border-slate-300 bg-white px-2 py-1 text-sm'

// ── reading a pasted roster ──────────────────────────────────────────────────────────────────────────────────────────
const HEADER: [RegExp, Field][] = [[/^first/i, 'first'], [/^last/i, 'last'], [/^(full )?name$|wrestler/i, 'name'], [/^(team|club)/i, 'team'], [/weight/i, 'weight'], [/dob|birth/i, 'dob'], [/^grade/i, 'grade'], [/^wins?$/i, 'wins'], [/^loss/i, 'losses']]
const isDate = (v: string) => /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(v) || /^\d{4}-\d{1,2}-\d{1,2}$/.test(v)
const isNum = (v: string) => /^\d+(\.\d+)?$/.test(v)
function toDate(v: string): Date | null {
  const a = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(v), b = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)
  if (a) return new Date(Number(a[3]) < 100 ? 2000 + Number(a[3]) : Number(a[3]), Number(a[1]) - 1, Number(a[2]))
  if (b) return new Date(Number(b[1]), Number(b[2]) - 1, Number(b[3]))
  return null
}
/** the pasted text as rows, and a guess at what each column is (a header row is used and dropped) */
export function readPaste(text: string): { rows: string[][]; cols: Field[]; layout: string } {
  let rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.split(l.includes('\t') ? '\t' : ',').map(c => c.trim()))
  if (!rows.length) return { rows: [], cols: [], layout: '' }
  const n = Math.max(...rows.map(r => r.length))
  rows = rows.map(r => [...r, ...Array(n - r.length).fill('')])
  // a header row: most of its cells are names we know
  const heads = rows[0].map(c => HEADER.find(([re]) => re.test(c))?.[1] ?? null)
  if (heads.filter(Boolean).length >= Math.min(2, n) && !rows[0].some(isNum)) return { rows: rows.slice(1), cols: heads.map(h => h ?? 'skip'), layout: 'A list with column names' }
  const col = (i: number) => rows.map(r => r[i]).filter(Boolean)
  const all = (i: number, f: (v: string) => boolean) => col(i).length > 0 && col(i).every(f)
  // TrackWrestling's wrestler file: weight, last, first, team, grade, wins, losses (no header)
  if (n >= 5 && all(0, isNum) && !all(1, isNum) && !all(2, isNum) && !all(3, isNum)) {
    const cols: Field[] = ['weight', 'last', 'first', 'team', 'grade', 'wins', 'losses']
    return { rows, cols: Array.from({ length: n }, (_, i) => cols[i] ?? 'skip'), layout: 'A TrackWrestling wrestler list' }
  }
  // anything else: by what's in each column
  const cols: Field[] = []
  const text_: number[] = []
  for (let i = 0; i < n; i++) {
    if (all(i, isDate)) cols[i] = 'dob'
    else if (all(i, isNum)) cols[i] = col(i).every(v => Number(v) >= 25) && !cols.includes('weight') ? 'weight' : !cols.includes('grade') ? 'grade' : 'skip'
    else if (all(i, v => /^(k|pk|\d{1,2})(st|nd|rd|th)?$/i.test(v))) cols[i] = 'grade'
    else { cols[i] = 'skip'; text_.push(i) }
  }
  const twoWords = (i: number) => col(i).every(v => /\s/.test(v))
  if (text_.length && twoWords(text_[0])) { cols[text_[0]] = 'name'; if (text_[1] != null) cols[text_[1]] = 'team' }
  else { (['first', 'last', 'team'] as Field[]).forEach((f, k) => { if (text_[k] != null) cols[text_[k]] = f }) }
  return { rows, cols, layout: 'A plain list' }
}
export function toKids(rows: string[][], cols: Field[], myTeam: string): Kid[] {
  const at = (r: string[], f: Field) => { const i = cols.indexOf(f); return i < 0 ? '' : r[i] ?? '' }
  return rows.map(r => {
    const name = at(r, 'name') || `${at(r, 'first')} ${at(r, 'last')}`.trim()
    const w = at(r, 'weight'), wins = at(r, 'wins'), losses = at(r, 'losses')
    return { name, team: at(r, 'team') || myTeam, weight: isNum(w) ? Number(w) : null, dob: toDate(at(r, 'dob')), grade: at(r, 'grade') || null, record: wins || losses ? `${wins || 0}-${losses || 0}` : null }
  }).filter(k => k.name)
}
/** the division a kid goes in: by age on the tournament day (6U = 6 and under …) or by grade (K-2 …) */
export function divisionOf(k: Kid, divisions: RosterDivision[], day: Date, guessFromGrade = true): { div: string | null; why?: string; guess?: string } {
  const names = divisions.map(d => d.name)
  const ages = names.map(n => /^(\d+)U$/i.exec(n)).filter((m): m is RegExpExecArray => !!m).map(m => Number(m[1])).sort((a, b) => a - b)
  if (ages.length) {
    if (!k.dob) {
      // no birth date but a grade (a TrackWrestling list): a best guess from the grade, marked for the coach to check
      const g = k.grade == null ? NaN : /^k|^pk/i.test(k.grade) ? 0 : parseInt(k.grade, 10)
      const fit = Number.isNaN(g) || !guessFromGrade ? undefined : ages.find(a => g + 6 <= a)
      return fit ? { div: `${fit}U`, guess: `from grade ${k.grade}: check` } : { div: null, why: 'needs a birth date' }
    }
    let age = day.getFullYear() - k.dob.getFullYear()
    if (day < new Date(day.getFullYear(), k.dob.getMonth(), k.dob.getDate())) age--
    const fit = ages.find(a => age <= a)
    return fit ? { div: `${fit}U` } : { div: null, why: `too old (${age})` }
  }
  if (!k.grade) return { div: null, why: 'needs a grade' }
  const g = /^k|^pk/i.test(k.grade) ? 0 : parseInt(k.grade, 10)
  for (const n of names) { const m = /^(K|\d+)-(\d+)$/i.exec(n); if (m && g >= (/k/i.test(m[1]) ? 0 : Number(m[1])) && g <= Number(m[2])) return { div: n } }
  return { div: null, why: `no division for grade ${k.grade}` }
}

// sample pastes (made-up kids), built from today so the ages always fit
export function samples(team: string, day: Date) {
  const born = (age: number, m: number, d: number) => `${m}/${d}/${day.getFullYear() - age - 1}`
  return {
    track: [`52,Ferraro,Dominic,${team},2,6,1`, `58,Okafor,Chidi,${team},3,4,3`, `64,Lindqvist,Anders,${team},4,9,0`, `71,Marchetti,Luca,Haddon Hts Youth Wrestling,5,3,4`, `80,Brennan,Declan,Haddon Hts Youth Wrestling,6,7,2`, `95,Adeyemi,Tobi,${team},7,5,5`].join('\n'),
    usaw: ['First name,Last name,Team,Weight class,DOB', `Mateo,Rivera,${team},48,${born(6, 3, 14)}`, `Wyatt,Kowalski,${team},55,${born(7, 8, 2)}`, `Elena,Petrova,${team},61,${born(9, 1, 27)}`, `Jaxon,Whitfield,${team},77,${born(11, 5, 9)}`, `Samir,Haddad,${team},102,${born(13, 2, 18)}`].join('\n'),
    plain: [`Owen Gallagher, ${born(5, 4, 11)}, 44`, `Priya Nair, ${born(8, 9, 30)}, 59`, 'Caleb Thornton, , 68', `Marcus Bellamy, ${born(12, 6, 6)}, 96`, `Ian Sorensen, ${born(15, 1, 3)}, 130`].join('\n'),
  }
}

export function TournamentRosters({ divisions, date, open, guessFromGrade = true }: { divisions: RosterDivision[]; date: string; open: boolean; guessFromGrade?: boolean }) {
  const day = useMemo(() => new Date(`${date}T12:00:00`), [date])
  const [teams, setTeams] = useState<Team[]>([
    { id: 1, name: 'Collingswood Youth', coach: 'coach.reilly@example.com', kids: 18, paid: true },
    { id: 2, name: 'Audubon Jr. Wave', coach: 'm.santoro@example.com', kids: 14, paid: true },
    { id: 3, name: 'Haddon Heights Youth', coach: 'tkessler@example.com', kids: null, paid: false },
    { id: 4, name: 'Paulsboro Jr. Raiders', coach: 'dwhitaker@example.com', kids: 22, paid: false },
    { id: 5, name: 'Gloucester City Jr. Lions', coach: 'pmoran@example.com', kids: null, paid: false },
  ])
  const [view, setView] = useState<'director' | 'coach'>('director')
  const [newTeam, setNewTeam] = useState(''); const [newCoach, setNewCoach] = useState('')
  const [coachTeam, setCoachTeam] = useState(3)
  const patch = (id: number, p: Partial<Team>) => setTeams(t => t.map(x => (x.id === id ? { ...x, ...p } : x)))
  const inN = teams.filter(t => t.kids != null).length, kids = teams.reduce((n, t) => n + (t.kids ?? 0), 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <h2 className="text-lg font-bold text-slate-900">2. Teams &amp; rosters</h2>
        <div className="inline-flex border border-slate-300 text-xs font-semibold">
          <button onClick={() => setView('director')} className={`px-3 py-1 ${view === 'director' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>What the director sees</button>
          <button onClick={() => setView('coach')} className={`border-l border-slate-300 px-3 py-1 ${view === 'coach' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>What a coach sees (their invite link)</button>
        </div>
      </div>

      {view === 'director' ? (
        <>
          <p className="max-w-3xl text-sm text-slate-600">Add each team and its coach&apos;s email. The coach gets a link to turn in their roster: no account needed. {open && 'Any team can also sign itself up with the tournament link.'}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className={label}>Team<br /><input value={newTeam} onChange={e => setNewTeam(e.target.value)} placeholder="Team name" className={`${input} w-56`} /></label>
            <label className={label}>Coach&apos;s email<br /><input value={newCoach} onChange={e => setNewCoach(e.target.value)} placeholder="coach@example.com" className={`${input} w-56`} /></label>
            <button disabled={!newTeam.trim()} onClick={() => { setTeams(t => [...t, { id: Math.max(...t.map(x => x.id)) + 1, name: newTeam.trim(), coach: newCoach.trim(), kids: null, paid: false }]); setNewTeam(''); setNewCoach('') }} className="bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Invite team</button>
          </div>
          <p className="text-sm text-slate-700"><b>{inN} of {teams.length}</b> rosters in · <b>{kids}</b> kids so far · <b>{teams.filter(t => t.paid).length}</b> paid</p>
          <div className="overflow-x-auto border border-black">
            <table className="w-full text-[13px]">
              <thead><tr className="bg-slate-900 text-white"><th className={th}>Team</th><th className={th}>Coach</th><th className={th}>Roster</th><th className={th}>Paid</th><th className={th} /></tr></thead>
              <tbody>
                {teams.map((t, i) => (
                  <tr key={t.id} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                    <td className={`${td} font-semibold`}>{t.name}</td>
                    <td className={`${td} text-slate-600`}>{t.coach || '—'}</td>
                    <td className={td}>{t.kids != null ? <span className="text-green-700">In · {t.kids} kids</span> : <span className="text-amber-700">Waiting{t.reminded ? ' · reminded' : ''}</span>}</td>
                    <td className={td}><input type="checkbox" checked={t.paid} onChange={e => patch(t.id, { paid: e.target.checked })} aria-label={`${t.name} paid`} /></td>
                    <td className={`${td} whitespace-nowrap text-right text-xs`}>
                      {t.kids == null && <button onClick={() => patch(t.id, { reminded: true })} className="mr-3 underline text-slate-600">Remind</button>}
                      <button onClick={() => { setCoachTeam(t.id); setView('coach') }} className="underline text-blue-700">Open their link</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Paid is only a checkbox for your own records: no money moves through Mat Whizzer. A kid who shows up at the door can be added by you at any time.</p>
        </>
      ) : (
        <CoachRoster key={coachTeam} team={teams.find(t => t.id === coachTeam) ?? teams[0]} teams={teams} pick={setCoachTeam} divisions={divisions} day={day} guessFromGrade={guessFromGrade}
          onTurnIn={n => { patch(coachTeam, { kids: n }); setView('director') }} />
      )}
    </div>
  )
}

function CoachRoster({ team, teams, pick, divisions, day, guessFromGrade, onTurnIn }: { team: Team; teams: Team[]; pick: (id: number) => void; divisions: RosterDivision[]; day: Date; guessFromGrade: boolean; onTurnIn: (n: number) => void }) {
  const [text, setText] = useState('')
  const [cols, setCols] = useState<Field[] | null>(null)   // the coach's own column picks, once changed
  const [same, setSame] = useState<Record<string, boolean>>({})   // other team names in the paste: the same team?
  const read = useMemo(() => readPaste(text), [text])
  const useCols = cols && cols.length === read.cols.length ? cols : read.cols
  const kidsAll = useMemo(() => toKids(read.rows, useCols, team.name), [read.rows, useCols, team.name])
  const others = [...new Set(kidsAll.map(k => k.team).filter(t => t.toLowerCase() !== team.name.toLowerCase()))]
  const kids = kidsAll.filter(k => k.team.toLowerCase() === team.name.toLowerCase() || same[k.team] === true)
  const placed = kids.map(k => ({ k, ...divisionOf(k, divisions, day, guessFromGrade) }))
  const problems = placed.filter(p => !p.div || p.k.weight == null).length
  const unanswered = others.filter(o => same[o] === undefined)
  const s = samples(team.name, day)
  const load = (t: string) => { setText(t); setCols(null); setSame({}) }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Showing the link for</span>
        <select value={team.id} onChange={e => pick(Number(e.target.value))} className={input}>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      </div>
      <div className="max-w-4xl border border-slate-300">
        <div className="bg-slate-900 px-4 py-2 text-white"><b>{team.name}</b> <span className="text-slate-300">· turn in your roster</span></div>
        <div className="space-y-3 p-4">
          <p className="text-sm text-slate-600">Paste your roster from anywhere: a TrackWrestling or USA Wrestling export, a spreadsheet, or just a list of names. We&apos;ll sort out the columns. Each kid needs a name, a birth date (or grade) and a weight.</p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Try a sample:</span>
            <button onClick={() => load(s.track)} className="border border-slate-300 px-2 py-0.5 hover:bg-slate-50">TrackWrestling list</button>
            <button onClick={() => load(s.usaw)} className="border border-slate-300 px-2 py-0.5 hover:bg-slate-50">USA Wrestling export</button>
            <button onClick={() => load(s.plain)} className="border border-slate-300 px-2 py-0.5 hover:bg-slate-50">Plain list</button>
            <span className="ml-2 text-slate-400">or upload a spreadsheet (in the real thing)</span>
          </div>
          <textarea value={text} onChange={e => load(e.target.value)} rows={6} placeholder="Paste here…" className="w-full border border-slate-300 px-2 py-1.5 font-mono text-xs" />

          {read.rows.length > 0 && (
            <>
              <p className="text-sm"><b>This looks like:</b> {read.layout}. <span className="text-slate-500">If a column is wrong, change it:</span></p>
              <div className="overflow-x-auto border border-slate-300">
                <table className="w-full text-xs">
                  <thead><tr className="bg-slate-100">{useCols.map((c, i) => (
                    <th key={i} className="px-2 py-1 text-left"><select value={c} onChange={e => setCols(useCols.map((x, j) => (j === i ? e.target.value as Field : x)))} className="border border-slate-300 bg-white px-1 py-0.5 font-semibold">{FIELDS.map(f => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}</select></th>
                  ))}</tr></thead>
                  <tbody>{read.rows.slice(0, 3).map((r, i) => <tr key={i} className="border-t border-slate-200">{r.map((c, j) => <td key={j} className={`px-2 py-1 ${useCols[j] === 'skip' ? 'text-slate-300' : ''}`}>{c}</td>)}</tr>)}</tbody>
                </table>
              </div>

              {/* a team name that isn't this team: ask, never fail */}
              {others.map(o => (
                <div key={o} className="flex flex-wrap items-center gap-2 border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
                  <span>{kidsAll.filter(k => k.team === o).length} kid{kidsAll.filter(k => k.team === o).length === 1 ? ' is' : 's are'} listed with <b>{o}</b>. Is that {team.name}?</span>
                  <button onClick={() => setSame(x => ({ ...x, [o]: true }))} className={`px-2 py-0.5 ${same[o] === true ? 'bg-green-700 text-white' : 'border border-slate-300 bg-white'}`}>Yes, same team</button>
                  <button onClick={() => setSame(x => ({ ...x, [o]: false }))} className={`px-2 py-0.5 ${same[o] === false ? 'bg-slate-700 text-white' : 'border border-slate-300 bg-white'}`}>No, leave them out</button>
                </div>
              ))}

              <div className="overflow-x-auto border border-black">
                <table className="w-full text-[13px]">
                  <thead><tr className="bg-slate-900 text-white"><th className={th}>Kid</th><th className={th}>Division</th><th className={th}>Weight</th><th className={th}>Record</th></tr></thead>
                  <tbody>
                    {placed.map(({ k, div, why, guess }, i) => (
                      <tr key={i} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                        <td className={`${td} font-semibold`}>{k.name}</td>
                        <td className={td}>{div ?? <span className="font-semibold text-red-700">{why}</span>}{guess && <span className="ml-1.5 text-xs text-amber-700">({guess})</span>}</td>
                        <td className={td}>{k.weight ?? <span className="font-semibold text-red-700">needs a weight</span>}</td>
                        <td className={`${td} text-slate-500`}>{k.record ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button disabled={!kids.length || unanswered.length > 0} onClick={() => onTurnIn(kids.length)} className="bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Turn in {kids.length} kid{kids.length === 1 ? '' : 's'}</button>
                {unanswered.length > 0 && <span className="text-xs text-amber-700">Answer the team question above first.</span>}
                {placed.some(x => x.guess) && <span className="text-xs text-amber-700">Divisions in amber are guessed from the grade: add birth dates to be sure.</span>}
                {problems > 0 && <span className="text-xs text-red-700">{problems} kid{problems === 1 ? ' needs' : 's need'} fixing (in red). You can turn the roster in and fix {problems === 1 ? 'it' : 'them'} after: the weight entered here is only a starting point, the real one comes at weigh-ins.</span>}
              </div>
            </>
          )}
        </div>
      </div>
      <p className="text-xs text-slate-500">Birth dates are used only to put a kid in the right division. They never show on a public page.</p>
    </div>
  )
}
